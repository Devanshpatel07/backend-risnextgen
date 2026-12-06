import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { EmailService } from './services/email.service.js';
import { startBackgroundJobs } from './jobs/liveSessionReminder.job.js';
import { ensureAdminFromEnv } from './scripts/set-admin.js';

async function bootstrap() {
  try {
    await connectDatabase(env.mongodbUri);
    await ensureAdminFromEnv();
    await EmailService.verifyConnection();
    startBackgroundJobs();

    const app = createApp();
    app.listen(env.port, () => {
      console.log(`\n=========================================================`);
      console.log(`RIS NextGen LMS Backend active on http://localhost:${env.port}`);
      console.log(`Swagger API Docs: http://localhost:${env.port}/api/docs`);
      console.log(`=========================================================\n`);
    });
  } catch (err) {
    console.error('[FATAL] Failed to start backend server:', err);
    process.exit(1);
  }
}

bootstrap();
