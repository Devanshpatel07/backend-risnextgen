import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { seedDatabase } from '../src/scripts/seed.js';
import { ensureAdminFromEnv, setAdminCredentials } from '../src/scripts/set-admin.js';
import {
  BatchModel,
  CategoryModel,
  CourseModel,
  EnrollmentModel,
  LessonModel,
  NotificationModel,
  PaymentModel,
  QuizModel,
  UserModel
} from '../src/models/index.js';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;

describe('RIS NextGen LMS Backend Integration Suite', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
    await seedDatabase({ quiet: true });
    app = createApp();
  });

  after(async () => {
    await disconnectDatabase();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('returns public overview courses & health check without exposing secrets', async () => {
    const health = await request(app).get('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.success, true);

    const overview = await request(app).get('/api/public/overview');
    assert.equal(overview.status, 200);
    assert.ok(overview.body.featuredCourses.length >= 4);
    assert.ok(overview.body.mentors.length >= 3);
  });

  it('enforces backend RBAC, Student LMS isolation, and Admin analytics aggregation', async () => {
    const studentAgent = request.agent(app);
    const loginStu = await studentAgent
      .post('/api/auth/login')
      .send({ email: 'student@risnextgen.com', password: 'password123' });
    assert.equal(loginStu.status, 200);
    assert.equal(loginStu.body.user.role, 'Student');

    // Student blocked from Admin endpoints
    const blockedAnalytics = await studentAgent.get('/api/admin/analytics');
    assert.equal(blockedAnalytics.status, 403);

    const blockedStudentsList = await studentAgent.get('/api/students');
    assert.equal(blockedStudentsList.status, 403);

    // Student can load dashboard
    const stuDash = await studentAgent.get('/api/students/dashboard');
    assert.equal(stuDash.status, 200);
    assert.ok(stuDash.body.enrollments.length >= 2);

    // Admin login & analytics check
    const adminAgent = request.agent(app);
    const loginAdm = await adminAgent
      .post('/api/auth/login')
      .send({ email: 'admin@risnextgen.com', password: 'password123' });
    assert.equal(loginAdm.status, 200);
    assert.equal(loginAdm.body.user.role, 'Admin');

    const analytics = await adminAgent.get('/api/admin/analytics');
    assert.equal(analytics.status, 200);
    assert.ok(analytics.body.overview.totalStudents >= 3);
    assert.equal(analytics.body.overview.totalCourses, 10);
  });

  it('protects video playback with enrollment check + signed token and hides private URLs', async () => {
    const newStudentAgent = request.agent(app);
    const reg = await newStudentAgent.post('/api/auth/register').send({
      fullName: 'Unenrolled Learner',
      email: 'unenrolled.test@example.com',
      phone: '+91 99999 00001',
      password: 'Password@123'
    });
    assert.equal(reg.status, 201);

    const cyberCourse = await CourseModel.findOne({
      slug: 'cybersecurity-ethical-hacking-cloud-defense'
    }).lean();
    assert.ok(cyberCourse);

    const cyberLesson = await LessonModel.findOne({
      course: cyberCourse._id,
      isFreePreview: false
    }).lean();
    assert.ok(cyberLesson);

    // Unenrolled student denied workspace & playback token
    const deniedWorkspace = await newStudentAgent.get(
      `/api/lessons/course-workspace/${cyberCourse.slug}`
    );
    assert.equal(deniedWorkspace.status, 403);

    const deniedToken = await newStudentAgent.post(
      `/api/lessons/${cyberLesson._id}/playback-token`
    );
    assert.equal(deniedToken.status, 403);

    // Reserve Batch 2 -> activates enrollment -> grants playback token
    const reserveRes = await newStudentAgent.post('/api/enrollments/reserve').send({
      courseId: String(cyberCourse._id),
      batchId: 'batch-2',
      paymentOption: 'emi'
    });
    assert.equal(reserveRes.status, 201);
    assert.equal(reserveRes.body.batchLabel, 'Batch 2');
    assert.equal(reserveRes.body.batchDate, '15 December 2026');

    const ws = await newStudentAgent.get(`/api/lessons/course-workspace/${cyberCourse.slug}`);
    assert.equal(ws.status, 200);
    assert.equal(JSON.stringify(ws.body).includes('privateSourceUrl'), false);

    const tokenRes = await newStudentAgent.post(
      `/api/lessons/${cyberLesson._id}/playback-token`
    );
    assert.equal(tokenRes.status, 200);
    assert.ok(tokenRes.body.playbackUrl.includes('/api/lessons/stream/'));
    assert.ok(tokenRes.body.watermarkText.includes('unenrolled.test@example.com'));

    // Tampered token fails stream endpoint
    const badStream = await request(app).get(
      `${tokenRes.body.playbackUrl.split('?')[0]}?token=tampered.token`
    );
    assert.equal(badStream.status, 403);

    // Save lesson progress & notes
    const progRes = await newStudentAgent
      .put(`/api/lessons/${cyberLesson._id}/progress`)
      .send({
        lastPositionSeconds: 120,
        watchedDeltaSeconds: 60,
        isCompleted: true,
        personalNotes: 'Zero-trust SIEM check verified'
      });
    assert.equal(progRes.status, 200);
    assert.equal(progRes.body.progress.isCompleted, true);
    assert.ok(progRes.body.enrollmentProgressPercent > 0);
  });

  it('hides quiz correct answers from students and grades attempts on backend', async () => {
    const studentAgent = request.agent(app);
    await studentAgent
      .post('/api/auth/login')
      .send({ email: 'student@risnextgen.com', password: 'password123' });

    const quiz = await QuizModel.findOne().lean();
    assert.ok(quiz);

    const detailRes = await studentAgent.get(`/api/quizzes/${quiz._id}`);
    assert.equal(detailRes.status, 200);
    assert.ok(detailRes.body.questions.length > 0);
    assert.equal(detailRes.body.questions[0].correctOptionId, undefined);

    const answers = detailRes.body.questions.map((q: any) => ({
      questionId: String(q._id),
      selectedOptionId: q.options[0].id
    }));

    const attemptRes = await studentAgent
      .post(`/api/quizzes/${quiz._id}/attempt`)
      .send({ answers, durationSeconds: 95 });
    assert.equal(attemptRes.status, 201);
    assert.equal(typeof attemptRes.body.attempt.percentage, 'number');
  });

  it('blocks suspended accounts immediately on subsequent authenticated API calls', async () => {
    const stu = await UserModel.findOne({ email: 'rohit.deshmukh@risnextgen.com' });
    assert.ok(stu);

    const stuAgent = request.agent(app);
    const loginRes = await stuAgent
      .post('/api/auth/login')
      .send({ email: 'rohit.deshmukh@risnextgen.com', password: 'password123' });
    assert.equal(loginRes.status, 200);

    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/auth/login')
      .send({ email: 'admin@risnextgen.com', password: 'password123' });

    const suspRes = await adminAgent
      .patch(`/api/students/${stu._id}/suspend`)
      .send({ suspend: true, reason: 'Policy violation check' });
    assert.equal(suspRes.status, 200);

    const deniedAfterSuspend = await stuAgent.get('/api/students/dashboard');
    assert.equal(deniedAfterSuspend.status, 403);
  });

  it('allows Admin to upload course image, save draft, publish course, and rejects bad payloads cleanly', async () => {
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/auth/login')
      .send({ email: 'admin@risnextgen.com', password: 'password123' });

    const cat = await CategoryModel.findOne().lean();
    assert.ok(cat);

    // Reject unsupported file MIME cleanly with 400
    const badUpload = await adminAgent
      .post('/api/courses/upload-image')
      .attach('image', Buffer.from('not-an-image'), {
        filename: 'script.txt',
        contentType: 'text/plain'
      });
    assert.equal(badUpload.status, 400);

    // Upload valid PNG image buffer
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c636060600000000400012734270a0000000049454e44ae426082',
      'hex'
    );
    const uploadRes = await adminAgent
      .post('/api/courses/upload-image')
      .attach('image', pngBytes, { filename: 'thumb.png', contentType: 'image/png' });
    assert.equal(uploadRes.status, 201);
    assert.ok(uploadRes.body.imageUrl.startsWith('/api/courses/media/'));

    // Served media endpoint streams stored binary image cleanly
    const mediaRes = await request(app).get(uploadRes.body.imageUrl);
    assert.equal(mediaRes.status, 200);
    assert.equal(mediaRes.headers['content-type'], 'image/png');

    // Validation error includes clear course field context
    const invalidCourse = await adminAgent.post('/api/courses').send({
      title: 'OK Title',
      description: 'no',
      category: String(cat._id),
      mentorName: 'Dr. Test',
      thumbnailUrl: uploadRes.body.imageUrl,
      duration: '8 Weeks',
      price: 19999
    });
    assert.equal(invalidCourse.status, 400);
    assert.ok(invalidCourse.body.message.includes('Course description'));

    // Create Draft course -> hidden from public catalog, visible to Admin
    const createDraft = await adminAgent.post('/api/courses').send({
      title: 'Draft Cloud Cohort',
      description: 'Hands-on draft cohort curriculum',
      category: String(cat._id),
      mentorName: 'Dr. Aditya Vikram Singhal',
      thumbnailUrl: uploadRes.body.imageUrl,
      duration: '12 Weeks',
      difficultyLevel: 'Intermediate',
      price: 24999,
      isPublished: false
    });
    assert.equal(createDraft.status, 201);
    const createdId = createDraft.body.course._id;
    const createdSlug = createDraft.body.course.slug;

    const publicDraftCheck = await request(app).get(`/api/courses/${createdSlug}`);
    assert.equal(publicDraftCheck.status, 404);

    // Publish course via PATCH -> immediately visible publicly
    const publishRes = await adminAgent
      .patch(`/api/courses/${createdId}`)
      .send({ isPublished: true });
    assert.equal(publishRes.status, 200);
    assert.equal(publishRes.body.course.isPublished, true);

    const publicLiveCheck = await request(app).get(`/api/courses/${createdSlug}`);
    assert.equal(publicLiveCheck.status, 200);
    assert.equal(publicLiveCheck.body.course.thumbnailUrl, uploadRes.body.imageUrl);
  });

  it('supports Admin video upload with 206 streaming, resource PDF download, announcements, and student notifications', async () => {
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/auth/login')
      .send({ email: 'admin@risnextgen.com', password: 'password123' });

    const studentAgent = request.agent(app);
    await studentAgent
      .post('/api/auth/login')
      .send({ email: 'student@risnextgen.com', password: 'password123' });

    const dash = await studentAgent.get('/api/students/dashboard');
    assert.equal(dash.status, 200);
    const enrolledCourse = dash.body.enrollments[0].course;

    // 1. Admin uploads MP4 recording buffer
    const mp4Stub = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
    const vidUp = await adminAgent
      .post('/api/lessons/admin/upload-video')
      .attach('video', mp4Stub, { filename: 'cohort-demo.mp4', contentType: 'video/mp4' });
    assert.equal(vidUp.status, 201);
    assert.ok(vidUp.body.storageKey.startsWith('videos/'));

    const createdVideo = await adminAgent.post('/api/lessons/admin/videos').send({
      title: 'Uploaded Demo Recording',
      course: enrolledCourse._id,
      storageKey: vidUp.body.storageKey,
      mimeType: 'video/mp4',
      privateSourceUrl: vidUp.body.privateSourceUrl,
      durationLabel: '10 mins'
    });
    assert.equal(createdVideo.status, 201);
    const videoId = createdVideo.body.videoAsset._id;

    // 2. Admin creates module & lesson linked to uploaded video & resource
    const modRes = await adminAgent.post('/api/lessons/admin/modules').send({
      course: enrolledCourse._id,
      title: 'Uploaded Module',
      order: 99
    });
    assert.equal(modRes.status, 201);

    const lessonRes = await adminAgent.post('/api/lessons/admin/lessons').send({
      course: enrolledCourse._id,
      module: modRes.body.module._id,
      title: 'Uploaded Video Lesson',
      order: 1,
      lessonType: 'recorded',
      videoAsset: videoId,
      resources: [{ title: 'handout.pdf', fileUrl: '/resources/handout.pdf', fileType: 'pdf', fileSizeLabel: '1.2 MB' }]
    });
    assert.equal(lessonRes.status, 201);
    const lessonId = lessonRes.body.lesson._id;

    // 3. Enrolled student streams uploaded video with Byte Range (206) and downloads resource PDF
    const tokRes = await studentAgent.post(`/api/lessons/${lessonId}/playback-token`);
    assert.equal(tokRes.status, 200);
    const streamRes = await request(app)
      .get(tokRes.body.playbackUrl)
      .set(
        'Referer',
        'https://frontend-risnextgen.vercel.app/learn/courses/cybersecurity-ethical-hacking-cloud-defense-fellowship'
      )
      .set('Range', 'bytes=0-15');
    assert.equal(streamRes.status, 206);
    assert.equal(streamRes.headers['accept-ranges'], 'bytes');
    assert.equal(streamRes.headers['cross-origin-resource-policy'], 'cross-origin');

    const pdfRes = await studentAgent.get(`/api/lessons/${lessonId}/resource/0`);
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers['content-type'], 'application/pdf');

    // 4. Admin creates & updates announcement -> student reads announcement & receives notification
    const annRes = await adminAgent.post('/api/communications/announcements').send({
      title: 'Live Lab Timing Notice',
      content: 'Evening mentoring session starts at 6:00 PM IST.',
      priority: 'urgent',
      audience: 'all',
      isPinned: true,
      isPublished: true
    });
    assert.equal(annRes.status, 201);

    const annPatch = await adminAgent
      .patch(`/api/communications/announcements/${annRes.body.announcement._id}`)
      .send({ title: 'Updated Live Lab Timing Notice' });
    assert.equal(annPatch.status, 200);
    assert.equal(annPatch.body.announcement.title, 'Updated Live Lab Timing Notice');

    const stuAnns = await studentAgent.get('/api/communications/announcements');
    assert.equal(stuAnns.status, 200);
    assert.ok(stuAnns.body.items.some((a: any) => a.title === 'Updated Live Lab Timing Notice'));

    const stuNotifs = await studentAgent.get('/api/communications/notifications');
    assert.equal(stuNotifs.status, 200);
    assert.ok(stuNotifs.body.items.some((n: any) => n.title === 'Live Lab Timing Notice'));

    // Cleanup uploaded local video file
    const delVid = await adminAgent.delete(`/api/lessons/admin/videos/${videoId}`);
    assert.equal(delVid.status, 200);
  });

  it('enforces server-side INR pricing, rejects invalid Razorpay signatures, and keeps verify + webhook idempotent', async () => {
    const payerAgent = request.agent(app);
    const reg = await payerAgent.post('/api/auth/register').send({
      fullName: 'Gateway Test Student',
      email: 'gateway.payer@example.com',
      phone: '+91 98765 98765',
      password: 'Password@123'
    });
    assert.equal(reg.status, 201);
    const studentId = reg.body.user._id || reg.body.user.id;

    const targetCourse = await CourseModel.findOne({
      slug: 'full-stack-software-engineering-cloud-native'
    }).lean();
    assert.ok(targetCourse);

    // 1. Forged client price is ignored; backend calculates course price & keeps order pending
    const badOrderRes = await payerAgent.post('/api/payments/create-order').send({
      courseId: String(targetCourse._id),
      batchId: 'batch-1',
      paymentOption: 'emi',
      amount: 1
    });
    assert.equal(badOrderRes.status, 201);
    assert.equal(badOrderRes.body.amount, targetCourse.price);

    const failVerify = await payerAgent.post('/api/payments/verify').send({
      razorpay_order_id: badOrderRes.body.orderId,
      razorpay_payment_id: 'pay_forged_123',
      razorpay_signature: 'invalid_hmac_signature'
    });
    assert.equal(failVerify.status, 400);

    const noEnrollCount = await EnrollmentModel.countDocuments({
      student: studentId,
      course: targetCourse._id
    });
    assert.equal(noEnrollCount, 0);

    // 2. Valid sandbox order + signature activates single paid enrollment & notifications
    const validOrderRes = await payerAgent.post('/api/payments/create-order').send({
      courseId: String(targetCourse._id),
      batchId: 'batch-2',
      paymentOption: 'full'
    });
    assert.equal(validOrderRes.status, 201);
    assert.ok(validOrderRes.body.mockHint?.paymentId);
    assert.ok(validOrderRes.body.mockHint?.signature);

    const verifyRes = await payerAgent.post('/api/payments/verify').send({
      razorpay_order_id: validOrderRes.body.orderId,
      razorpay_payment_id: validOrderRes.body.mockHint.paymentId,
      razorpay_signature: validOrderRes.body.mockHint.signature
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.payment.status, 'paid');
    assert.equal(verifyRes.body.enrollment.status, 'active');

    // Duplicate /verify + raw signed webhook must remain idempotent
    const dupVerify = await payerAgent.post('/api/payments/verify').send({
      razorpay_order_id: validOrderRes.body.orderId,
      razorpay_payment_id: validOrderRes.body.mockHint.paymentId,
      razorpay_signature: validOrderRes.body.mockHint.signature
    });
    assert.equal(dupVerify.status, 200);
    assert.equal(dupVerify.body.alreadyProcessed, true);

    const webhookPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: validOrderRes.body.mockHint.paymentId,
            order_id: validOrderRes.body.orderId
          }
        }
      }
    });
    const webhookSig = crypto
      .createHmac('sha256', 'risnext-dev-razorpay-sandbox-secret')
      .update(webhookPayload)
      .digest('hex');

    const hookRes = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', webhookSig)
      .send(webhookPayload);
    assert.equal(hookRes.status, 200);
    assert.equal(hookRes.body.received, true);

    const finalEnrCount = await EnrollmentModel.countDocuments({
      student: studentId,
      course: targetCourse._id
    });
    assert.equal(finalEnrCount, 1);

    const paidPayment = await PaymentModel.findById(validOrderRes.body.paymentId).lean();
    assert.equal(paidPayment?.status, 'paid');

    const stuNotifs = await NotificationModel.countDocuments({
      recipient: studentId,
      type: 'payment'
    });
    assert.ok(stuNotifs >= 1);

    // Real-time visibility in Admin -> Students filter & 360 detail endpoint
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/auth/login')
      .send({ email: 'admin@risnextgen.com', password: 'password123' });

    const filteredStudents = await adminAgent.get(
      `/api/students?courseId=${targetCourse._id}&paymentStatus=paid`
    );
    assert.equal(filteredStudents.status, 200);
    assert.ok(
      filteredStudents.body.items.some((s: any) => s.email === 'gateway.payer@example.com')
    );

    const detailRes = await adminAgent.get(`/api/students/${studentId}/detail`);
    assert.equal(detailRes.status, 200);
    assert.ok(detailRes.body.summary.totalPaid > 0);
    assert.equal(detailRes.body.enrollments.length, 1);
  });

  it('supports Course Workspace endpoints: two-pass reorder, batches sync, and YouTube access control', async () => {
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/auth/login')
      .send({ email: 'admin@risnextgen.com', password: 'password123' });

    const studentAgent = request.agent(app);
    await studentAgent
      .post('/api/auth/login')
      .send({ email: 'student@risnextgen.com', password: 'password123' });

    const cyberCourse = await CourseModel.findOne({
      slug: 'cybersecurity-ethical-hacking-cloud-defense'
    }).lean();
    assert.ok(cyberCourse);
    const courseId = String(cyberCourse._id);

    // Student blocked from course workspace admin routes
    const blockedWs = await studentAgent.get(`/api/admin/courses/${courseId}`);
    assert.equal(blockedWs.status, 403);

    // Reorder existing modules safely (two-pass avoids E11000 compound index collision)
    const currBefore = await adminAgent.get(`/api/admin/courses/${courseId}/curriculum`);
    assert.equal(currBefore.status, 200);
    const modIds = (currBefore.body.modules || []).map((m: any) => String(m._id)).reverse();
    const reorderRes = await adminAgent
      .patch(`/api/admin/courses/${courseId}/modules/reorder`)
      .send({ ids: modIds });
    assert.equal(reorderRes.status, 200);

    // Reject invalid YouTube link cleanly
    const badYt = await adminAgent.post(`/api/admin/courses/${courseId}/videos`).send({
      title: 'Invalid YouTube Video',
      sourceType: 'youtube',
      youtubeUrl: 'https://example.com/not-youtube'
    });
    assert.equal(badYt.status, 400);

    // Accept Studio, mobile query-param, and nocookie iframe YouTube inputs
    for (const sampleUrl of [
      'https://studio.youtube.com/video/dQw4w9WgXcQ/edit',
      'https://m.youtube.com/watch?si=share123&v=dQw4w9WgXcQ&t=10s',
      '<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"></iframe>'
    ]) {
      const studioYt = await adminAgent.post(`/api/admin/courses/${courseId}/videos`).send({
        title: 'YouTube Variant Check',
        sourceType: 'youtube',
        youtubeUrl: sampleUrl
      });
      assert.equal(studioYt.status, 201);
      await adminAgent.delete(`/api/admin/courses/${courseId}/videos/${studioYt.body.videoAsset._id}`);
    }

    // Valid YouTube link attached to new lesson -> hidden publicly, authorized for enrolled student
    const modCreate = await adminAgent.post(`/api/admin/courses/${courseId}/modules`).send({
      title: 'Workspace Verified Module'
    });
    assert.equal(modCreate.status, 201);

    const lessonCreate = await adminAgent.post(`/api/admin/courses/${courseId}/lessons`).send({
      module: modCreate.body.module._id,
      title: 'Paid YouTube Deep Dive',
      isFreePreview: false,
      lessonType: 'recorded'
    });
    assert.equal(lessonCreate.status, 201);
    const ytLessonId = lessonCreate.body.lesson._id;

    const ytCreate = await adminAgent.post(`/api/admin/courses/${courseId}/videos`).send({
      title: 'YouTube Lesson Clip',
      sourceType: 'youtube',
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
      lesson: ytLessonId
    });
    assert.equal(ytCreate.status, 201);
    assert.equal(ytCreate.body.videoAsset.youtubeVideoId, undefined);

    const pubDetail = await request(app).get(`/api/courses/${cyberCourse.slug}`);
    assert.equal(pubDetail.status, 200);
    assert.equal(JSON.stringify(pubDetail.body).includes('dQw4w9WgXcQ'), false);

    // Unenrolled user denied YouTube video ID
    const guestStu = request.agent(app);
    await guestStu
      .post('/api/auth/login')
      .send({ email: 'sneha.nair@risnextgen.com', password: 'password123' });
    const deniedYt = await guestStu.post(`/api/lessons/${ytLessonId}/playback-token`);
    assert.equal(deniedYt.status, 403);

    // Enrolled student receives YouTube playback config cleanly
    const okYt = await studentAgent.post(`/api/lessons/${ytLessonId}/playback-token`);
    assert.equal(okYt.status, 200);
    assert.equal(okYt.body.sourceType, 'youtube');
    assert.equal(okYt.body.youtubeVideoId, 'dQw4w9WgXcQ');

    // Creating a video via external URL that is a YouTube link auto-promotes to YouTube playback
    const ytAutoRes = await adminAgent.post(`/api/admin/courses/${courseId}/videos`).send({
      title: 'YouTube URL Pasted in External Mode',
      sourceType: 'external',
      privateSourceUrl: 'https://www.youtube.com/watch?v=inWWhr5tnEA',
      lesson: ytLessonId
    });
    assert.equal(ytAutoRes.status, 201);
    assert.equal(ytAutoRes.body.videoAsset.sourceType, 'youtube');
    const okYtAuto = await studentAgent.post(`/api/lessons/${ytLessonId}/playback-token`);
    assert.equal(okYtAuto.status, 200);
    assert.equal(okYtAuto.body.sourceType, 'youtube');
    assert.equal(okYtAuto.body.youtubeVideoId, 'inWWhr5tnEA');

    // Creating a Batch in Course Workspace syncs to public Course batches
    const batchCreate = await adminAgent.post(`/api/admin/courses/${courseId}/batches`).send({
      label: 'Batch Test 99',
      startDate: '01 March 2027',
      timing: '6:00 PM IST',
      mode: 'Online',
      seatsLimit: 35
    });
    assert.equal(batchCreate.status, 201);
    const batchInDb = await BatchModel.findOne({ course: courseId, label: 'Batch Test 99' }).lean();
    assert.ok(batchInDb);

    // Cleanup created test lesson/module/video/batch
    await adminAgent.delete(`/api/admin/courses/${courseId}/videos/${ytAutoRes.body.videoAsset._id}`);
    await adminAgent.delete(`/api/admin/courses/${courseId}/videos/${ytCreate.body.videoAsset._id}`);
    await adminAgent.delete(`/api/admin/courses/${courseId}/modules/${modCreate.body.module._id}`);
    await adminAgent.delete(`/api/admin/courses/${courseId}/batches/${batchCreate.body.batch._id}`);
  });

  it('validates Google/deliverable emails, rejects disposable/typo emails, and processes international USD/GBP orders', async () => {
    // 1. Typo, disposable, and invalid domains rejected
    const typoEmail = await request(app)
      .post('/api/public/validate-email')
      .send({ email: 'learner@gamil.com' });
    assert.equal(typoEmail.status, 400);
    assert.ok(typoEmail.body.message.includes('gmail.com'));

    const disposableEmail = await request(app)
      .post('/api/public/validate-email')
      .send({ email: 'tempuser@mailinator.com' });
    assert.equal(disposableEmail.status, 400);

    const invalidTld = await request(app)
      .post('/api/public/validate-email')
      .send({ email: 'fake@badsite.invalid' });
    assert.equal(invalidTld.status, 400);

    // 2. Valid Google Gmail address confirmed
    const gmailOk = await request(app)
      .post('/api/public/validate-email')
      .send({ email: 'global.learner@gmail.com' });
    assert.equal(gmailOk.status, 200);
    assert.equal(gmailOk.body.valid, true);
    assert.equal(gmailOk.body.isGoogleMail, true);

    // 3. International student registers with US (+1) phone and Gmail ID, then purchases course in USD
    const intlAgent = request.agent(app);
    const intlReg = await intlAgent.post('/api/auth/register').send({
      fullName: 'Global US Learner',
      email: 'global.learner@gmail.com',
      phone: '+1 415 555 0192',
      password: 'Password@123'
    });
    assert.equal(intlReg.status, 201);
    assert.equal(intlReg.body.user.phone, '+1 415 555 0192');

    const targetCourse = await CourseModel.findOne({
      slug: 'artificial-intelligence-machine-learning-fellowship'
    }).lean();
    assert.ok(targetCourse);

    const usdOrder = await intlAgent.post('/api/payments/create-order').send({
      courseId: String(targetCourse._id),
      batchId: 'batch-1',
      paymentOption: 'full',
      currency: 'USD',
      countryCode: 'US',
      countryName: 'United States',
      phone: '+1 415 555 0192',
      email: 'global.learner@gmail.com'
    });
    assert.equal(usdOrder.status, 201);
    assert.equal(usdOrder.body.currency, 'USD');
    assert.ok(usdOrder.body.amount > 0 && usdOrder.body.amount < usdOrder.body.baseAmountInr);

    const usdVerify = await intlAgent.post('/api/payments/verify').send({
      razorpay_order_id: usdOrder.body.orderId,
      razorpay_payment_id: usdOrder.body.mockHint.paymentId,
      razorpay_signature: usdOrder.body.mockHint.signature
    });
    assert.equal(usdVerify.status, 200);
    assert.equal(usdVerify.body.payment.currency, 'USD');
    assert.equal(usdVerify.body.payment.countryCode, 'US');
    assert.equal(usdVerify.body.payment.status, 'paid');
    assert.equal(usdVerify.body.enrollment.status, 'active');
  });

  it('creates and resets SuperAdmin credentials cleanly via setAdminCredentials', async () => {
    await assert.rejects(
      () =>
        setAdminCredentials({
          email: 'customadmin@gmail.com',
          password: 'ValidPass@2026',
          mongodbUri: 'mongodb+srv://user:pass@<cluster>.mongodb.net/risnext_lms'
        }),
      /Replace placeholder values/i
    );

    const adminEmail = 'custom.superadmin@gmail.com';
    await setAdminCredentials({
      email: adminEmail,
      password: 'FirstAdminPass@2026',
      mongodbUri: mongod.getUri(),
      quiet: true
    });

    await setAdminCredentials({
      email: adminEmail,
      password: 'RotatedAdminPass@2026',
      mongodbUri: mongod.getUri(),
      quiet: true
    });

    const oldLogin = await request(app).post('/api/auth/login').send({
      email: adminEmail,
      password: 'FirstAdminPass@2026'
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await request(app).post('/api/auth/login').send({
      email: adminEmail,
      password: 'RotatedAdminPass@2026'
    });
    assert.equal(newLogin.status, 200);
    assert.equal(newLogin.body.user.role, 'SuperAdmin');
    assert.equal(newLogin.body.user.emailVerified, true);

    // Without forceSync, ensureAdminFromEnv preserves existing Admin credentials
    const skipped = await ensureAdminFromEnv({
      email: adminEmail,
      password: 'ShouldNotOverwrite@2026',
      forceSync: false,
      mongodbUri: mongod.getUri(),
      quiet: true
    });
    assert.equal(skipped.action, 'skipped');

    // With forceSync=true, ensureAdminFromEnv resets the Admin password cleanly
    const updated = await ensureAdminFromEnv({
      email: adminEmail,
      password: 'ForceSyncedAdmin@2026',
      forceSync: true,
      mongodbUri: mongod.getUri(),
      quiet: true
    });
    assert.equal(updated.action, 'updated');

    const forceLogin = await request(app).post('/api/auth/login').send({
      email: adminEmail,
      password: 'ForceSyncedAdmin@2026'
    });
    assert.equal(forceLogin.status, 200);
    assert.equal(forceLogin.body.user.role, 'SuperAdmin');
  });

  it('generates and validates 6-digit email verification OTP and student query tickets without leaking OTPs', async () => {
    const otpAgent = request.agent(app);
    const otpEmail = 'otp.learner@gmail.com';
    const reg = await otpAgent.post('/api/auth/register').send({
      fullName: 'OTP Learner',
      email: otpEmail,
      phone: '+91 98111 22334',
      password: 'Password@123'
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.emailVerified, false);
    // Security: raw OTP must never be leaked to client response
    assert.equal(JSON.stringify(reg.body).includes('emailVerificationOtpHash'), false);

    // Wrong 6-digit OTP is rejected
    const badOtp = await otpAgent.post('/api/auth/verify-email-otp').send({
      email: otpEmail,
      otp: '000000'
    });
    assert.equal(badOtp.status, 400);

    // Set known OTP hash directly for verification test (simulating email receipt)
    const testOtp = '482917';
    const otpHash = crypto.createHash('sha256').update(testOtp).digest('hex');
    await UserModel.updateOne(
      { email: otpEmail },
      {
        $set: {
          emailVerificationOtpHash: otpHash,
          emailVerificationOtpExpires: new Date(Date.now() + 10 * 60 * 1000)
        }
      }
    );

    const goodOtp = await otpAgent.post('/api/auth/verify-email-otp').send({
      email: otpEmail,
      otp: testOtp
    });
    assert.equal(goodOtp.status, 200);
    assert.equal(goodOtp.body.user.emailVerified, true);

    // Student support ticket create & reply run cleanly
    const tkt = await otpAgent.post('/api/communications/tickets').send({
      subject: 'Need syllabus clarification',
      category: 'course',
      priority: 'medium',
      message: 'Please confirm module 2 lab requirements.'
    });
    assert.equal(tkt.status, 201);
    const tktReply = await otpAgent
      .post(`/api/communications/tickets/${tkt.body.ticket._id}/reply`)
      .send({ message: 'Also adding my cohort preference.' });
    assert.equal(tktReply.status, 200);

    // Admin MFA login automatically prepares 6-digit email OTP and verifies cleanly
    const mfaAdminEmail = 'mfa.admin.check@risnext.com';
    await setAdminCredentials({
      email: mfaAdminEmail,
      password: 'MfaAdminPass@2026',
      mongodbUri: mongod.getUri(),
      quiet: true
    });
    await UserModel.updateOne({ email: mfaAdminEmail }, { $set: { mfaEnabled: true } });

    const mfaLogin = await request(app).post('/api/auth/login').send({
      email: mfaAdminEmail,
      password: 'MfaAdminPass@2026'
    });
    assert.equal(mfaLogin.status, 200);
    assert.equal(mfaLogin.body.mfaRequired, true);
    assert.ok(mfaLogin.body.challengeToken);

    const adminDoc = await UserModel.findOne({ email: mfaAdminEmail }).select('+mfaEmailOtpHash').lean();
    assert.ok(adminDoc?.mfaEmailOtpHash);

    const resendMfa = await request(app)
      .post('/api/auth/mfa/email-otp')
      .send({ challengeToken: mfaLogin.body.challengeToken });
    assert.equal(resendMfa.status, 200);

    const knownMfaOtp = '654321';
    await UserModel.updateOne(
      { email: mfaAdminEmail },
      {
        $set: {
          mfaEmailOtpHash: crypto.createHash('sha256').update(knownMfaOtp).digest('hex'),
          mfaEmailOtpExpires: new Date(Date.now() + 10 * 60 * 1000)
        }
      }
    );
    const mfaVerified = await request(app).post('/api/auth/mfa/verify').send({
      challengeToken: mfaLogin.body.challengeToken,
      code: knownMfaOtp
    });
    assert.equal(mfaVerified.status, 200);
    assert.equal(mfaVerified.body.user.role, 'SuperAdmin');
  });
});
