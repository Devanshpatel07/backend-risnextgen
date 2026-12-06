import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { CategoryModel, SettingModel, UserModel } from '../models/index.js';

async function bootstrapProduction() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@risnextgen.com').trim().toLowerCase();
  const initialPassword = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();

  if (!initialPassword || initialPassword.length < 10) {
    throw new Error(
      'Set ADMIN_INITIAL_PASSWORD (min 10 chars) in .env before running npm run bootstrap:prod.'
    );
  }

  await connectDatabase(env.mongodbUri);

  // Ensure platform settings doc exists (no fake student/payment records)
  await SettingModel.findOneAndUpdate(
    { key: 'platform_settings' },
    { $setOnInsert: { key: 'platform_settings' } },
    { upsert: true, new: true }
  );

  // Core catalog categories
  const defaultCategories = [
    { name: 'Technology', slug: 'technology', icon: 'Cpu', displayOrder: 1 },
    { name: 'Data Science', slug: 'data-science', icon: 'BarChart3', displayOrder: 2 },
    { name: 'Business', slug: 'business', icon: 'Briefcase', displayOrder: 3 },
    { name: 'Finance', slug: 'finance', icon: 'LineChart', displayOrder: 4 },
    { name: 'Design', slug: 'design', icon: 'Palette', displayOrder: 5 }
  ];

  for (const cat of defaultCategories) {
    await CategoryModel.findOneAndUpdate(
      { slug: cat.slug },
      { $setOnInsert: cat },
      { upsert: true, new: true }
    );
  }

  const existingAdmin = await UserModel.findOne({ email: adminEmail }).lean();
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(initialPassword, 12);
    await UserModel.create({
      fullName: process.env.ADMIN_FULL_NAME?.trim() || 'RIS Platform Administrator',
      email: adminEmail,
      phone: process.env.ADMIN_PHONE?.trim() || '+91 98765 43210',
      passwordHash,
      role: 'SuperAdmin',
      status: 'active',
      emailVerified: true,
      mfaEnabled: false
    });
    console.log(`[BOOTSTRAP] Created SuperAdmin account: ${adminEmail}`);
  } else {
    console.log(`[BOOTSTRAP] Admin account already exists: ${adminEmail}`);
  }

  await disconnectDatabase();
  console.log('[BOOTSTRAP] Clean production MongoDB initialization complete (zero mock data).');
}

bootstrapProduction()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[BOOTSTRAP ERROR]', (err as Error).message);
    process.exit(1);
  });
