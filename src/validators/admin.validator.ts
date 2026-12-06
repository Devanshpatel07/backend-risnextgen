import { z } from 'zod';
import { isValidYouTubeUrl } from '../utils/youtube.js';

export const createModuleSchema = z.object({
  course: z.string().min(1).optional(),
  title: z.string().trim().min(2, 'Module title must be at least 2 characters.').max(180),
  description: z.string().trim().max(1000).optional(),
  order: z.coerce.number().int().min(1).optional(),
  isPublished: z.boolean().default(true)
});

export const createLessonSchema = z.object({
  course: z.string().min(1).optional(),
  module: z.string().min(1, 'Please select a module.'),
  title: z.string().trim().min(2, 'Lesson title must be at least 2 characters.').max(200),
  description: z.string().trim().max(2000).optional(),
  order: z.coerce.number().int().min(1).optional(),
  durationSeconds: z.coerce.number().min(0).default(2700),
  durationLabel: z.string().trim().default('45 mins'),
  lessonType: z.enum(['recorded', 'reading', 'lab']).default('recorded'),
  videoAsset: z.string().optional(),
  resources: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        fileUrl: z.string().trim().min(1),
        fileType: z.enum(['pdf', 'code', 'doc', 'link']).default('pdf'),
        fileSizeLabel: z.string().trim().optional()
      })
    )
    .default([]),
  notesContent: z.string().trim().max(8000).optional(),
  speakerName: z.string().trim().optional(),
  recordedDateLabel: z.string().trim().optional(),
  isFreePreview: z.boolean().default(false),
  isPublished: z.boolean().default(true)
});

export const createVideoAssetSchema = z
  .object({
    title: z.string().trim().min(2, 'Recording title must be at least 2 characters.').max(200),
    course: z.string().min(1).optional(),
    module: z.string().optional(),
    lesson: z.string().optional(),
    sourceType: z.enum(['youtube', 'upload', 'external']).default('external'),
    provider: z.enum(['local_stream', 'youtube', 's3', 'cloudinary', 'mux']).default('local_stream'),
    youtubeUrl: z.string().trim().optional(),
    storageKey: z.string().trim().optional(),
    mimeType: z.string().trim().optional(),
    sizeBytes: z.coerce.number().min(0).optional(),
    privateSourceUrl: z.string().trim().optional(),
    thumbnailUrl: z.string().trim().optional(),
    durationSeconds: z.coerce.number().min(0).default(2700),
    durationLabel: z.string().trim().default('45 mins'),
    speakerName: z.string().trim().optional(),
    recordedDateLabel: z.string().trim().optional(),
    watermarkEnabled: z.boolean().default(true),
    isActive: z.boolean().default(true)
  })
  .superRefine((val, ctx) => {
    if (val.sourceType === 'youtube') {
      const candidate = val.youtubeUrl || val.privateSourceUrl || '';
      if (!candidate || !isValidYouTubeUrl(candidate)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['youtubeUrl'],
          message: 'Please provide a valid YouTube video URL (youtube.com/watch?v=..., youtu.be/..., embed, or shorts).'
        });
      }
    } else if (val.sourceType === 'upload') {
      if (!val.storageKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['storageKey'],
          message: 'Please upload a video file first.'
        });
      }
    } else {
      if (!val.privateSourceUrl && !val.storageKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['privateSourceUrl'],
          message: 'Please provide an external media URL or upload a file.'
        });
      }
    }
  });

export const createBatchSchema = z.object({
  batchId: z.string().trim().min(1).optional(),
  label: z.string().trim().min(2, 'Batch label is required.').max(80),
  startDate: z.string().trim().min(2, 'Start date is required.').max(80),
  endDate: z.string().trim().max(80).optional(),
  timing: z.string().trim().default('6:00 PM IST (Online Live)'),
  mode: z.string().trim().default('Online'),
  seatsLimit: z.coerce.number().int().min(1, 'Seats limit must be at least 1.').default(40),
  isOpen: z.boolean().default(true)
});

export const updateBatchSchema = createBatchSchema.partial();

export const reorderIdsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1),
  moduleId: z.string().min(1).optional()
});

export const createAssignmentSchema = z.object({
  course: z.string().min(1).optional(),
  module: z.string().optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(3, 'Assignment instructions must be at least 3 characters.').max(4000),
  instructions: z.string().trim().max(4000).optional(),
  maxScore: z.coerce.number().min(1).default(100),
  dueDate: z.string().min(1),
  attachmentUrl: z.string().trim().optional(),
  isPublished: z.boolean().default(true)
});

export const createQuizSchema = z.object({
  course: z.string().min(1).optional(),
  module: z.string().optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1500).optional(),
  timeLimitMinutes: z.coerce.number().min(1).default(20),
  passingPercentage: z.coerce.number().min(1).max(100).default(60),
  maxAttempts: z.coerce.number().min(1).default(3),
  isPublished: z.boolean().default(true),
  questions: z
    .array(
      z.object({
        prompt: z.string().trim().min(3),
        options: z.array(
          z.object({
            id: z.string().min(1),
            text: z.string().trim().min(1)
          })
        ),
        correctOptionId: z.string().min(1),
        explanation: z.string().trim().optional(),
        points: z.coerce.number().min(1).default(1),
        order: z.coerce.number().int().min(1).default(1)
      })
    )
    .optional()
});

export const createLiveSessionSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional(),
  course: z.string().min(1).optional(),
  batchId: z.string().trim().default('batch-1'),
  batchLabel: z.string().trim().default('Batch 1'),
  mentorName: z.string().trim().min(2, 'Session host / mentor name is required.'),
  scheduledAt: z.string().min(1),
  durationMinutes: z.coerce.number().min(15).default(90),
  timingLabel: z.string().trim().default('6:00 PM IST'),
  platform: z.enum(['Zoom', 'Google Meet', 'RIS Live Room']).default('Zoom'),
  meetingUrl: z.string().trim().url('Valid meeting URL is required'),
  meetingPasscode: z.string().trim().optional(),
  status: z.enum(['scheduled', 'live', 'completed', 'cancelled']).default('scheduled'),
  recordingAsset: z.string().optional()
});

export const markAttendanceSchema = z.object({
  liveSessionId: z.string().min(1).optional(),
  records: z.array(
    z.object({
      studentId: z.string().min(1),
      status: z.enum(['present', 'absent', 'late', 'excused']),
      remarks: z.string().trim().max(400).optional()
    })
  )
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(2, 'Announcement title must be at least 2 characters.').max(200),
  content: z
    .string()
    .trim()
    .min(3, 'Announcement content must be at least 3 characters.')
    .max(4000),
  audience: z.enum(['all', 'course', 'admins']).default('all'),
  course: z.string().optional(),
  priority: z.enum(['info', 'important', 'urgent']).default('info'),
  isPinned: z.boolean().default(false),
  isPublished: z.boolean().default(true)
});

export const updateAnnouncementSchema = createAnnouncementSchema.partial();
