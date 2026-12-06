export type SupportedCurrency = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED' | 'SGD' | 'AUD' | 'CAD';

export interface CurrencyConfig {
  code: SupportedCurrency;
  symbol: string;
  name: string;
  inrPerUnit: number;
}

export const SUPPORTED_CURRENCIES: Record<SupportedCurrency, CurrencyConfig> = {
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', inrPerUnit: 1 },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', inrPerUnit: 85 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', inrPerUnit: 92 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', inrPerUnit: 108 },
  AED: { code: 'AED', symbol: 'AED ', name: 'UAE Dirham', inrPerUnit: 23.15 },
  SGD: { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', inrPerUnit: 63 },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', inrPerUnit: 55 },
  CAD: { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', inrPerUnit: 61 }
};

export function normalizeCurrency(raw?: string): SupportedCurrency {
  const upper = String(raw || 'INR').trim().toUpperCase();
  if (upper in SUPPORTED_CURRENCIES) {
    return upper as SupportedCurrency;
  }
  return 'INR';
}

export function convertInrToCurrency(
  amountInr: number,
  currency: SupportedCurrency
): {
  currency: SupportedCurrency;
  amount: number;
  amountSubunits: number;
  baseAmountInr: number;
} {
  const safeInr = Math.max(1, Math.round(amountInr));
  if (currency === 'INR') {
    return {
      currency: 'INR',
      amount: safeInr,
      amountSubunits: safeInr * 100,
      baseAmountInr: safeInr
    };
  }

  const rate = SUPPORTED_CURRENCIES[currency].inrPerUnit;
  const converted = Math.max(1, Math.round((safeInr / rate) * 100) / 100);
  const amountSubunits = Math.max(100, Math.round(converted * 100));

  return {
    currency,
    amount: converted,
    amountSubunits,
    baseAmountInr: safeInr
  };
}
