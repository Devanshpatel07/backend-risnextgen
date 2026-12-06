import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import {
  AnnouncementModel,
  AssignmentModel,
  AttendanceModel,
  AuditLogModel,
  BatchModel,
  CareerApplicationModel,
  CertificateModel,
  CourseModel,
  EnrollmentModel,
  LessonModel,
  LessonProgressModel,
  LiveSessionModel,
  ModuleModel,
  NotificationModel,
  PaymentModel,
  QuestionModel,
  QuizAttemptModel,
  QuizModel,
  SubmissionModel,
  SupportTicketModel,
  UserModel,
  VideoAssetModel
} from '../models/index.js';

const DEMO_USER_EMAILS = [
  'student@risnextgen.com',
  'rohit.deshmukh@risnextgen.com',
  'sneha.nair@risnextgen.com',
  'qa.payer@example.com',
  'gateway.payer@example.com'
];

async function cleanMockData() {
  const wipeCatalogToo = process.argv.includes('--blank-courses');
  await connectDatabase(env.mongodbUri);

  // 1. Delete seeded/QA demo student accounts and their activity records
  const demoUsers = await UserModel.find({ email: { $in: DEMO_USER_EMAILS } })
    .select('_id email')
    .lean();
  const demoUserIds = demoUsers.map((u) => u._id);

  if (demoUserIds.length > 0) {
    await Promise.all([
      EnrollmentModel.deleteMany({ student: { $in: demoUserIds } }),
      LessonProgressModel.deleteMany({ student: { $in: demoUserIds } }),
      SubmissionModel.deleteMany({ student: { $in: demoUserIds } }),
      QuizAttemptModel.deleteMany({ student: { $in: demoUserIds } }),
      CertificateModel.deleteMany({ student: { $in: demoUserIds } }),
      AttendanceModel.deleteMany({ student: { $in: demoUserIds } }),
      PaymentModel.deleteMany({ student: { $in: demoUserIds } }),
      SupportTicketModel.deleteMany({ user: { $in: demoUserIds } }),
      NotificationModel.deleteMany({ recipient: { $in: demoUserIds } }),
      UserModel.deleteMany({ _id: { $in: demoUserIds } })
    ]);
  }

  // 2. Remove seeded sample w3schools placeholder videos, seeded PAY-2026 payments & sample tickets/apps
  const delVideos = await VideoAssetModel.deleteMany({
    privateSourceUrl: { $regex: 'w3schools\\.com/html/mov_bbb', $options: 'i' }
  });
  await LessonModel.updateMany(
    { videoAsset: { $exists: true } },
    {}
  );

  // Unlink any lessons referencing deleted video assets
  const existingVideoIds = new Set(
    (await VideoAssetModel.find().select('_id').lean()).map((v) => String(v._id))
  );
  const allLessons = await LessonModel.find({ videoAsset: { $ne: null } }).select('_id videoAsset').lean();
  for (const lesson of allLessons) {
    if (lesson.videoAsset && !existingVideoIds.has(String(lesson.videoAsset))) {
      await LessonModel.findByIdAndUpdate(lesson._id, { $unset: { videoAsset: '' } });
    }
  }

  await PaymentModel.deleteMany({ receiptCode: { $regex: '^PAY-2026-' } });
  await SupportTicketModel.deleteMany({ ticketCode: { $in: ['TKT-2026-001'] } });
  await CareerApplicationModel.deleteMany({
    applicationCode: { $in: ['APP-2026-001', 'APP-2026-002'] }
  });
  await AnnouncementModel.deleteMany({
    title: {
      $in: [
        'Online Masterclasses Live at 6:00 PM IST',
        'Batch 1, Batch 2 & Batch 3 Admissions Schedule'
      ]
    }
  });
  await AuditLogModel.deleteMany({ action: 'SYSTEM_SEED_COMPLETE' });

  if (wipeCatalogToo) {
    await Promise.all([
      CourseModel.deleteMany({}),
      ModuleModel.deleteMany({}),
      LessonModel.deleteMany({}),
      VideoAssetModel.deleteMany({}),
      BatchModel.deleteMany({}),
      AssignmentModel.deleteMany({}),
      SubmissionModel.deleteMany({}),
      QuizModel.deleteMany({}),
      QuestionModel.deleteMany({}),
      QuizAttemptModel.deleteMany({}),
      LiveSessionModel.deleteMany({}),
      AttendanceModel.deleteMany({}),
      CertificateModel.deleteMany({})
    ]);
    console.log('[CLEAN] Wiped seeded demo catalog courses, modules, lessons, and assessments (--blank-courses).');
  }

  console.log(
    `[CLEAN] Removed ${demoUserIds.length} demo accounts and ${delVideos.deletedCount} sample placeholder videos.`
  );
  await disconnectDatabase();
}

cleanMockData()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[CLEAN ERROR]', err);
    process.exit(1);
  });
