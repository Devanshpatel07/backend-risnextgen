import nodemailer from 'nodemailer';
import SMTPTransport from 'nodemailer/lib/smtp-transport/index.js';
import { env } from '../config/env.js';
import { escapeHtml } from '../utils/escapeHtml.js';

let cachedTransporter: nodemailer.Transporter | null = null;

function isPlaceholderCredential(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return (
    !lower ||
    lower.includes('your-16-char-app-password') ||
    lower.includes('placeholder') ||
    lower === 'changeme'
  );
}

function buildTransport(host: string, port: number, secure: boolean): nodemailer.Transporter {
  const transportOpts: SMTPTransport.Options & { family?: number } = {
    host,
    port,
    secure,
    family: 4,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass
    },
    tls: {
      rejectUnauthorized: false
    }
  };
  return nodemailer.createTransport(transportOpts);
}

function getTransporter(): { transporter: nodemailer.Transporter | null; reason?: string } {
  if (env.nodeEnv === 'test' || process.env.NODE_TEST_CONTEXT) {
    return { transporter: null, reason: 'SMTP skipped in test mode' };
  }
  if (isPlaceholderCredential(env.smtpUser) || isPlaceholderCredential(env.smtpPass)) {
    return {
      transporter: null,
      reason: 'SMTP_USER or SMTP_PASS is not configured on Render Environment'
    };
  }
  if (!cachedTransporter) {
    const isDirectSsl = env.smtpSecure || env.smtpPort === 465;
    cachedTransporter = buildTransport(env.smtpHost, env.smtpPort, isDirectSsl);
  }
  return { transporter: cachedTransporter };
}

