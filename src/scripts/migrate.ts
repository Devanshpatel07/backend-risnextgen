import mongoose from 'mongoose';
import { pathToFileURL } from 'url';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import {
  BatchModel,
  CourseModel,
  EnrollmentModel,
  LessonModel,
  LiveSessionModel,
  PaymentModel,
  SettingModel,
  VideoAssetModel
} from '../models/index.js';
import { extractYouTubeVideoId } from '../utils/youtube.js';

export async function migrateDatabase(options: { quiet?: boolean } = {}) {
  const log = (...args: unknown[]) => {
    if (!options.quiet) console.log(...args);
  };

  log('[MIGRATE] Starting safe LMS refactor migration...');

  // 1. Copy legacy mentors collection -> SettingModel.publicMentors
  let migratedMentors = 0;
  const db = mongoose.connection.db;
  if (db) {
    const collections = await db.listCollections({ name: 'mentors' }).toArray();
    if (collections.length > 0) {
      const legacyMentors = await db.collection('mentors').find({}).sort({ displayOrder: 1 }).toArray();
      if (legacyMentors.length > 0) {
        const settings = await SettingModel.findOneAndUpdate(
          { key: 'platform_settings' },
          { $setOnInsert: { key: 'platform_settings' } },
          { upsert: true, new: true }
        );
        const existingNames = new Set(
          (settings.publicMentors || []).map((m) => m.fullName.toLowerCase())
        );
        for (const lm of legacyMentors) {
          if (lm.fullName && !existingNames.has(String(lm.fullName).toLowerCase())) {
            settings.publicMentors.push({
              fullName: String(lm.fullName),
              roleTitle: String(lm.roleTitle || 'Industry Mentor'),
              pedigree: String(lm.pedigree || 'Senior Practitioner'),
              education: lm.education ? String(lm.education) : undefined,
              bio: String(lm.bio || ''),
              avatarUrl: lm.avatarUrl ? String(lm.avatarUrl) : undefined,
              skills: Array.isArray(lm.skills) ? lm.skills.map(String) : [],
              experienceYears: typeof lm.experienceYears === 'number' ? lm.experienceYears : 10,
              isFeatured: true
            });
            migratedMentors++;
          }
        }
        if (migratedMentors > 0) {
          await settings.save();
        }
      }
    }
  }
  log(`[MIGRATE] Migrated public mentors into website settings: ${migratedMentors}`);

  // 2. Unset deprecated course.mentor reference while preserving denormalized mentorName fields
  const unsetCourseMentorRes = await CourseModel.updateMany(
    { mentor: { $exists: true } },
    { $unset: { mentor: '' } }
  );
  log(`[MIGRATE] Cleared obsolete course.mentor refs: ${unsetCourseMentorRes.modifiedCount}`);

  // 3. Backfill normalized BatchModel records from Course.batches & recalculate enrolledCount
  const courses = await CourseModel.find().lean();
  let batchesUpserted = 0;
  for (const crs of courses) {
    const embeddedBatches =
      crs.batches && crs.batches.length > 0
        ? crs.batches
        : [
            {
              batchId: 'batch-1',
              label: 'Batch 1',
              startDate: '21 November 2026',
              timing: crs.liveTiming || '6:00 PM IST (Online Live)',
              mode: 'Online',
              seatsLimit: 40,
              isOpen: true
            }
          ];

    for (const b of embeddedBatches) {
      const enrolledCount = await EnrollmentModel.countDocuments({
        course: crs._id,
        batchId: b.batchId,
        status: { $in: ['active', 'completed'] }
      });

      const res = await BatchModel.findOneAndUpdate(
        { course: crs._id, batchId: b.batchId },
        {
          $setOnInsert: {
            course: crs._id,
            batchId: b.batchId,
            label: b.label,
            startDate: b.startDate,
            endDate: (b as { endDate?: string }).endDate,
            timing: b.timing || '6:00 PM IST (Online Live)',
            mode: (b as { mode?: string }).mode || 'Online',
            seatsLimit: b.seatsLimit || 40,
            isOpen: b.isOpen !== false
          },
          $set: { enrolledCount }
        },
        { upsert: true, new: true }
      );
      if (res) batchesUpserted++;
    }
  }
  log(`[MIGRATE] Synced normalized BatchModel records: ${batchesUpserted}`);

  // 4. Normalize Payment statuses ('captured' -> 'paid') and fill gatewayName/paidAt
  const legacyPayments = await PaymentModel.find({
    $or: [{ status: 'captured' }, { gatewayName: { $exists: false } }]
  });
  let migratedPayments = 0;
  for (const pay of legacyPayments) {
    let changed = false;
    if (pay.status === 'captured') {
      pay.status = 'paid';
      changed = true;
    }
    if ((pay.status === 'paid') && !pay.paidAt) {
      pay.paidAt = pay.createdAt || new Date();
      changed = true;
    }
    if (!pay.gatewayName) {
      pay.gatewayName = pay.provider === 'razorpay' ? 'razorpay' : 'manual';
      changed = true;
    }
    if (changed) {
      await pay.save();
      migratedPayments++;
    }
  }
  log(`[MIGRATE] Normalized legacy payments: ${migratedPayments}`);

  // 5. Backfill VideoAsset sourceType & youtubeVideoId, and link lesson backref
  const assets = await VideoAssetModel.find()
    .select('+storageKey +privateSourceUrl +youtubeVideoId')
    .exec();
  let migratedAssets = 0;
  for (const asset of assets) {
    let changed = false;
    if (!asset.sourceType) {
      if (asset.provider === 'youtube' || asset.youtubeVideoId) {
        asset.sourceType = 'youtube';
      } else if (asset.storageKey) {
        asset.sourceType = 'upload';
      } else {
        asset.sourceType = 'external';
      }
      changed = true;
    }
    if (
      (asset.sourceType === 'youtube' || asset.provider === 'youtube') &&
      asset.privateSourceUrl &&
      !asset.youtubeVideoId
    ) {
      const id = extractYouTubeVideoId(asset.privateSourceUrl);
      if (id) {
        asset.youtubeVideoId = id;
        changed = true;
      }
    }
    if (!asset.lesson) {
      const linkedLesson = await LessonModel.findOne({ videoAsset: asset._id }).select('_id').lean();
      if (linkedLesson) {
        asset.lesson = linkedLesson._id;
        changed = true;
      }
    }
    if (changed) {
      await asset.save();
      migratedAssets++;
    }
  }
  log(`[MIGRATE] Backfilled VideoAsset sourceType/refs: ${migratedAssets}`);

  // 6. Rename LiveSession.instructorName -> mentorName
  let migratedSessions = 0;
  const sessionCollection = LiveSessionModel.collection;
  const legacySessions = await sessionCollection
    .find({ instructorName: { $exists: true } })
    .toArray();
  for (const ls of legacySessions) {
    await sessionCollection.updateOne(
      { _id: ls._id },
      {
        $set: {
          mentorName: ls.mentorName || ls.instructorName || 'RIS Industry Mentor'
        },
        $unset: { instructorName: '' }
      }
    );
    migratedSessions++;
  }
  log(`[MIGRATE] Migrated LiveSession instructorName -> mentorName: ${migratedSessions}`);
  log('[MIGRATE] Completed safely.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  connectDatabase(env.mongodbUri)
    .then(() => migrateDatabase())
    .then(() => disconnectDatabase())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[MIGRATE ERROR]', err);
      process.exit(1);
    });
}
