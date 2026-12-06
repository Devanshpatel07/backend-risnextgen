import { EnrollmentModel } from '../models/Enrollment.model.js';
import { LessonProgressModel } from '../models/LessonProgress.model.js';
import { UserModel } from '../models/User.model.js';
import { CourseModel } from '../models/Course.model.js';
import { PaymentModel } from '../models/Payment.model.js';
import { CertificateModel } from '../models/Certificate.model.js';
import { SupportTicketModel } from '../models/SupportTicket.model.js';
import { AuditLogModel } from '../models/AuditLog.model.js';

export const AnalyticsService = {
  async getAdminDashboardMetrics() {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
    sixMonthsAgo.setDate(1);
    sixMonthsAgo.setHours(0, 0, 0, 0);

    const [
      totalStudents,
      activeStudents,
      suspendedStudents,
      totalCourses,
      publishedCourses,
      totalEnrollments,
      completionAgg,
      revenueAgg,
      enrollmentTrendAgg,
      batchDistributionAgg,
      coursePopularityAgg,
      recentRegistrations,
      recentActivities,
      openTicketsCount,
      certificatesCount
    ] = await Promise.all([
      UserModel.countDocuments({ role: 'Student' }),
      UserModel.countDocuments({ role: 'Student', status: 'active' }),
      UserModel.countDocuments({ role: 'Student', status: 'suspended' }),
      CourseModel.countDocuments(),
      CourseModel.countDocuments({ isPublished: true }),
      EnrollmentModel.countDocuments({ status: { $in: ['active', 'completed'] } }),
      EnrollmentModel.aggregate([
        { $match: { status: { $in: ['active', 'completed'] } } },
        {
          $group: {
            _id: null,
            avgProgress: { $avg: '$progressPercent' },
            completedCount: {
              $sum: { $cond: [{ $gte: ['$progressPercent', 100] }, 1, 0] }
            },
            totalLearningSeconds: { $sum: '$totalLearningSeconds' }
          }
        }
      ]),
      PaymentModel.aggregate([
        { $match: { status: { $in: ['paid', 'captured', 'pending'] } } },
        {
          $group: {
            _id: '$status',
            totalAmount: { $sum: { $ifNull: ['$baseAmountInr', '$amount'] } },
            count: { $sum: 1 }
          }
        }
      ]),
      EnrollmentModel.aggregate([
        { $match: { enrolledAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: {
              year: { $year: '$enrolledAt' },
              month: { $month: '$enrolledAt' }
            },
            enrollments: { $sum: 1 },
            avgProgress: { $avg: '$progressPercent' }
          }
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } }
      ]),
      EnrollmentModel.aggregate([
        {
          $group: {
            _id: { batchId: '$batchId', batchLabel: '$batchLabel', batchDate: '$batchDate' },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id.batchId': 1 } }
      ]),
      EnrollmentModel.aggregate([
        {
          $group: {
            _id: '$course',
            enrolledCount: { $sum: 1 },
            avgProgress: { $avg: '$progressPercent' }
          }
        },
        { $sort: { enrolledCount: -1 } },
        { $limit: 6 },
        {
          $lookup: {
            from: 'courses',
            localField: '_id',
            foreignField: '_id',
            as: 'courseDoc'
          }
        },
        { $unwind: '$courseDoc' },
        {
          $project: {
            courseId: '$_id',
            title: '$courseDoc.title',
            category: '$courseDoc.categoryName',
            enrolledCount: 1,
            avgProgress: { $round: ['$avgProgress', 1] }
          }
        }
      ]),
      UserModel.find({ role: 'Student' })
        .select('fullName email phone studentCode status emailVerified createdAt')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      AuditLogModel.find().sort({ createdAt: -1 }).limit(10).lean(),
      SupportTicketModel.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
      CertificateModel.countDocuments({ status: 'issued' })
    ]);

    const weeklyWatchAgg = await LessonProgressModel.aggregate([
      { $match: { lastWatchedAt: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$lastWatchedAt' } },
          learningMinutes: { $sum: { $divide: ['$watchedSeconds', 60] } },
          activeLessons: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } },
      { $limit: 14 }
    ]);

    const completionStats = completionAgg[0] || {
      avgProgress: 0,
      completedCount: 0,
      totalLearningSeconds: 0
    };

    const capturedRev = revenueAgg
      .filter((r) => r._id === 'paid' || r._id === 'captured')
      .reduce((sum, r) => sum + (r.totalAmount || 0), 0);
    const pendingRev = revenueAgg.find((r) => r._id === 'pending')?.totalAmount || 0;

    return {
      overview: {
        totalStudents,
        activeStudents,
        suspendedStudents,
        totalCourses,
        publishedCourses,
        totalEnrollments,
        courseCompletionRate: Math.round(completionStats.avgProgress || 0),
        completedCoursesCount: completionStats.completedCount || 0,
        totalLearningHours: Math.round((completionStats.totalLearningSeconds || 0) / 3600),
        capturedRevenue: capturedRev,
        pendingRevenue: pendingRev,
        openTicketsCount,
        certificatesIssued: certificatesCount
      },
      charts: {
        enrollmentTrend: enrollmentTrendAgg.map((row) => ({
          period: `${row._id.year}-${String(row._id.month).padStart(2, '0')}`,
          enrollments: row.enrollments,
          avgProgress: Math.round(row.avgProgress || 0)
        })),
        batchDistribution: batchDistributionAgg.map((b) => ({
          batchId: b._id.batchId,
          batchLabel: b._id.batchLabel,
          batchDate: b._id.batchDate,
          students: b.count
        })),
        coursePopularity: coursePopularityAgg,
        learningVelocity: weeklyWatchAgg.map((d) => ({
          date: d._id,
          minutes: Math.round(d.learningMinutes || 0),
          lessons: d.activeLessons
        }))
      },
      recentRegistrations,
      recentActivities
    };
  }
};
