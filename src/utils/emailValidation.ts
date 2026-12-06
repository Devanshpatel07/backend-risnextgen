import dns from 'dns/promises';
import { ApiError } from './ApiError.js';
import { env } from '../config/env.js';

const DOMAIN_TYPO_SUGGESTIONS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'googlemail.co': 'googlemail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'protonmal.com': 'protonmail.com'
};

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  '10minutemail.net',
  'guerrillamail.com',
  'guerrillamail.org',
  'sharklasers.com',
  'yopmail.com',
  'yopmail.fr',
  'trashmail.com',
  'throwawaymail.com',
  'fakeinbox.com',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc',
  'mintemail.com',
  'mailnesia.com',
  'spamgourmet.com',
  'mytemp.email',
  'mohmal.com',
  'emailondeck.com',
  'burnermail.io'
]);

const KNOWN_VALID_GOOGLE_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

const KNOWN_MAJOR_PROVIDERS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.co.in',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'risnextgen.com'
]);

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

export interface EmailVerificationResult {
  normalizedEmail: string;
  domain: string;
  isGoogleMail: boolean;
  mxVerified: boolean;
}

async function resolveMxWithTimeout(domain: string, timeoutMs = 5000) {
  return await Promise.race([
    dns.resolveMx(domain),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error('DNS_TIMEOUT'), { code: 'ETIMEOUT' })), timeoutMs)
    )
  ]);
}

export async function assertDeliverableEmail(
  rawEmail: string,
  options: { skipLiveDnsInTest?: boolean } = {}
): Promise<EmailVerificationResult> {
  const normalizedEmail = String(rawEmail || '').trim().toLowerCase();

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new ApiError(400, 'Please enter a valid email address.');
  }

  const parts = normalizedEmail.split('@');
  const local = parts[0] || '';
  const domain = parts[1] || '';

  if (local.length < 1 || local.length > 64 || domain.length < 4 || !domain.includes('.')) {
    throw new ApiError(400, 'Please enter a valid email address with a complete domain.');
  }

  const tld = domain.split('.').pop() || '';
  if (tld.length < 2 || domain.endsWith('.invalid') || domain.endsWith('.localhost')) {
    throw new ApiError(400, `Email domain "${domain}" is not a valid public mail domain.`);
  }

  const suggested = DOMAIN_TYPO_SUGGESTIONS[domain];
  if (suggested) {
    throw new ApiError(
      400,
      `Possible email typo detected: did you mean "${local}@${suggested}"?`
    );
  }

  if (DISPOSABLE_DOMAINS.has(domain)) {
    throw new ApiError(
      400,
      'Temporary or disposable email addresses are not permitted. Please use a valid Gmail, Google Workspace, or personal/work email ID.'
    );
  }

  if (KNOWN_VALID_GOOGLE_DOMAINS.has(domain)) {
    return {
      normalizedEmail,
      domain,
      isGoogleMail: true,
      mxVerified: true
    };
  }

  if (KNOWN_MAJOR_PROVIDERS.has(domain)) {
    return {
      normalizedEmail,
      domain,
      isGoogleMail: false,
      mxVerified: true
    };
  }

  // Isolated integration test runner exemption for synthetic @example.com test fixtures
  const isTestEnv =
    env.nodeEnv === 'test' ||
    process.env.NODE_ENV === 'test' ||
    process.argv.some((arg: string) => arg.includes('.test.')) ||
    options.skipLiveDnsInTest;
  if (isTestEnv && (domain === 'example.com' || domain === 'example.org')) {
    return {
      normalizedEmail,
      domain,
      isGoogleMail: false,
      mxVerified: false
    };
  }

  try {
    const records = await resolveMxWithTimeout(domain);
    if (!records || records.length === 0) {
      throw new ApiError(
        400,
        `Email domain "${domain}" cannot receive emails (no active mail server MX record). Please enter a valid Gmail or active email address.`
      );
    }
    const isGoogleMail = records.some((r: { exchange?: string }) => {
      const ex = (r.exchange || '').toLowerCase();
      return ex.includes('google.com') || ex.includes('googlemail.com');
    });
    return {
      normalizedEmail,
      domain,
      isGoogleMail,
      mxVerified: true
    };
  } catch (err: any) {
    if (err instanceof ApiError) throw err;
    const code = err?.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'ENODOMAIN') {
      throw new ApiError(
        400,
        `Email domain "${domain}" does not exist or has no mail server configured. Please use a valid Gmail or active email ID.`
      );
    }
    if (isTestEnv) {
      return {
        normalizedEmail,
        domain,
        isGoogleMail: false,
        mxVerified: false
      };
    }
    throw new ApiError(
      400,
      `Could not verify active mail server (MX record) for "${domain}". Please use a valid Gmail or active email ID.`
    );
  }
}

export function normalizeInternationalPhone(rawPhone?: string): string | undefined {
  if (!rawPhone || !rawPhone.trim()) return undefined;
  const trimmed = rawPhone.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 16) {
    throw new ApiError(
      400,
      'Please select your country code and enter a valid international phone number (7 to 16 digits).'
    );
  }
  return trimmed.startsWith('+') ? trimmed : `+${trimmed}`;
}
