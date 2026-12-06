import { LiveSessionModel } from '../models/LiveSession.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { NotificationModel } from '../models/Notification.model.js';

let intervalRef: NodeJS.Timeout | null = null;

export async function runLiveSessionReminderSweep() {
  const now = new Date();
  const nextTwoHours = new Date(now.getTime() + 2 * 60 * 60 * 1000);

  const upcomingSessions = await LiveSessionModel.find({
    status: 'scheduled',
    scheduledAt: { $gte: now, $lte: nextTwoHours }
  }).lean();

  for (const session of upcomingSessions) {
    const enrollments = await EnrollmentModel.find({
      course: session.course,
      status: 'active'
    })
      .select('student')
      .lean();

    for (const enr of enrollments) {
      const exists = await NotificationModel.findOne({
        recipient: enr.student,
        type: 'live_class',
        title: `Reminder: ${session.title}`
      }).lean();

      if (!exists) {
        await NotificationModel.create({
          recipient: enr.student,
          title: `Reminder: ${session.title}`,
          message: `Starts soon at ${session.timingLabel}. Join from your Live Classes portal.`,
          type: 'live_class',
          actionUrl: '/learn/live-classes'
        });
      }
    }
  }
}

export function startBackgroundJobs() {
  if (intervalRef) return;
  intervalRef = setInterval(() => {
    runLiveSessionReminderSweep().catch((err) =>
      console.warn('[JOB WARN] Reminder sweep failed:', (err as Error).message)
    );
  }, 15 * 60 * 1000);
}
