const LICENSE_STORAGE_KEY = 'au_smash_quote_license_key_v1';

export interface LicenseSession {
  valid: boolean;
  code: string;
  message?: string;
  id?: string;
  client?: string;
  tier?: string;
  issuedAt?: string;
  expiresAt?: string;
  remainingSeconds?: number;
  weeklyLimit?: number;
  weeklyUsed?: number;
  weeklyRemaining?: number | null;
  maxResultsPerQuery?: number;
  usedLiveSearches?: number;
  maxLiveSearches?: number;
}

/**
 * Resolves the API origin automatically:
 * - In local `astro dev` (port 4325 / 4322 / 4321), targets `http://127.0.0.1:4323`.
 * - In unified production (`https://autoquote.digitalworldau.com` or `http://127.0.0.1:4323`), uses same-origin `''`.
 */
export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return 'http://127.0.0.1:4323';
  const { hostname, port } = window.location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port !== '4323' && port !== '') {
    return 'http://127.0.0.1:4323';
  }
  return '';
}

export function buildApiUrl(apiPath: string): string {
  const base = getApiBaseUrl();
  return `${base}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
}

export function getStoredLicenseKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(LICENSE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredLicenseKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LICENSE_STORAGE_KEY, key.trim());
  } catch {
    // Ignore quota errors
  }
}

export function clearStoredLicenseKey(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function apiFetch(apiPath: string, init: RequestInit = {}): Promise<Response> {
  const key = getStoredLicenseKey();
  const headers = new Headers(init.headers || {});
  if (key) {
    headers.set('X-AutoQuote-License', key);
  }
  return fetch(buildApiUrl(apiPath), { ...init, headers });
}

export async function verifyLicenseWithServer(key: string): Promise<LicenseSession> {
  const cleaned = key.trim();
  if (!cleaned) {
    return { valid: false, code: 'EMPTY', message: 'Please enter your AutoQuote AU license key.' };
  }
  try {
    const res = await fetch(buildApiUrl('/api/auth/verify'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AutoQuote-License': cleaned,
      },
      body: JSON.stringify({ key: cleaned }),
    });
    const data = (await res.json()) as LicenseSession;
    return data;
  } catch {
    return {
      valid: false,
      code: 'SERVER_UNREACHABLE',
      message: 'Cannot reach the AutoQuote AU licensing server. Please try again in a moment.',
    };
  }
}

export function formatRemainingCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}
