import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LOCAL_MEDIA_DIR = path.resolve(__dirname, '../../media-assets');
export const LOCAL_VIDEO_DIR = path.join(LOCAL_MEDIA_DIR, 'videos');
export const LOCAL_RESOURCE_DIR = path.join(LOCAL_MEDIA_DIR, 'resources');

export function ensureMediaDirectories() {
  fs.mkdirSync(LOCAL_VIDEO_DIR, { recursive: true });
  fs.mkdirSync(LOCAL_RESOURCE_DIR, { recursive: true });
}

export const StorageService = {
  resolveLocalMediaPath(storageKey: string): string | null {
    ensureMediaDirectories();
    const normalized = path.normalize(storageKey).replace(/^(\.\.[/\\])+/, '');
    const fullPath = path.join(LOCAL_MEDIA_DIR, normalized);
    if (!fullPath.startsWith(LOCAL_MEDIA_DIR)) {
      return null;
    }
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      return fullPath;
    }
    return null;
  },

  deleteLocalMedia(storageKey?: string) {
    if (!storageKey) return;
    const target = this.resolveLocalMediaPath(storageKey);
    if (target) {
      fs.unlinkSync(target);
    }
  },

  /**
   * Generates a minimal valid single-page PDF study guide for seeded resource placeholders
   * when no physical file exists on disk.
   */
  buildFallbackStudyGuidePdf(lessonTitle: string, courseTitle: string, notes: string): Buffer {
    const cleanText = (v: string) =>
      v.replace(/[^\x20-\x7E]/g, ' ').replace(/([()\\])/g, '\\$1');
    const lines = [
      'RIS NextGen LMS - Study Guide & Resource Handout',
      `Course: ${courseTitle}`,
      `Lesson: ${lessonTitle}`,
      '--------------------------------------------------',
      ...notes.split(/\r?\n/).slice(0, 12)
    ].map((l) => cleanText(l.slice(0, 88)));

    let textOps = 'BT\n/F1 14 Tf\n50 760 Td\n';
    lines.forEach((line, idx) => {
      if (idx === 0) {
        textOps += `(${line}) Tj\n/F1 11 Tf\n0 -24 Td\n`;
      } else {
        textOps += `(${line}) Tj\n0 -18 Td\n`;
      }
    });
    textOps += 'ET';

    const objs = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
      `4 0 obj\n<< /Length ${Buffer.byteLength(textOps, 'utf8')} >>\nstream\n${textOps}\nendstream\nendobj\n`,
      '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
    ];

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (const o of objs) {
      offsets.push(Buffer.byteLength(pdf, 'utf8'));
      pdf += o;
    }
    const xrefPos = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    return Buffer.from(pdf, 'utf8');
  },

  /**
   * Generates a time-limited signed URL for S3/Cloudinary when configured,
   * otherwise returns our authenticated backend stream proxy URL.
   */
  signProviderStream(privateSourceUrl: string): string {
    if (
      env.storageProvider === 's3' &&
      env.s3AccessKey &&
      env.s3SecretKey &&
      env.s3Bucket &&
      privateSourceUrl.startsWith('s3://')
    ) {
      const exp = Math.floor(Date.now() / 1000) + 300;
      const sig = crypto
        .createHmac('sha256', env.s3SecretKey)
        .update(`${privateSourceUrl}:${exp}`)
        .digest('hex');
      const key = privateSourceUrl.replace(`s3://${env.s3Bucket}/`, '');
      const base = env.s3Endpoint || `https://${env.s3Bucket}.s3.${env.s3Region}.amazonaws.com`;
      return `${base}/${key}?expires=${exp}&signature=${sig}`;
    }
    return privateSourceUrl;
  }
};
