import { z } from 'zod';

export const enrollmentReservationSchema = z.object({
  courseId: z.string().min(1, 'Course ID is required'),
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().min(7).max(30).optional(),
  batchId: z.string().trim().min(1).default('batch-1'),
  batchLabel: z.string().trim().min(1).optional(),
  batchDate: z.string().trim().min(1).optional(),
  paymentOption: z.enum(['emi', 'full', 'admin_granted']).default('emi')
});

export const progressUpdateSchema = z.object({
  lastPositionSeconds: z.coerce.number().min(0).optional(),
  watchedDeltaSeconds: z.coerce.number().min(0).max(3600).optional(),
  isCompleted: z.boolean().optional(),
  personalNotes: z.string().max(10000).optional()
});

export const submitAssignmentSchema = z.object({
  submissionText: z.string().trim().max(8000).optional(),
  repoOrLinkUrl: z.string().trim().max(500).optional(),
  attachmentName: z.string().trim().max(250).optional(),
  attachmentUrl: z.string().trim().max(500).optional()
});

export const reviewSubmissionSchema = z.object({
  score: z.coerce.number().min(0),
  feedback: z.string().trim().min(2).max(3000),
  status: z.enum(['graded', 'resubmit_requested', 'under_review']).default('graded')
});

export const submitQuizAttemptSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().min(1),
      selectedOptionId: z.string().min(1)
    })
  ),
  durationSeconds: z.coerce.number().min(0).default(0)
});

export const createTicketSchema = z.object({
  subject: z.string().trim().min(3, 'Ticket subject must be at least 3 characters.').max(220),
  category: z
    .enum(['technical', 'billing', 'course', 'live_session', 'admission_callback', 'general'])
    .default('general'),
  courseId: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  message: z.string().trim().min(3, 'Message must be at least 3 characters.').max(4000)
});

export const contactInquirySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(30),
  courseId: z.string().optional(),
  inquiryType: z.string().trim().default('admission'),
  experience: z.string().trim().optional(),
  preferredChannel: z.string().trim().default('WhatsApp'),
  message: z.string().trim().max(3000).optional()
});

export const careerApplicationSchema = z.object({
  opportunity: z.enum(['Tutor', 'Technical Mentor', 'Career Guidance Expert']),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(30),
  expertise: z.string().trim().min(2).max(200),
  experience: z.string().trim().min(1).max(120),
  linkedin: z.string().trim().url('Please enter a valid LinkedIn URL'),
  resumeName: z.string().trim().min(1).max(250),
  introduction: z.string().trim().min(10).max(4000)
});

export const createPaymentOrderSchema = z.object({
  courseId: z.string().min(1, 'Course ID is required.'),
  batchId: z.string().trim().min(1).default('batch-1'),
  paymentOption: z.enum(['emi', 'full']).default('emi'),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD']).optional().default('INR'),
  countryCode: z.string().trim().max(8).optional(),
  countryName: z.string().trim().max(80).optional(),
  fullName: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().optional()
});

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1, 'Gateway order ID is required.'),
  razorpay_payment_id: z.string().min(1, 'Gateway payment ID is required.'),
  razorpay_signature: z.string().min(1, 'Gateway signature is required.')
});
