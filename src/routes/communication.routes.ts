import { Router } from 'express';
import { CommunicationController } from '../controllers/communication.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { createTicketSchema } from '../validators/lms.validator.js';
import { createAnnouncementSchema, updateAnnouncementSchema } from '../validators/admin.validator.js';

const router = Router();

// Announcements
router.get('/announcements', requireAuth, CommunicationController.listAnnouncements);
router.post(
  '/announcements',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(createAnnouncementSchema),
  CommunicationController.createAnnouncement
);
router.patch(
  '/announcements/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(updateAnnouncementSchema),
  CommunicationController.updateAnnouncement
);
router.delete(
  '/announcements/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  CommunicationController.deleteAnnouncement
);

// Notifications
router.get('/notifications', requireAuth, CommunicationController.listNotifications);
router.patch('/notifications/:id/read', requireAuth, CommunicationController.markNotificationRead);
router.post('/notifications/read-all', requireAuth, CommunicationController.markAllNotificationsRead);
router.post(
  '/notifications/broadcast',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  CommunicationController.adminBroadcastNotification
);

// Support Tickets
router.get('/tickets', requireAuth, CommunicationController.listTickets);
router.post(
  '/tickets',
  requireAuth,
  validateBody(createTicketSchema),
  CommunicationController.createTicket
);
router.post('/tickets/:id/reply', requireAuth, CommunicationController.replyToTicket);

export default router;
