import crypto from 'crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { SupportedCurrency } from '../utils/currency.js';

export interface CreateGatewayOrderInput {
  amountSubunits: number;
  currency: SupportedCurrency;
  receiptCode: string;
  notes?: Record<string, string>;
}

export interface GatewayOrderResult {
  gatewayOrderId: string;
  amountSubunits: number;
  currency: SupportedCurrency;
  keyId: string;
  mockMode: boolean;
  mockCheckoutSecretSignature?: string;
}

export interface VerifyCheckoutInput {
  orderId: string;
  paymentId: string;
  signature: string;
}

export interface PaymentProvider {
  readonly name: string;
  createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrderResult>;
  verifyCheckoutSignature(input: VerifyCheckoutInput): boolean;
  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string): boolean;
}

const DEV_SANDBOX_KEY = 'rzp_test_sandbox';
const DEV_SANDBOX_SECRET = 'risnext-dev-razorpay-sandbox-secret';

function timingSafeHexMatch(expected: string, received: string): boolean {
  if (!expected || !received || expected.length !== received.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(received, 'utf8'));
  } catch {
    return false;
  }
}

export class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = 'razorpay';

  private hasRealCredentials(): boolean {
    return Boolean(
      env.razorpayKeyId &&
        env.razorpayKeySecret &&
        !env.razorpayKeyId.startsWith('mock_') &&
        !env.razorpayKeyId.includes('placeholder')
    );
  }

  private getCheckoutSecret(): string {
    return this.hasRealCredentials() ? env.razorpayKeySecret : DEV_SANDBOX_SECRET;
  }

  async createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrderResult> {
    const amountSubunits = Math.max(100, Math.round(input.amountSubunits));

    if (!this.hasRealCredentials()) {
      const gatewayOrderId = `order_mock_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      return {
        gatewayOrderId,
        amountSubunits,
        currency: input.currency,
        keyId: DEV_SANDBOX_KEY,
        mockMode: true
      };
    }

    const auth = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: amountSubunits,
        currency: input.currency,
        receipt: input.receiptCode.slice(0, 40),
        notes: input.notes
      })
    });

    if (!res.ok) {
      throw new ApiError(502, 'Razorpay order initialization failed.');
    }

    const order = (await res.json()) as {
      id: string;
      amount: number;
      currency: SupportedCurrency;
    };
    return {
      gatewayOrderId: order.id,
      amountSubunits: order.amount || amountSubunits,
      currency: order.currency || input.currency,
      keyId: env.razorpayKeyId,
      mockMode: false
    };
  }

  signTestCheckout(orderId: string, paymentId: string): string {
    const secret = this.getCheckoutSecret();
    return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  }

  verifyCheckoutSignature(input: VerifyCheckoutInput): boolean {
    const secret = this.getCheckoutSecret();
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${input.orderId}|${input.paymentId}`)
      .digest('hex');
    return timingSafeHexMatch(expected, input.signature);
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string): boolean {
    const secret = env.razorpayWebhookSecret || this.getCheckoutSecret();
    if (!secret || !signatureHeader) return false;
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    return timingSafeHexMatch(expected, signatureHeader);
  }
}

export const defaultPaymentProvider: PaymentProvider = new RazorpayPaymentProvider();
