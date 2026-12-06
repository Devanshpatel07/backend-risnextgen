import { z } from 'zod';

const batchOptionSchema = z.object({
  batchId: z.string().trim().min(1),
  label: z.string().trim().min(1),
  startDate: z.string().trim().min(1),
  endDate: z.string().trim().optional(),
  timing: z.string().trim().default('6:00 PM IST (Online Live)'),
  mode: z.string().trim().default('Online'),
  seatsLimit: z.coerce.number().int().min(1).default(40),
  isOpen: z.boolean().default(true)
});

export const createCourseSchema = z.object({
  title: z.string().trim().min(3, 'Course title must be at least 3 characters.').max(180),
  slug: z.string().trim().min(3).max(180).optional(),
  subtitle: z.string().trim().max(240).optional(),
  description: z
    .string()
    .trim()
    .min(3, 'Course description must be at least 3 characters.')
    .max(2500),
  category: z.string().min(1, 'Please select a course category.'),
  mentorName: z.string().trim().min(2, 'Mentor name must be at least 2 characters.'),
  mentorRole: z.string().trim().optional(),
  mentorPedigree: z.string().trim().optional(),
  mentorAvatar: z.string().trim().optional(),
  thumbnailUrl: z.string().trim().min(1, 'Please upload a course image or provide a thumbnail URL.'),
  duration: z.string().trim().min(1, 'Course duration is required.'),
  difficultyLevel: z
    .enum(['Beginner', 'Intermediate', 'Advanced', 'All Levels'])
    .default('Intermediate'),
  mode: z.string().trim().default('100% Online Live (6:00 PM IST)'),
  liveTiming: z.string().trim().default('Live Sessions at 6:00 PM IST'),
  scheduleType: z.string().trim().default('Weekday Evening & Weekend Labs'),
  price: z.coerce.number().min(0, 'Course price must be 0 or greater.'),
  oldPrice: z.coerce.number().min(0).optional(),
  badge: z.string().trim().optional(),
  skills: z.array(z.string().trim()).default([]),
  highlights: z.array(z.string().trim()).default([]),
  outcomes: z.array(z.string().trim()).default([]),
  isFeatured: z.boolean().default(false),
  isPublished: z.boolean().default(true),
  registrationOpen: z.boolean().default(true),
  sequenceOrder: z.coerce.number().int().default(100),
  batches: z.array(batchOptionSchema).optional()
});

export const updateCourseSchema = createCourseSchema.partial();

export const createInlineCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters.').max(80),
  description: z.string().trim().max(400).optional()
});
