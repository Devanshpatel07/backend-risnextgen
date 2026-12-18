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

/**
 * Automatically ensures an Admin / SuperAdmin account exists on server boot
 * when ADMIN_EMAIL + ADMIN_INITIAL_PASSWORD are configured (ideal for Render Free tier).
 */
export async function ensureAdminFromEnv(
  options: SetAdminOptions & { forceSync?: boolean } = {}
): Promise<{ action: 'skipped' | 'created' | 'updated'; email?: string }> {
  const log = (...args: unknown[]) => {
    if (!options.quiet) console.log(...args);
  };

  const disableMfa = process.env.ADMIN_DISABLE_MFA === 'true';
  const password = (options.password ?? process.env.ADMIN_INITIAL_PASSWORD ?? '').trim();
  const email = (options.email ?? process.env.ADMIN_EMAIL ?? env.adminEmail ?? '')
    .trim()
    .toLowerCase();

  if (disableMfa) {
    const uri = (options.mongodbUri ?? process.env.MONGODB_URI ?? env.mongodbUri ?? '').trim();
    await connectDatabase(uri);
    const filter = email && email.includes('@')
      ? { email, role: { $in: ['Admin', 'SuperAdmin'] } }
      : { role: { $in: ['Admin', 'SuperAdmin'] } };
    const res = await UserModel.updateMany(filter, {
      $set: { mfaEnabled: false },
      $unset: { mfaSecret: '', mfaEmailOtpHash: '', mfaEmailOtpExpires: '' }
    });
    log(
      `[BOOTSTRAP] Disabled Admin MFA on ${res.modifiedCount} admin account(s) via ADMIN_DISABLE_MFA=true.`
    );
  }

  if (!password) {
    return { action: 'skipped' };
  }
  if (password.length < 8) {
    log('[BOOTSTRAP] Ignoring ADMIN_INITIAL_PASSWORD because it must be at least 8 characters.');
    return { action: 'skipped' };
  }

  if (!email || !email.includes('@')) {
    log('[BOOTSTRAP] Ignoring ADMIN_INITIAL_PASSWORD because ADMIN_EMAIL is invalid.');
    return { action: 'skipped' };
  }

  const mongoUri = (options.mongodbUri ?? process.env.MONGODB_URI ?? env.mongodbUri ?? '').trim();
  await connectDatabase(mongoUri);

  const forceSync = options.forceSync ?? process.env.ADMIN_FORCE_SYNC === 'true';
  const existingAnyAdmin = await UserModel.exists({ role: { $in: ['SuperAdmin', 'Admin'] } });
  const existingTarget = await UserModel.exists({ email });

  if (existingAnyAdmin && !forceSync) {
    log(
      '[BOOTSTRAP] Admin account already exists; skipping ADMIN_INITIAL_PASSWORD. Set ADMIN_FORCE_SYNC=true temporarily to reset.'
    );
    return { action: 'skipped' };
  }

  const admin = await setAdminCredentials({
    email,
    password,
    fullName: options.fullName,
    phone: options.phone,
    mongodbUri: mongoUri,
    quiet: options.quiet
  });

  if (forceSync && existingAnyAdmin) {
    log(
      '[BOOTSTRAP] Updated Admin credentials from env (ADMIN_FORCE_SYNC=true). Set ADMIN_FORCE_SYNC=false after logging in.'
    );
  }

  return { action: existingTarget ? 'updated' : 'created', email: admin.email };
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