async function sendViaResend(
  mail: nodemailer.SendMailOptions
): Promise<{ sent: boolean; reason?: string }> {
  if (!env.resendApiKey) {
    return { sent: false, reason: 'RESEND_API_KEY not configured' };
  }
  try {
    const recipients = Array.isArray(mail.to)
      ? mail.to.map((v) => String(v))
      : mail.to
        ? [String(mail.to)]
        : [];
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: env.resendFrom,
        to: recipients,
        subject: String(mail.subject || 'RIS NextGen Notification'),
        html: String(mail.html || ''),
        ...(mail.replyTo ? { reply_to: String(mail.replyTo) } : {})
      })
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      return { sent: false, reason: errBody?.message || `Resend HTTP ${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: (err as Error).message || 'Resend delivery error' };
  }
}

async function sendMailDetailed(
  mail: nodemailer.SendMailOptions
): Promise<{ sent: boolean; reason?: string }> {
  if (env.nodeEnv === 'test' || process.env.NODE_TEST_CONTEXT) {
    return { sent: false, reason: 'SMTP skipped in test mode' };
  }

  const { transporter, reason } = getTransporter();
  if (!transporter) {
    if (env.resendApiKey) {
      return sendViaResend(mail);
    }
    return { sent: false, reason };
  }
  try {
    await transporter.sendMail(mail);
    return { sent: true };
  } catch (err) {
    const msg = (err as Error).message || 'SMTP delivery error';
    console.warn('[MAIL WARN]', msg);

    // Cloud containers (e.g. Render) occasionally block port 587 STARTTLS; fallback to port 465 SSL IPv4
    const isAuthError = /535|Invalid login|Username and Password not accepted/i.test(msg);
    if (!isAuthError && env.smtpHost.includes('gmail.com') && env.smtpPort !== 465) {
      try {
        const sslTransporter = buildTransport(env.smtpHost, 465, true);
        await sslTransporter.sendMail(mail);
        cachedTransporter = sslTransporter;
        return { sent: true };
      } catch (fallbackErr) {
        const fallbackMsg = (fallbackErr as Error).message || msg;
        console.warn('[MAIL FALLBACK 465 WARN]', fallbackMsg);
        if (env.resendApiKey) {
          return sendViaResend(mail);
        }
        return { sent: false, reason: fallbackMsg };
      }
    }

    if (env.resendApiKey) {
      return sendViaResend(mail);
    }
    return { sent: false, reason: msg };
  }
}

async function sendSafeMail(mail: nodemailer.SendMailOptions): Promise<boolean> {
  const res = await sendMailDetailed(mail);
  return res.sent;
}

export const EmailService = {
  async verifyConnection(): Promise<void> {
    const { transporter } = getTransporter();
    if (!transporter) return;
    try {
      await transporter.verify();
      console.log(`[SMTP] Ready as ${env.smtpUser}`);
    } catch (err) {
      console.warn(`[SMTP] Verification failed: ${(err as Error).message}`);
    }
  },

  async sendVerificationEmail(to: string, fullName: string, verifyUrl: string, otpCode?: string) {
    return sendSafeMail({
      from: `"RIS NextGen Admissions" <${env.smtpUser}>`,
      to,
      subject: otpCode
        ? `Your RIS NextGen Verification OTP: ${otpCode}`
        : 'Verify your RIS NextGen LMS account',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; padding: 24px; border: 1px solid #d8e8f8; border-radius: 16px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">Verify Your Email Address</h2>
          <p style="color: #0A1A33;">Hello <strong>${escapeHtml(fullName)}</strong>,</p>
          ${
            otpCode
              ? `<p style="color: #5B6B82; line-height: 1.6;">Enter this <strong>6-digit verification OTP</strong> on the RIS NextGen verification form (valid for 15 minutes):</p>
                 <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #0B3A8C; background: #EAF5FF; padding: 16px; border-radius: 12px; text-align: center; margin: 16px 0;">
                   ${escapeHtml(otpCode)}
                 </div>`
              : ''
          }
          <p style="color: #5B6B82; line-height: 1.6;">Or click the button below to verify your email directly:</p>
          <p style="margin: 24px 0;">
            <a href="${escapeHtml(verifyUrl)}" style="background: #0B3A8C; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold;">
              Verify Email Account
            </a>
          </p>
          <p style="color: #5B6B82; font-size: 12px;">Our Location: Remote / Online &bull; Work Model: 100% Remote &bull; Training Mode: Online</p>
        </div>
      `
    });
  },

  async sendPasswordResetEmail(to: string, fullName: string, resetUrl: string) {
    return sendSafeMail({
      from: `"RIS NextGen Security" <${env.smtpUser}>`,
      to,
      subject: 'Reset your RIS NextGen password',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; padding: 24px; border: 1px solid #d8e8f8; border-radius: 16px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">Password Reset Request</h2>
          <p style="color: #0A1A33;">Hi <strong>${escapeHtml(fullName)}</strong>,</p>
          <p style="color: #5B6B82; line-height: 1.6;">We received a request to reset your LMS account password. This link expires in 30 minutes.</p>
          <p style="margin: 24px 0;">
            <a href="${escapeHtml(resetUrl)}" style="background: #1565C0; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold;">
              Reset Password
            </a>
          </p>
          <p style="color: #5B6B82; font-size: 12px;">If you did not request this, you can safely ignore this message.</p>
        </div>
      `
    });
  },

  async sendAdminMfaCodeWithStatus(to: string, fullName: string, code: string) {
    return sendMailDetailed({
      from: `"RIS NextGen Admin Security" <${env.smtpUser}>`,
      to,
      subject: `Admin Login Verification Code: ${code}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 520px; padding: 24px; border: 1px solid #d8e8f8; border-radius: 16px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">Admin Multi-Factor Verification</h2>
          <p>Hi ${escapeHtml(fullName)}, enter the verification code below to finish signing in to the RIS NextGen Admin Console:</p>
          <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #0B3A8C; background: #EAF5FF; padding: 16px; border-radius: 12px; text-align: center;">
            ${escapeHtml(code)}
          </div>
          <p style="color: #5B6B82; font-size: 12px; margin-top: 16px;">Code expires in 10 minutes.</p>
        </div>
      `
    });
  },

  async sendAdminMfaCode(to: string, fullName: string, code: string) {
    const res = await this.sendAdminMfaCodeWithStatus(to, fullName, code);
    return res.sent;
  },

  async sendReservationEmails(payload: {
    reservationId: string;
    fullName: string;
    email: string;
    phone: string;
    courseTitle: string;
    batchLabel: string;
    batchDate: string;
    paymentOption: string;
    fee: number;
  }) {
    const adminMail: nodemailer.SendMailOptions = {
      from: `"RIS NextGen Portal" <${env.smtpUser}>`,
      to: env.adminEmail,
      replyTo: payload.email,
      subject: `[New Seat Reservation] ${payload.fullName} — ${payload.courseTitle}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; padding: 20px; border: 1px solid #d8e8f8; border-radius: 12px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">New Cohort Seat Reservation</h2>
          <p><strong>Reservation ID:</strong> ${escapeHtml(payload.reservationId)}</p>
          <p><strong>Student:</strong> ${escapeHtml(payload.fullName)} (${escapeHtml(payload.email)}, ${escapeHtml(payload.phone)})</p>
          <p><strong>Program:</strong> ${escapeHtml(payload.courseTitle)}</p>
          <p><strong>Selected Batch:</strong> ${escapeHtml(payload.batchLabel)}: ${escapeHtml(payload.batchDate)}</p>
          <p><strong>Payment Mode:</strong> ${payload.paymentOption === 'emi' ? 'Zero-Cost EMI' : 'One-Time Payment'}</p>
          <p><strong>Fee:</strong> ₹${Number(payload.fee || 0).toLocaleString('en-IN')}</p>
        </div>
      `
    };

    const studentMail: nodemailer.SendMailOptions = {
      from: `"RIS NextGen Admissions" <${env.smtpUser}>`,
      to: payload.email,
      subject: `Seat Reserved: Welcome to ${payload.courseTitle}!`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; padding: 24px; border: 1px solid #d8e8f8; border-radius: 16px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">Seat Reserved Successfully!</h2>
          <p>Dear <strong>${escapeHtml(payload.fullName)}</strong>,</p>
          <p>Your reservation ID is <strong>${escapeHtml(payload.reservationId)}</strong> for <strong>${escapeHtml(payload.courseTitle)}</strong> (${escapeHtml(payload.batchLabel)}: ${escapeHtml(payload.batchDate)}).</p>
          <p>Live Classes: <strong>6:00 PM IST (100% Online)</strong></p>
          <p style="font-size: 12px; color: #5B6B82;">RIS NextGen &bull; Remote / Online &bull; Work Model: 100% Remote</p>
        </div>
      `
    };

    return Promise.all([sendSafeMail(adminMail), sendSafeMail(studentMail)]);
  },

  async sendPaymentReceiptEmail(payload: {
    receiptCode: string;
    paymentId?: string;
    fullName: string;
    email: string;
    phone: string;
    courseTitle: string;
    batchLabel: string;
    batchDate: string;
    paymentMode: string;
    amount: number;
    currency?: string;
  }) {
    const currencyCode = (payload.currency || 'INR').toUpperCase();
    const formattedAmount = `${Number(payload.amount || 0).toLocaleString('en-US')} ${currencyCode}`;
    const studentMail: nodemailer.SendMailOptions = {
      from: `"RIS NextGen Admissions" <${env.smtpUser}>`,
      to: payload.email,
      subject: `Payment Receipt & Enrollment Confirmed: ${payload.courseTitle}`,
      html: `
        <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; padding: 24px; border: 1px solid #d8e8f8; border-radius: 12px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">Payment & Enrollment Receipt</h2>
          <p>Dear <strong>${escapeHtml(payload.fullName)}</strong>,</p>
          <p>Thank you for your payment. Your enrollment in <strong>${escapeHtml(payload.courseTitle)}</strong> is now active in the Student LMS.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px;">
            <tr><td style="padding: 6px 0; color: #5B6B82;">Receipt Number</td><td style="font-weight: bold;">${escapeHtml(payload.receiptCode)}</td></tr>
            ${payload.paymentId ? `<tr><td style="padding: 6px 0; color: #5B6B82;">Gateway Payment ID</td><td style="font-family: monospace;">${escapeHtml(payload.paymentId)}</td></tr>` : ''}
            <tr><td style="padding: 6px 0; color: #5B6B82;">Batch</td><td>${escapeHtml(payload.batchLabel)}: ${escapeHtml(payload.batchDate)}</td></tr>
            <tr><td style="padding: 6px 0; color: #5B6B82;">Amount Paid</td><td style="font-weight: bold; color: #0B3A8C;">${escapeHtml(formattedAmount)}</td></tr>
          </table>
          <p style="font-size: 12px; color: #5B6B82;">Sign in at /learn to access modules, HD recordings, live classes (6:00 PM IST), and assignments.</p>
        </div>
      `
    };

    const adminMail: nodemailer.SendMailOptions = {
      from: `"RIS NextGen Billing" <${env.smtpUser}>`,
      to: env.adminEmail,
      subject: `[Payment Paid] ${formattedAmount} — ${payload.fullName} (${payload.courseTitle})`,
      html: `
        <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; padding: 20px; border: 1px solid #d8e8f8; border-radius: 12px;">
          <h3 style="color: #0B3A8C; margin-top: 0;">Course Payment Verified</h3>
          <p><strong>Receipt:</strong> ${escapeHtml(payload.receiptCode)} (${escapeHtml(payload.paymentId || 'N/A')})</p>
          <p><strong>Student:</strong> ${escapeHtml(payload.fullName)} (${escapeHtml(payload.email)}, ${escapeHtml(payload.phone)})</p>
          <p><strong>Course:</strong> ${escapeHtml(payload.courseTitle)}</p>
          <p><strong>Batch:</strong> ${escapeHtml(payload.batchLabel)} (${escapeHtml(payload.batchDate)})</p>
          <p><strong>Amount:</strong> ${escapeHtml(formattedAmount)} (${escapeHtml(payload.paymentMode)})</p>
        </div>
      `
    };

    return Promise.all([sendSafeMail(studentMail), sendSafeMail(adminMail)]);
  },

  async sendContactNotification(payload: {
    fullName: string;
    email: string;
    phone: string;
    inquiryType: string;
    message?: string;
  }) {
    return sendSafeMail({
      from: `"RIS NextGen Contact Desk" <${env.smtpUser}>`,
      to: env.adminEmail,
      replyTo: payload.email,
      subject: `[Contact Inquiry] ${payload.fullName} — ${payload.inquiryType}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; padding: 20px; border: 1px solid #d8e8f8; border-radius: 12px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">New Online Admissions Inquiry</h2>
          <p><strong>Name:</strong> ${escapeHtml(payload.fullName)}</p>
          <p><strong>Email:</strong> ${escapeHtml(payload.email)}</p>
          <p><strong>Phone:</strong> ${escapeHtml(payload.phone)}</p>
          <p><strong>Category:</strong> ${escapeHtml(payload.inquiryType)}</p>
          <p><strong>Message:</strong><br/>${escapeHtml(payload.message || 'Callback requested')}</p>
        </div>
      `
    });
  },

  async sendSupportTicketNotification(payload: {
    ticketCode: string;
    requesterName: string;
    requesterEmail: string;
    category: string;
    priority: string;
    subject: string;
    message: string;
    isReply?: boolean;
  }) {
    return sendSafeMail({
      from: `"RIS NextGen Student Support" <${env.smtpUser}>`,
      to: env.adminEmail,
      replyTo: payload.requesterEmail,
      subject: `[${payload.isReply ? 'Student Query Reply' : 'Student Query'} ${payload.ticketCode}] ${payload.subject}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; padding: 20px; border: 1px solid #d8e8f8; border-radius: 12px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">${payload.isReply ? 'Student Query Follow-Up' : 'New Student Support Query'}</h2>
          <p><strong>Ticket Code:</strong> ${escapeHtml(payload.ticketCode)}</p>
          <p><strong>Student:</strong> ${escapeHtml(payload.requesterName)} (${escapeHtml(payload.requesterEmail)})</p>
          <p><strong>Category / Priority:</strong> ${escapeHtml(payload.category)} &bull; ${escapeHtml(payload.priority)}</p>
          <p><strong>Subject:</strong> ${escapeHtml(payload.subject)}</p>
          <p><strong>Message:</strong><br/>${escapeHtml(payload.message)}</p>
        </div>
      `
    });
  },

  async sendCareerApplicationNotification(payload: {
    applicationCode: string;
    fullName: string;
    email: string;
    phone: string;
    opportunity: string;
    expertise: string;
    experience: string;
    resumeName: string;
    introduction?: string;
  }) {
    return sendSafeMail({
      from: `"RIS NextGen Careers" <${env.smtpUser}>`,
      to: env.adminEmail,
      replyTo: payload.email,
      subject: `[Career Application ${payload.applicationCode}] ${payload.fullName} — ${payload.opportunity}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; padding: 20px; border: 1px solid #d8e8f8; border-radius: 12px;">
          <h2 style="color: #0B3A8C; margin-top: 0;">New Career / Mentor Application</h2>
          <p><strong>Application ID:</strong> ${escapeHtml(payload.applicationCode)}</p>
          <p><strong>Role:</strong> ${escapeHtml(payload.opportunity)}</p>
          <p><strong>Candidate:</strong> ${escapeHtml(payload.fullName)} (${escapeHtml(payload.email)}, ${escapeHtml(payload.phone)})</p>
          <p><strong>Expertise / Experience:</strong> ${escapeHtml(payload.expertise)} &bull; ${escapeHtml(payload.experience)}</p>
          <p><strong>Resume File:</strong> ${escapeHtml(payload.resumeName)}</p>
          ${payload.introduction ? `<p><strong>Introduction:</strong><br/>${escapeHtml(payload.introduction)}</p>` : ''}
        </div>
      `
    });
  }
};
