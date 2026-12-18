import { Request, Response } from 'express';
import { AnnouncementModel } from '../models/Announcement.model.js';
import { NotificationModel } from '../models/Notification.model.js';
import { SupportTicketModel } from '../models/SupportTicket.model.js';
import { UserModel } from '../models/User.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { EmailService } from '../services/email.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const CommunicationController = {
  // Announcements
  listAnnouncements: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    if (isAdmin) {
      const items = await AnnouncementModel.find()
        .populate('course', 'title')
        .sort({ isPinned: -1, publishedAt: -1 })
        .lean();
      return res.json({ success: true, items });
    }

    const enrollments = await EnrollmentModel.find({
      student: req.user!.id,
      status: { $in: ['active', 'completed'] }
    })
      .select('course')
      .lean();
    const courseIds = enrollments.map((e) => e.course);

    const items = await AnnouncementModel.find({
      isPublished: true,
      $or: [
        { audience: 'all' },
        { audience: 'course', course: { $in: courseIds } }
      ]
    })
      .populate('course', 'title')
      .sort({ isPinned: -1, publishedAt: -1 })
      .lean();

    return res.json({ success: true, items });
  }),

  createAnnouncement: asyncHandler(async (req: Request, res: Response) => {
    const announcement = await AnnouncementModel.create({
      ...req.body,
      publishedAt: new Date(),
      createdBy: req.user!.id
    });

    if (announcement.isPublished && announcement.audience !== 'admins') {
      const recipientQuery: Record<string, unknown> = { role: 'Student', status: 'active' };
      if (announcement.audience === 'course' && announcement.course) {
        const enr = await EnrollmentModel.find({
          course: announcement.course,
          status: 'active'
        })
          .select('student')
          .lean();
        const studentIds = enr.map((e) => e.student);
        if (studentIds.length > 0) {
          await NotificationModel.insertMany(
            studentIds.map((id) => ({
              recipient: id,
              title: announcement.title,
              message: announcement.content.slice(0, 180),
              type: 'announcement',
              actionUrl: '/learn/notifications?tab=announcements'
            }))
          );
        }
      } else {
        const students = await UserModel.find(recipientQuery).select('_id').lean();
        if (students.length > 0) {
          await NotificationModel.insertMany(
            students.map((s) => ({
              recipient: s._id,
              title: announcement.title,
              message: announcement.content.slice(0, 180),
              type: 'announcement',
              actionUrl: '/learn/notifications?tab=announcements'
            }))
          );
        }
      }
    }

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ANNOUNCEMENT_CREATE',
      resourceType: 'Announcement',
      resourceId: String(announcement._id)
    });

    res.status(201).json({ success: true, announcement });
  }),

  updateAnnouncement: asyncHandler(async (req: Request, res: Response) => {
    const updated = await AnnouncementModel.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true, runValidators: true }
    )
      .populate('course', 'title')
      .lean();
    if (!updated) throw new ApiError(404, 'Announcement not found.');
    res.json({ success: true, announcement: updated });
  }),

  deleteAnnouncement: asyncHandler(async (req: Request, res: Response) => {
    const removed = await AnnouncementModel.findByIdAndDelete(req.params.id).lean();
    if (!removed) throw new ApiError(404, 'Announcement not found.');
    res.json({ success: true, message: 'Announcement deleted.' });
  }),

  // Notifications
  listNotifications: asyncHandler(async (req: Request, res: Response) => {
    const items = await NotificationModel.find({ recipient: req.user!.id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    const unreadCount = items.filter((n) => !n.isRead).length;
    res.json({ success: true, items, unreadCount });
  }),

  markNotificationRead: asyncHandler(async (req: Request, res: Response) => {
    const updated = await NotificationModel.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user!.id },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    );
    if (!updated) throw new ApiError(404, 'Notification not found.');
    res.json({ success: true, notification: updated });
  }),

  markAllNotificationsRead: asyncHandler(async (req: Request, res: Response) => {
    await NotificationModel.updateMany(
      { recipient: req.user!.id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    res.json({ success: true, message: 'All notifications marked as read.' });
  }),

  adminBroadcastNotification: asyncHandler(async (req: Request, res: Response) => {
    const { recipientId, title, message, type, actionUrl } = req.body;
    if (!title || !message) throw new ApiError(400, 'Title and message are required.');

    if (recipientId && String(recipientId).startsWith('course:')) {
      const courseId = String(recipientId).slice('course:'.length);
      const enrolled = await EnrollmentModel.find({
        course: courseId,
        status: { $in: ['active', 'completed'] }
      })
        .select('student')
        .lean();
      const uniqueIds = Array.from(new Set(enrolled.map((e) => String(e.student))));
      if (uniqueIds.length > 0) {
        await NotificationModel.insertMany(
          uniqueIds.map((id) => ({
            recipient: id,
            title,
            message,
            type: type || 'system',
            actionUrl: actionUrl || '/learn'
          }))
        );
      }
      return res.status(201).json({ success: true, count: uniqueIds.length });
    }

    if (recipientId && recipientId !== 'all') {
      const notif = await NotificationModel.create({
        recipient: recipientId,
        title,
        message,
        type: type || 'system',
        actionUrl: actionUrl || '/learn'
      });
      return res.status(201).json({ success: true, count: 1, notification: notif });
    }

    const users = await UserModel.find({ role: 'Student', status: 'active' }).select('_id').lean();
    if (users.length > 0) {
      await NotificationModel.insertMany(
        users.map((u) => ({
          recipient: u._id,
          title,
          message,
          type: type || 'system',
          actionUrl: actionUrl || '/learn'
        }))
      );
    }

    return res.status(201).json({ success: true, count: users.length });
  }),

  // Support Tickets
  listTickets: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    const filter: Record<string, unknown> = isAdmin ? {} : { user: req.user!.id };
    if (req.query.status && String(req.query.status) !== 'all') {
      filter.status = req.query.status;
    }

    const items = await SupportTicketModel.find(filter)
      .populate('course', 'title')
      .populate('user', 'fullName email studentCode')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, items });
  }),

  createTicket: asyncHandler(async (req: Request, res: Response) => {
    const ticket = await SupportTicketModel.create({
      ticketCode: `TKT-${Date.now().toString().slice(-6)}`,
      user: req.user!.id,
      requesterName: req.user!.fullName,
      requesterEmail: req.user!.email,
      subject: req.body.subject,
      category: req.body.category,
      course: req.body.courseId || undefined,
      priority: req.body.priority,
      status: 'open',
      messages: [
        {
          senderRole: req.user!.role,
          senderName: req.user!.fullName,
          body: req.body.message
        }
      ]
    });

    await EmailService.sendSupportTicketNotification({
      ticketCode: ticket.ticketCode,
      requesterName: ticket.requesterName,
      requesterEmail: ticket.requesterEmail,
      category: ticket.category,
      priority: ticket.priority,
      subject: ticket.subject,
      message: req.body.message
    });

    res.status(201).json({ success: true, ticket });
  }),

  replyToTicket: asyncHandler(async (req: Request, res: Response) => {
    const { message, status } = req.body;
    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    const query: Record<string, unknown> = { _id: req.params.id };
    if (!isAdmin) query.user = req.user!.id;

    const ticket = await SupportTicketModel.findOne(query);
    if (!ticket) throw new ApiError(404, 'Support ticket not found.');

    if (message && String(message).trim()) {
      ticket.messages.push({
        senderRole: req.user!.role,
        senderName: req.user!.fullName,
        body: String(message).trim(),
        createdAt: new Date()
      });
    }
    if (status && isAdmin) {
      ticket.status = status;
    } else if (isAdmin && ticket.status === 'open') {
      ticket.status = 'in_progress';
    }
    await ticket.save();

    if (!isAdmin && message && String(message).trim()) {
      await EmailService.sendSupportTicketNotification({
        ticketCode: ticket.ticketCode,
        requesterName: req.user!.fullName,
        requesterEmail: req.user!.email,
        category: ticket.category,
        priority: ticket.priority,
        subject: ticket.subject,
        message: String(message).trim(),
        isReply: true
      });
    }

    if (isAdmin && ticket.user) {
      await NotificationModel.create({
        recipient: ticket.user,
        title: `Support Update: ${ticket.ticketCode}`,
        message: message ? String(message).slice(0, 150) : `Status updated to ${ticket.status}`,
        type: 'support',
        actionUrl: '/learn/support'
      });
    }

    res.json({ success: true, ticket });
  })
};
