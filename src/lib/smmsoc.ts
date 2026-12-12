const DEFAULT_SMMSOC_API_URL = 'https://smmsoc.com/api/v2';

type SmmsocResponse =
  | Record<string, unknown>
  | Array<Record<string, unknown>>;

export class SmmsocError extends Error {
  constructor(
    message: string,
    public readonly kind: 'confirmed' | 'ambiguous',
  ) {
    super(message);
    this.name = 'SmmsocError';
  }
}

function getApiUrl(): string {
  return (
    process.env.SMMSOC_API_URL?.trim() ||
    DEFAULT_SMMSOC_API_URL
  );
}

function getApiKey(): string {
  return process.env.SMMSOC_API_KEY?.trim() || '';
}

export async function smmsocRequest(
  params: Record<string, string | number>,
): Promise<SmmsocResponse> {
  const key = getApiKey();

  if (!key) {
    throw new SmmsocError(
      'SMMSOC_API_KEY is not configured.',
      'confirmed',
    );
  }

  const body = new URLSearchParams();

  body.set('key', key);

  for (const [name, value] of Object.entries(params)) {
    body.set(name, String(value));
  }

  let response: Response;

  try {
    response = await fetch(getApiUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body,
      cache: 'no-store',
    });
  } catch {
    throw new SmmsocError(
      'Unable to reach SMMSOC. The provider result is unknown.',
      'ambiguous',
    );
  }

  const text = await response.text();

  let data: unknown;

  try {
    data = JSON.parse(text);
  } catch {
    throw new SmmsocError(
      `SMMSOC returned an invalid JSON response (${response.status}).`,
      'ambiguous',
    );
  }

  if (!response.ok) {
    const message =
      data &&
      typeof data === 'object' &&
      'error' in data
        ? String((data as Record<string, unknown>).error)
        : `SMMSOC request failed with HTTP ${response.status}.`;

    throw new SmmsocError(message, 'confirmed');
  }

  if (!data || typeof data !== 'object') {
    throw new SmmsocError(
      'SMMSOC returned an invalid response.',
      'ambiguous',
    );
  }

  if (
    'error' in data &&
    (data as Record<string, unknown>).error
  ) {
    throw new SmmsocError(
      String((data as Record<string, unknown>).error),
      'confirmed',
    );
  }

  return data as SmmsocResponse;
}

export async function smmsocAddOrder(params: {
  service: string;
  link: string;
  quantity: number;
  runs?: number;
  interval?: number;
}) {
  return smmsocRequest({
    action: 'add',
    service: params.service,
    link: params.link,
    quantity: params.quantity,
    ...(params.runs !== undefined
      ? { runs: params.runs }
      : {}),
    ...(params.interval !== undefined
      ? { interval: params.interval }
      : {}),
  });
}

export async function smmsocOrderStatus(
  order: string,
) {
  return smmsocRequest({
    action: 'status',
    order,
  });
}

export async function smmsocBalance() {
  return smmsocRequest({
    action: 'balance',
  });
}

export async function smmsocServices() {
  return smmsocRequest({
    action: 'services',
  });
}
