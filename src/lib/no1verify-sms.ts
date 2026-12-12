import { No1VerifyError } from './no1verify';

const DEFAULT_NO1VERIFY_API_URL = 'https://no1verify.com/api/v1';

function getApiUrl(): string {
  const url = process.env.NO1VERIFY_API_URL?.trim() || DEFAULT_NO1VERIFY_API_URL;
  return url.replace(/\/+$/, '');
}

function getApiKey(): string {
  const key = process.env.NO1VERIFY_API_KEY?.trim() || '';
  if (!key) throw new No1VerifyError('NO1VERIFY_API_KEY is not configured.', 'confirmed');
  return key;
}

async function smsGet(path: string, query: Record<string, string | number> = {}): Promise<any> {
  const url = new URL(getApiUrl() + path);
  for (const [name, value] of Object.entries(query)) {
    url.searchParams.set(name, String(value));
  }
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${getApiKey()}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new No1VerifyError('Unable to reach No1Verify SMS service.', 'ambiguous');
  }
  const text = await response.text();
  let data: any;
  try { data = JSON.parse(text); } catch {
    throw new No1VerifyError(`No1Verify SMS returned invalid response (${response.status}).`, 'ambiguous');
  }
  if (!response.ok || data?.success === false) {
    throw new No1VerifyError(
      String(data?.message || `No1Verify SMS request failed (HTTP ${response.status}).`),
      'confirmed',
      data?.code ? String(data.code) : undefined,
    );
  }
  return data;
}

export type SmsCountry = { id: string; name: string; visible: boolean };
export type SmsService = { id: string; name: string; visible: boolean; price: number };

/** Raw list of countries from the supplier. */
export async function smsCountriesRaw(): Promise<SmsCountry[]> {
  const data = await smsGet('/sms/countries');
  const items = Array.isArray(data?.data?.items) ? data.data.items : [];
  return items
    .filter((c: any) => c && typeof c.id === 'string' && c.visible !== false)
    .map((c: any) => ({ id: String(c.id), name: String(c.name || ''), visible: true }));
}

/** Raw services for a country. Only items with a numeric `price` are rentable. */
export async function smsServicesRaw(countryId: string): Promise<SmsService[]> {
  const data = await smsGet('/sms/services', { country: countryId });
  const items = Array.isArray(data?.data?.items) ? data.data.items : [];
  return items
    .filter((s: any) => s && typeof s.id === 'string' && s.visible !== false && typeof s.price === 'number' && s.price > 0)
    .map((s: any) => ({ id: String(s.id), name: String(s.name || ''), visible: true, price: Number(s.price) }));
}

export async function smsBalance(): Promise<number> {
  const data = await smsGet('/sms/balance');
  return Number(data?.data?.balance_cents ?? 0) / 100;
}

export type RentSmsInput = { service: string; country: string; idempotencyKey: string };

/**
 * Rent an SMS number. Mirrors the /orders pattern in no1verify.ts:
 *  - 5xx / 429 / 409 => ambiguous (do not refund automatically)
 *  - other !ok     => confirmed failure (safe to refund)
 */
export async function rentSmsNumber(input: RentSmsInput): Promise<any> {
  let response: Response;
  try {
    response = await fetch(getApiUrl() + '/sms/rentals', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getApiKey()}`,
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({ service: input.service, country: input.country }),
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new No1VerifyError('Rental result unknown (network).', 'ambiguous');
  }
  const text = await response.text();
  let data: any;
  try { data = JSON.parse(text); } catch {
    throw new No1VerifyError(`Rental result unknown (HTTP ${response.status}).`, 'ambiguous');
  }
  const msg = String(data?.message || data?.error?.message || 'Rental request failed.');
  const code = String(data?.code || data?.error?.code || '');
  if (response.status >= 500 || response.status === 429 || response.status === 409) {
    throw new No1VerifyError(msg, 'ambiguous', code || undefined);
  }
  if (!response.ok || data?.success === false) {
    throw new No1VerifyError(msg, 'confirmed', code || undefined);
  }
  return data;
}

export type SmsActivation = {
  id: number;
  activationId: string;
  phoneNumber: string;
  price: number;
  provider: string;
};

/** Parse the shape returned by POST /sms/rentals (and duplicate case). */
export function parseActivation(payload: any): SmsActivation | null {
  const a = payload?.data?.activation;
  if (!a) return null;
  return {
    id: Number(a.id),
    activationId: String(a.activation_id ?? a.id ?? ''),
    phoneNumber: String(a.phone_number ?? ''),
    price: Number(a.price ?? 0),
    provider: String(a.provider ?? 'No1Verify'),
  };
}

export function isDuplicate(payload: any): boolean {
  return Boolean(payload?.data?.duplicate);
}

/** List all rentals (used to find status/SMS for a given activation). */
export async function listSmsRentals(): Promise<any[]> {
  const data = await smsGet('/sms/rentals');
  const items = Array.isArray(data?.data?.items)
    ? data.data.items
    : Array.isArray(data?.data)
    ? data.data
    : [];
  return items;
}

/** Find a single rental record by its activation_id. */
export async function findSmsRental(activationId: string): Promise<any | null> {
  const items = await listSmsRentals();
  const wanted = String(activationId);
  return (
    items.find(
      (x: any) =>
        String(x?.activation_id ?? '') === wanted ||
        String(x?.id ?? '') === wanted,
    ) ?? null
  );
}

/** Fetch a single rental by its No1Verify numeric ID */
export async function getSingleSmsRental(id: number | string): Promise<any> {
  const data = await smsGet(`/sms/rentals/${id}`);
  return data?.data ?? null;
}

/** Cancel a rental on No1Verify (will trigger refund on their end) */
export async function cancelSmsRental(id: number | string): Promise<any> {
  let response: Response;
  try {
    response = await fetch(getApiUrl() + `/sms/rentals/${id}/cancel`, {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: `Bearer ${getApiKey()}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new No1VerifyError('Unable to reach No1Verify to cancel.', 'ambiguous');
  }
  const text = await response.text();
  let data: any;
  try { data = JSON.parse(text); } catch {
    throw new No1VerifyError(`Cancel result unknown (HTTP ${response.status}).`, 'ambiguous');
  }
  if (!response.ok || data?.success === false) {
    throw new No1VerifyError(String(data?.message || 'Cancel rejected.'), 'confirmed', data?.code);
  }
  return data?.data ?? null;
}
