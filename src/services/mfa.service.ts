import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import crypto from 'crypto';
import { hashToken } from './token.service.js';

export const MfaService = {
  generateTotpSecret(email: string) {
    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(email, 'RIS NextGen Admin', secret);
    return { secret, otpauthUrl };
  },

  async generateQrDataUrl(otpauthUrl: string): Promise<string> {
    return QRCode.toDataURL(otpauthUrl);
  },

  verifyTotp(token: string, secret: string): boolean {
    try {
      return authenticator.verify({ token: token.trim(), secret });
    } catch {
      return false;
    }
  },

  generateEmailOtp(): { code: string; hash: string; expiresAt: Date } {
    const num = crypto.randomInt(100000, 999999);
    const code = String(num);
    return {
      code,
      hash: hashToken(code),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000)
    };
  }
};
