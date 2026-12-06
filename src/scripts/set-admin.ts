import { pathToFileURL } from 'url';
import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { CategoryModel, SettingModel, UserModel } from '../models/index.js';

export interface SetAdminOptions {
  email?: string;
  password?: string;
  fullName?: string;
  phone?: string;
  mongodbUri?: string;
  quiet?: boolean;
}

export async function setAdminCredentials(options: SetAdminOptions = {}) {
  const email = (options.email ?? process.env.ADMIN_EMAIL ?? env.adminEmail ?? '')
    .trim()
    .toLowerCase();
  const password = (
    options.password ??
    process.env.ADMIN_INITIAL_PASSWORD ??
    process.env.ADMIN_PASSWORD ??
    ''
  ).trim();
  const mongoUri = (options.mongodbUri ?? process.env.MONGODB_URI ?? env.mongodbUri ?? '').trim();

  if (!email || !email.includes('@')) {
    throw new Error(
      'Valid Admin email is required. Usage: npm run set-admin -- admin@yourdomain.com YourPassword@2026'
    );
  }

  if (!password || password.length < 8) {
    throw new Error(
      'Admin password must be at least 8 characters. Usage: npm run set-admin -- admin@yourdomain.com YourPassword@2026'
    );
  }

  if (/<[a-zA-Z0-9_-]+>/.test(mongoUri)) {
    throw new Error(
      'Replace placeholder values like <cluster> or <password> in MONGODB_URI with your real MongoDB Atlas details.'
    );
  }

  await connectDatabase(mongoUri);

  // Ensure settings & categories exist cleanly
  await SettingModel.findOneAndUpdate(
    { key: 'platform_settings' },
    { $setOnInsert: { key: 'platform_settings' } },
    { upsert: true, new: true }
  );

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

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await UserModel.findOneAndUpdate(
    { email },
    {
      $set: {
        passwordHash,
        role: 'SuperAdmin',
        status: 'active',
        emailVerified: true
      },
      $setOnInsert: {
        fullName: options.fullName?.trim() || process.env.ADMIN_FULL_NAME?.trim() || 'RIS Platform Administrator',
        phone: options.phone?.trim() || process.env.ADMIN_PHONE?.trim() || '+91 98765 43210'
      }
    },
    { upsert: true, new: true }
  );

  if (!options.quiet) {
    console.log(`[SET-ADMIN] Admin account ready in MongoDB (${admin.email}, role: ${admin.role}).`);
  }
  return admin;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cliEmail, cliPassword, cliFullName, cliPhone] = process.argv.slice(2);
  setAdminCredentials({
    email: cliEmail,
    password: cliPassword,
    fullName: cliFullName,
    phone: cliPhone
  })
    .then(() => disconnectDatabase())
    .then(() => process.exit(0))
    .catch(async (err) => {
      console.error('[SET-ADMIN ERROR]', (err as Error).message);
      await disconnectDatabase().catch(() => {});
      process.exit(1);
    });
}
