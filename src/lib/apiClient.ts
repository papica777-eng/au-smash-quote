const LICENSE_STORAGE_KEY = 'au_smash_quote_license_key_v1';
const SESSION_STORAGE_KEY = 'au_smash_quote_session_v1';
const DEVICE_STORAGE_KEY = 'au_smash_quote_device_id_v1';

interface DesktopNativeBridge {
  hwid?: string;
  deviceLabel?: string;
  savedKey?: string;
  hasCandleVision?: boolean;
  version?: string;
}

export interface NeuralDamageBoxHit {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  damageClass: string;
  damageTypeCode: number;
  damageType: string;
  confidencePct: number;
  panelCode?: string;
}

export interface DesktopCandlePanelHit {
  code: string;
  name: string;
  zone: string;
  partKeyword: string;
  confidencePct: number;
  action: string;
  spatialCrop?: string;
  bbox?: [number, number, number, number];
}

export interface DesktopCandleVisionResult {
  ok: boolean;
  engine: string;
  segmentationEngine?: string;
  overallDamageBps?: number;
  dominantDamageType?: string;
  vehicleClassGuess?: 'sedan' | 'suv' | 'ute' | 'prestige';
  inferredZone?: string;
  detectedPanels: DesktopCandlePanelHit[];
  neuralDamageBoxes?: NeuralDamageBoxHit[];
  vehicleMaskWidth?: number;
  vehicleMaskHeight?: number;
  vehicleMaskB64?: string | null;
  exclusionMaskB64?: string | null;
  vehicleBbox?: [number, number, number, number] | null;
  vehicleClass?: string | null;
  vehicleCoverageBps?: number;
  segmentationError?: string | null;
  error?: string | null;
}

declare global {
  interface Window {
    __AUTOQUOTE_DESKTOP__?: DesktopNativeBridge;
    ipc?: { postMessage: (msg: string) => void };
    __onAutoQuoteVisionResult?: (requestId: string, payload: DesktopCandleVisionResult) => void;
  }
}

export type UserRole = 'USER' | 'RESELLER' | 'SUPERADMIN';

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  companyName: string;
  abn: string;
  phone: string;
  role: UserRole;
  resellerCode: string;
  ownResellerCode: string;
  licenseId: string;
  status: 'active' | 'suspended';
  createdAt: string;
  lastLoginAt: string;
}

export type FeatureKey =
  | 'pdfAuditor'
  | 'bulkAudit'
  | 'insurerRules'
  | 'xeroTaxInvoice'
  | 'restApiConnectors';

export type FeatureEntitlements = Record<FeatureKey, number>;
export type FeatureUsage = Record<FeatureKey, number>;

export interface LicenseCreditEntry {
  id: number;
  source_type: 'stripe_checkout' | 'stacked_key' | 'initial_issue' | string;
  source_ref: string;
  added_hours: number;
  tier_after: string;
  new_expires_at: string;
  created_at: string;
}

export interface LicenseSession {
  valid: boolean;
  code: string;
  message?: string;
  id?: string;
  client?: string;
  tier?: string;
  issuedAt?: string;
  activatedAt?: string;
  expiresAt?: string;
  remainingSeconds?: number;
  remainingDays?: number;
  weeklyLimit?: number;
  weeklyUsed?: number;
  weeklyRemaining?: number | null;
  maxResultsPerQuery?: number;
  usedLiveSearches?: number;
  maxLiveSearches?: number;
  boundDevices?: number;
  maxSeats?: number;
  entitlements?: FeatureEntitlements;
  featureUsage?: FeatureUsage;
  creditHistory?: LicenseCreditEntry[];
  role?: UserRole;
  user?: UserAccount | null;
}

export interface SaasPlan {
  tier: string;
  label: string;
  priceAudCents: number;
  durationHours: number;
  weeklyLimit: number;
  maxResultsPerQuery: number;
  burstPerMinute: number;
  maxSeats: number;
  features: string[];
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  user?: UserAccount;
  sessionToken?: string;
  licenseKey?: string;
  license?: LicenseSession;
}

export interface AuthMeResult {
  valid: boolean;
  error?: string;
  user: UserAccount | null;
  license: LicenseSession | null;
  role: UserRole;
}

export interface AdminUserRow extends UserAccount {
  licenseTier: string;
  licenseExpiresAt: string;
  licenseWeeklyLimit: number;
  licenseRevoked: boolean;
}

export interface AdminLicenseRow {
  id: string;
  client: string;
  tier: string;
  issued_at: string;
  expires_at: string;
  duration_seconds: number;
  activated_at: string;
  max_live_searches: number;
  used_live_searches: number;
  weekly_limit: number;
  weekly_used: number;
  bound_devices?: number;
  max_seats?: number;
  reseller_code: string;
  user_id: string;
  license_key: string;
  revoked: number;
  last_seen_at: string;
}

export interface AdminPaymentRow {
  id: string;
  user_id: string;
  email: string;
  plan_tier: string;
  amount_aud_cents: number;
  currency: string;
  status: string;
  stripe_session_id: string;
  issued_license_id: string;
  issued_license_key: string;
  reseller_code: string;
  created_at: string;
  paid_at: string;
}

export interface PartnerFeedbackRow {
  id: number;
  ownerKey: string;
  licenseId: string;
  tier: string;
  clientName: string;
  email: string;
  resellerCode: string;
  rating: number;
  verdict: 'ready' | 'needs_tweaks' | 'not_ready';
  missingFeatures: string;
  message: string;
  createdAt: string;
}

export interface AdminOverviewData {
  role: 'SUPERADMIN' | 'RESELLER';
  ownResellerCode: string;
  masterDb: {
    makesCount: number;
    modelsCount: number;
    partsCount: number;
    lastUpdated?: string;
  };
  plans: Record<string, SaasPlan>;
  users: AdminUserRow[];
  licenses: AdminLicenseRow[];
  payments: AdminPaymentRow[];
  feedback?: PartnerFeedbackRow[];
  revenueAudCents: number;
  resellerCommissionAudCents: number;
  commissionRate: number;
}

export interface IssuedLicenseResponse {
  key: string;
  id: string;
  client: string;
  tier: string;
  hours: number;
  activateOnFirstLogin: boolean;
  durationSeconds: number;
  issuedAt: string;
  expiresAt: string;
  weeklyLimit: number;
  maxLiveSearches: number;
  resellerCode: string;
}

/**
 * Resolves the API origin automatically:
 * - In local `astro dev` (port 4325 / 4322 / 4321), targets `http://127.0.0.1:4323`.
 * - In unified production (`https://autoquoteservice.com.au` or any unified Node server port), uses same-origin `''`.
 */
export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return 'http://127.0.0.1:4323';
  const { hostname, port } = window.location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && (port === '4325' || port === '4322' || port === '4321')) {
    return 'http://127.0.0.1:4323';
  }
  return '';
}

export function buildApiUrl(apiPath: string): string {
  const base = getApiBaseUrl();
  return `${base}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
}

export function getDeviceId(): string {
  if (typeof window === 'undefined') return '';
  const nativeHwid = window.__AUTOQUOTE_DESKTOP__?.hwid;
  if (nativeHwid && nativeHwid.trim()) return nativeHwid.trim();
  try {
    let id = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (!id) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      id = `WEB-${rand}`;
      window.localStorage.setItem(DEVICE_STORAGE_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

export function getDeviceLabel(): string {
  if (typeof window === 'undefined') return '';
  if (window.__AUTOQUOTE_DESKTOP__?.deviceLabel) return window.__AUTOQUOTE_DESKTOP__.deviceLabel;
  return typeof navigator !== 'undefined' ? (navigator.platform || 'Web Browser').slice(0, 60) : '';
}

export function notifyDesktopKeyVault(action: 'save' | 'clear', key = ''): void {
  if (typeof window === 'undefined') return;
  try {
    window.ipc?.postMessage(JSON.stringify({ type: action === 'save' ? 'SAVE_KEY' : 'CLEAR_KEY', key }));
  } catch {
    // Non-desktop browser
  }
}

export function getStoredLicenseKey(): string {
  if (typeof window === 'undefined') return '';
  const nativeSaved = window.__AUTOQUOTE_DESKTOP__?.savedKey;
  if (nativeSaved && nativeSaved.startsWith('AQAU-')) return nativeSaved.trim();
  try {
    return window.localStorage.getItem(LICENSE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredLicenseKey(key: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = key.trim();
  try {
    window.localStorage.setItem(LICENSE_STORAGE_KEY, trimmed);
  } catch {
    // Ignore quota errors
  }
  if (trimmed.startsWith('AQAU-')) {
    notifyDesktopKeyVault('save', trimmed);
  }
}

export function clearStoredLicenseKey(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // Ignore
  }
  if (window.__AUTOQUOTE_DESKTOP__) {
    window.__AUTOQUOTE_DESKTOP__.savedKey = '';
  }
  notifyDesktopKeyVault('clear');
}

export function getStoredSessionToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredSessionToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, token.trim());
  } catch {
    // Ignore
  }
}

export function clearStoredSessionToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function clearAllAuthStorage(): void {
  clearStoredLicenseKey();
  clearStoredSessionToken();
}

export function apiFetch(apiPath: string, init: RequestInit = {}): Promise<Response> {
  const key = getStoredLicenseKey();
  const session = getStoredSessionToken();
  const deviceId = getDeviceId();
  const headers = new Headers(init.headers || {});
  if (key) {
    headers.set('X-AutoQuote-License', key);
  }
  if (session) {
    headers.set('X-AutoQuote-Session', session);
  }
  if (deviceId) {
    headers.set('X-AutoQuote-Device', deviceId);
  }
  return fetch(buildApiUrl(apiPath), { ...init, headers });
}

export async function verifyLicenseWithServer(key: string): Promise<LicenseSession> {
  const cleaned = key.trim();
  if (!cleaned) {
    return { valid: false, code: 'EMPTY', message: 'Please enter your AutoQuote AU license key.' };
  }
  try {
    const deviceId = getDeviceId();
    const deviceLabel = getDeviceLabel();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-AutoQuote-License': cleaned,
    };
    const sess = getStoredSessionToken();
    if (sess) headers['X-AutoQuote-Session'] = sess;
    if (deviceId) headers['X-AutoQuote-Device'] = deviceId;

    const res = await fetch(buildApiUrl('/api/auth/verify'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ key: cleaned, deviceId, deviceLabel }),
    });
    return (await res.json()) as LicenseSession;
  } catch {
    return {
      valid: false,
      code: 'SERVER_UNREACHABLE',
      message: 'Cannot reach the AutoQuote AU licensing server. Please try again in a moment.',
    };
  }
}

export async function fetchAuthMe(): Promise<AuthMeResult> {
  try {
    const res = await apiFetch('/api/auth/me');
    const data = (await res.json()) as AuthMeResult;
    if (!res.ok) {
      return { valid: false, error: data.error || 'Not authenticated', user: null, license: null, role: 'USER' };
    }
    return data;
  } catch {
    return { valid: false, error: 'Server unreachable', user: null, license: null, role: 'USER' };
  }
}

export async function registerAccountWithServer(payload: {
  email: string;
  password: string;
  fullName: string;
  companyName?: string;
  abn?: string;
  phone?: string;
  resellerCode?: string;
}): Promise<AuthActionResult> {
  try {
    const res = await fetch(buildApiUrl('/api/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return (await res.json()) as AuthActionResult;
  } catch {
    return { ok: false, error: 'Cannot reach AutoQuote AU server. Please try again.' };
  }
}

export async function loginAccountWithServer(email: string, password: string): Promise<AuthActionResult> {
  try {
    const res = await fetch(buildApiUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    return (await res.json()) as AuthActionResult;
  } catch {
    return { ok: false, error: 'Cannot reach AutoQuote AU server. Please try again.' };
  }
}

export async function fetchSaasPlans(): Promise<{
  stripeEnabled: boolean;
  plans: SaasPlan[];
  allTiers: Record<string, SaasPlan>;
}> {
  const res = await fetch(buildApiUrl('/api/plans'));
  if (!res.ok) throw new Error('Failed to load subscription plans');
  return (await res.json()) as {
    stripeEnabled: boolean;
    plans: SaasPlan[];
    allTiers: Record<string, SaasPlan>;
  };
}

export async function createStripeCheckout(payload: {
  tier: string;
  email?: string;
  clientName?: string;
  resellerCode?: string;
  existingLicenseId?: string;
}): Promise<{ checkoutUrl: string; sessionId: string; paymentId: string; amountAudCents: number; tier: string }> {
  const res = await apiFetch('/api/billing/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    checkoutUrl?: string;
    sessionId?: string;
    paymentId?: string;
    amountAudCents?: number;
    tier?: string;
    error?: string;
  };
  if (!res.ok || !data.checkoutUrl) {
    throw new Error(data.error || 'Could not start Stripe checkout.');
  }
  return {
    checkoutUrl: data.checkoutUrl,
    sessionId: data.sessionId || '',
    paymentId: data.paymentId || '',
    amountAudCents: data.amountAudCents || 0,
    tier: data.tier || payload.tier,
  };
}

export async function verifyStripeCheckoutSession(sessionId: string): Promise<{
  paid: boolean;
  alreadyFulfilled?: boolean;
  stacked?: boolean;
  addedDays?: number;
  remainingDays?: number;
  tier?: string;
  licenseId?: string;
  licenseKey?: string;
  expiresAt?: string;
  weeklyLimit?: number;
  error?: string;
}> {
  const res = await apiFetch('/api/billing/verify-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  });
  return (await res.json()) as {
    paid: boolean;
    alreadyFulfilled?: boolean;
    stacked?: boolean;
    addedDays?: number;
    remainingDays?: number;
    tier?: string;
    licenseId?: string;
    licenseKey?: string;
    expiresAt?: string;
    weeklyLimit?: number;
    error?: string;
  };
}

export async function stackTopUpKeyWithServer(topUpKey: string): Promise<{
  ok: boolean;
  error?: string;
  redeemedKeyId?: string;
  redeemedTier?: string;
  tier?: string;
  addedHours?: number;
  addedDays?: number;
  remainingDays?: number;
  remainingSeconds?: number;
  expiresAt?: string;
  creditHistory?: LicenseCreditEntry[];
}> {
  const res = await apiFetch('/api/license/stack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topUpKey }),
  });
  return (await res.json()) as {
    ok: boolean;
    error?: string;
    redeemedKeyId?: string;
    redeemedTier?: string;
    tier?: string;
    addedHours?: number;
    addedDays?: number;
    remainingDays?: number;
    remainingSeconds?: number;
    expiresAt?: string;
    creditHistory?: LicenseCreditEntry[];
  };
}

export async function fetchAdminOverview(): Promise<AdminOverviewData> {
  const res = await apiFetch('/api/admin/overview');
  const data = (await res.json()) as AdminOverviewData & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Access denied.');
  }
  return data;
}

export async function issueAdminLicense(payload: {
  client: string;
  tier: string;
  hours?: number;
  weeklyLimit?: number;
  activateOnFirstLogin?: boolean;
  resellerCode?: string;
}): Promise<IssuedLicenseResponse> {
  const res = await apiFetch('/api/admin/licenses/issue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as IssuedLicenseResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to issue license key.');
  }
  return data;
}

export async function updateAdminLicense(payload: {
  id: string;
  tier?: string;
  weeklyLimit?: number;
  revoked?: boolean;
  extendHours?: number;
  resellerCode?: string;
}): Promise<{ ok: boolean; license?: AdminLicenseRow; error?: string }> {
  const res = await apiFetch('/api/admin/licenses/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok: boolean; license?: AdminLicenseRow; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update license.');
  }
  return data;
}

export async function resetAdminLicenseDevices(id: string): Promise<{ ok: boolean; cleared: number }> {
  const res = await apiFetch('/api/admin/licenses/reset-devices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  const data = (await res.json()) as { ok: boolean; cleared?: number; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to reset bound devices.');
  }
  return { ok: true, cleared: data.cleared || 0 };
}

export async function updateAdminUser(payload: {
  userId: string;
  role?: UserRole;
  status?: 'active' | 'suspended';
  ownResellerCode?: string;
}): Promise<{ ok: boolean; user?: UserAccount; error?: string }> {
  const res = await apiFetch('/api/admin/users/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok: boolean; user?: UserAccount; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update user.');
  }
  return data;
}

export interface ParsedPdfQuoteResponse {
  ok: boolean;
  totalPages: number;
  documentType?: 'DEALER_PARTS_QUOTE' | 'WORKSHOP_ESTIMATE';
  header: {
    shopName: string;
    shopAbn: string;
    estimateNo: string;
    quoteDate: string;
    owner: string;
    ownerAddress: string;
    vehicle: string;
    regNo: string;
    vin: string;
    colour: string;
    insurance: string;
    claimNo: string;
    supplierType?: string;
    capricornMember?: boolean;
  };
  rr: Array<{ description: string; amountCents: number }>;
  repair: Array<{ description: string; amountCents: number }>;
  paint: Array<{ description: string; amountCents: number }>;
  parts: Array<{
    lineNo?: number;
    location?: string;
    description: string;
    partNo: string;
    qty: number;
    backorderQty?: number;
    suppliedQty?: number;
    unitListCents?: number;
    unitPriceCents: number;
    tradeMarginCents?: number;
    lineTotalCents: number;
    supplyType: 'OEM' | 'Aftermarket' | 'Recycled';
    availabilityNote?: string;
  }>;
  other: Array<{ description: string; amountCents: number }>;
  summary: {
    rrCount: number;
    repairCount: number;
    paintCount: number;
    partsCount: number;
    otherCount: number;
    partsQuotedTotalCents: number;
    partsListTotalCents?: number;
    tradeSavingsCents?: number;
    backorderCount?: number;
    quotedExGstCents: number;
    quotedGstCents: number;
    quotedGrandTotalCents: number;
  };
  error?: string;
  code?: string;
  requiredTier?: string;
  message?: string;
  entitlement?: {
    allowed: boolean;
    unlimited?: boolean;
    wasFreeTaste?: boolean;
    used?: number;
    limit?: number;
    remaining?: number | null;
    featureUsage?: FeatureUsage;
  };
}

export interface FeatureConsumeResult {
  allowed: boolean;
  unlimited?: boolean;
  wasFreeTaste?: boolean;
  code?: string;
  requiredTier?: string;
  message?: string;
  used?: number;
  limit?: number;
  remaining?: number | null;
  featureUsage?: FeatureUsage;
}

export function getFeatureAccess(
  session: LicenseSession | null | undefined,
  featureKey: FeatureKey
): { unlimited: boolean; locked: boolean; limit: number; used: number; remaining: number } {
  if (!session || !session.valid) {
    return { unlimited: false, locked: true, limit: 0, used: 0, remaining: 0 };
  }
  if (session.tier === 'ADMIN') {
    return { unlimited: true, locked: false, limit: -1, used: 0, remaining: 999 };
  }
  const limit = session.entitlements?.[featureKey] ?? 0;
  const used = session.featureUsage?.[featureKey] ?? 0;
  if (limit === -1) {
    return { unlimited: true, locked: false, limit: -1, used, remaining: 999 };
  }
  const remaining = Math.max(0, limit - used);
  return { unlimited: false, locked: remaining <= 0, limit, used, remaining };
}

export async function consumeFeatureWithServer(featureKey: FeatureKey): Promise<FeatureConsumeResult> {
  const res = await apiFetch('/api/features/consume', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ featureKey }),
  });
  return (await res.json()) as FeatureConsumeResult;
}

export async function autoGenerateClaimPartsWithServer(payload: {
  make: string;
  model: string;
  keywords: string[];
}): Promise<{
  ok: boolean;
  matchedCount: number;
  parts: Array<{
    description: string;
    partNo: string;
    supplyType: 'OEM' | 'Aftermarket' | 'Recycled';
    supplier: string;
    priceAudExGst: number;
    itemWebUrl?: string;
  }>;
}> {
  const res = await apiFetch('/api/quotes/auto-generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('Could not query Australian OEM catalog for auto-generation.');
  }
  return (await res.json()) as {
    ok: boolean;
    matchedCount: number;
    parts: Array<{
      description: string;
      partNo: string;
      supplyType: 'OEM' | 'Aftermarket' | 'Recycled';
      supplier: string;
      priceAudExGst: number;
      itemWebUrl?: string;
    }>;
  };
}

export async function parsePdfQuoteWithServer(file: File): Promise<ParsedPdfQuoteResponse> {
  const bytes = await file.arrayBuffer();
  const res = await apiFetch('/api/quotes/parse-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/pdf' },
    body: bytes,
  });
  const data = (await res.json()) as ParsedPdfQuoteResponse;
  if (!res.ok || !data.ok) {
    const err = new Error(data.message || data.error || 'Could not parse PDF quote.') as Error & {
      code?: string;
      requiredTier?: string;
    };
    err.code = data.code;
    err.requiredTier = data.requiredTier;
    throw err;
  }
  return data;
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

// ─── DESKTOP RUST CANDLE CLIP ViT-B/32 IPC BRIDGE ─────────────────────────────

const pendingDesktopVision = new Map<string, (res: DesktopCandleVisionResult) => void>();

export function hasDesktopCandleVision(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__AUTOQUOTE_DESKTOP__?.hasCandleVision && window.ipc?.postMessage);
}

export function analyzeImageWithDesktopCandle(
  dataUrl: string,
  zone: string,
  timeoutMs = 20_000
): Promise<DesktopCandleVisionResult | null> {
  if (!hasDesktopCandleVision()) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const requestId = `vis-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    window.__onAutoQuoteVisionResult = (reqId: string, payload: DesktopCandleVisionResult) => {
      const cb = pendingDesktopVision.get(reqId);
      if (cb) {
        pendingDesktopVision.delete(reqId);
        cb(payload);
      }
    };
    const timer = setTimeout(() => {
      if (pendingDesktopVision.has(requestId)) {
        pendingDesktopVision.delete(requestId);
        resolve(null);
      }
    }, timeoutMs);

    pendingDesktopVision.set(requestId, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });

    try {
      window.ipc!.postMessage(
        JSON.stringify({
          type: 'ANALYZE_DAMAGE_IMAGE',
          requestId,
          dataUrl,
          zone,
        })
      );
    } catch {
      clearTimeout(timer);
      pendingDesktopVision.delete(requestId);
      resolve(null);
    }
  });
}

// ─── SERVER HYBRID VISION + AU OEM PARTS MATCHING API ─────────────────────────

export async function analyzeImageWithServerNeural(
  imageDataUrl: string,
  zone: string
): Promise<DesktopCandleVisionResult | null> {
  try {
    const res = await apiFetch('/api/vision/neural', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl, zone }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as DesktopCandleVisionResult;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export interface AssessorPanelPrior {
  panelCode: string;
  replaceVotes: number;
  repairVotes: number;
  selectVotes: number;
  deselectVotes: number;
  preferredAction: string;
  emaRrMultBps: number;
  samplesCount: number;
  updatedAt: string;
}

export interface AssessorLearningProfile {
  ok?: boolean;
  privatePartsCount: number;
  panelPriors: Record<string, AssessorPanelPrior>;
  totalSamples: number;
}

export interface MillenniumAdmittedPanel {
  code: string;
  name: string;
  confidencePct: number;
  action: string;
  actionCode: number;
  cuspDelta: number;
  cuspRegime: string;
  damageType: string;
  coherence: number;
  entropy: number;
  evidenceCount: number;
  rescuedByVlm: boolean;
  corroboratedByBoth: boolean;
  notes?: string;
}

export interface MillenniumVisionVerdict {
  engine: string;
  vlmActive: boolean;
  intactOverride: boolean;
  overallDamageBps: number;
  weightedConsensusScore: number;
  admittedCount: number;
  quarantinedCount: number;
  admittedPanels: MillenniumAdmittedPanel[];
  quarantinedPanels: Array<{ code: string; reason: string; entropy?: number; coherence?: number }>;
  cicProofDigest: string;
}

export interface ServerSurfaceOracleResponse {
  surfaceScoreBps: number;
  gaussianDentBps: number;
  frangiScratchBps: number;
  isophoteBendBps: number;
  hotspotBox1000?: [number, number, number, number] | null;
  symmetryApplicable?: boolean;
  symmetrySsim?: number | null;
  symmetryAsymmetryBps?: number;
  symmetryBox1000?: [number, number, number, number] | null;
  cropZoomVlm?: {
    verifiedDamage: boolean;
    confidencePct: number;
    panelCode: string | null;
    damageType: string;
    action: string;
    notes: string;
  } | null;
}

export interface ServerVisionAssessResponse {
  ok: boolean;
  engine: string;
  vlmUsed: boolean;
  assessorPriors?: Record<string, AssessorPanelPrior>;
  privatePartsCount?: number;
  surfaceOracle?: ServerSurfaceOracleResponse | null;
  millenniumVerdict?: MillenniumVisionVerdict | null;
  vlmSummary?: string;
  vlmInferredZone?: string;
  vlmDetectedPanels?: Array<{
    code: string;
    name: string;
    confidencePct: number;
    damageType: string;
    action: string;
    notes?: string;
  }>;
  vlmOverallDamageBps?: number;
  vlmVehicleClassGuess?: 'sedan' | 'suv' | 'ute' | 'prestige';
  panelParts: Record<
    string,
    {
      description: string;
      partNo: string;
      supplyType: 'OEM' | 'Aftermarket' | 'Recycled';
      supplier: string;
      priceAudExGst: number;
      itemWebUrl?: string;
      matchFlag?: 'EXACT_MODEL' | 'ESTIMATED_SIMILAR_MAKE_PART';
      isEstimatedSimilarMake?: boolean;
      make?: string;
      model?: string;
    }
  >;
  matchedCount: number;
  error?: string;
}

export async function assessDamageWithServer(payload: {
  make: string;
  model: string;
  year?: string;
  zone: string;
  panelCodes: string[];
  partKeywords: Record<string, string>;
  imageDataUrl?: string;
  vehicleBbox?: [number, number, number, number] | null;
  surfaceMetrics?: {
    surfaceScoreBps: number;
    gaussianDentBps: number;
    frangiScratchBps: number;
    isophoteBendBps: number;
    hotspotBox1000?: [number, number, number, number] | null;
  };
  clientPanels?: Array<{
    code: string;
    name: string;
    confidencePct: number;
    hasOnnx: boolean;
    onnxPct: number;
    hasBayes: boolean;
    bayesPct: number;
    action: string;
  }>;
}): Promise<ServerVisionAssessResponse> {
  const res = await apiFetch('/api/vision/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('Could not complete server damage & AU OEM parts analysis.');
  }
  return (await res.json()) as ServerVisionAssessResponse;
}

export interface BeforeAfterDiffResponse {
  ok: boolean;
  engine?: string;
  ssim?: number;
  psnrDb?: number;
  diffBps?: number;
  verdict?: 'UNCHANGED' | 'MINOR_COSMETIC_CHANGE' | 'DAMAGE_DETECTED';
  changedRegionCount?: number;
  changedRegions?: Array<{ x0: number; y0: number; x1: number; y1: number; tileCount: number; changeBps: number }>;
  diffMapDataUrl?: string;
  error?: string;
}

export async function compareBeforeAfterPhotosWithServer(
  baselineImageDataUrl: string,
  currentImageDataUrl: string
): Promise<BeforeAfterDiffResponse> {
  const res = await apiFetch('/api/vision/diff', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baselineImageDataUrl, currentImageDataUrl }),
  });
  return (await res.json()) as BeforeAfterDiffResponse;
}

// ── Multi-Device Cloud Sync (Saved Quotes & Workshop ABN Profile) ───────────

export interface WorkspaceSyncPayload {
  ok: boolean;
  profile: Record<string, unknown> | null;
  estimates: Array<Record<string, unknown>>;
  syncedAt?: string;
}

export async function fetchWorkspaceSync(): Promise<WorkspaceSyncPayload | null> {
  try {
    const res = await apiFetch('/api/workspace/sync', { method: 'GET' });
    if (!res.ok) return null;
    return (await res.json()) as WorkspaceSyncPayload;
  } catch {
    return null;
  }
}

export async function pushWorkspaceSync(payload: {
  profile?: unknown;
  estimates?: unknown[];
  deletedIds?: string[];
}): Promise<{ ok: boolean; savedQuotes?: number; syncedAt?: string } | null> {
  try {
    const res = await apiFetch('/api/workspace/sync', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as { ok: boolean; savedQuotes?: number; syncedAt?: string };
  } catch {
    return null;
  }
}

// ── Mobile QR Yard Capture API ──────────────────────────────────────────────

export interface YardCaptureSessionResponse {
  ok: boolean;
  token: string;
  expiresAt: string;
  maxPhotos: number;
  capturePath: string;
}

export async function createYardCaptureSessionWithServer(
  vehicleLabel: string
): Promise<YardCaptureSessionResponse> {
  const res = await apiFetch('/api/yard-capture/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vehicleLabel }),
  });
  if (!res.ok) throw new Error('Could not start mobile QR yard capture session.');
  return (await res.json()) as YardCaptureSessionResponse;
}

export interface YardCapturePolledPhoto {
  id: number;
  zone: string;
  fileName: string;
  dataUrl: string;
  capturedAt: string;
}

export async function pollYardCaptureWithServer(token: string): Promise<{
  ok: boolean;
  expired?: boolean;
  photos: YardCapturePolledPhoto[];
}> {
  const res = await apiFetch(`/api/yard-capture/poll?token=${encodeURIComponent(token)}`, {
    method: 'GET',
  });
  if (!res.ok) return { ok: false, photos: [] };
  return (await res.json()) as { ok: boolean; expired?: boolean; photos: YardCapturePolledPhoto[] };
}

// ── Per-Workshop Isolated Self-Learning AI Memory (APP-Compliant) ───────────

export async function fetchLearningProfileWithServer(): Promise<AssessorLearningProfile | null> {
  try {
    const res = await apiFetch('/api/learning/profile', { method: 'GET' });
    if (!res.ok) return null;
    return (await res.json()) as AssessorLearningProfile;
  } catch {
    return null;
  }
}

export async function submitAssessorFeedbackWithServer(payload: {
  panels?: Array<{
    code: string;
    selected: boolean;
    action: string;
    actionCode: number;
    rrRatioBps?: number;
  }>;
  parts?: Array<{
    partNo: string;
    description: string;
    make?: string;
    model?: string;
    supplyType?: string;
    supplier?: string;
    unitPriceCents?: number;
    priceAudExGst?: number;
  }>;
  sourceKind?: string;
}): Promise<{
  ok: boolean;
  updatedPriors?: number;
  partsLearned?: number;
  profile?: AssessorLearningProfile;
} | null> {
  try {
    const res = await apiFetch('/api/learning/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      ok: boolean;
      updatedPriors?: number;
      partsLearned?: number;
      profile?: AssessorLearningProfile;
    };
  } catch {
    return null;
  }
}

export async function resetLearningProfileWithServer(): Promise<AssessorLearningProfile | null> {
  try {
    const res = await apiFetch('/api/learning/reset', { method: 'DELETE' });
    if (!res.ok) return null;
    return (await res.json()) as AssessorLearningProfile;
  } catch {
    return null;
  }
}

// ── Partner Pilot Feedback API ──────────────────────────────────────────────

export async function submitPartnerFeedbackWithServer(payload: {
  rating: number;
  verdict: 'ready' | 'needs_tweaks' | 'not_ready';
  missingFeatures?: string;
  message?: string;
}): Promise<{ ok: boolean; feedback?: PartnerFeedbackRow; error?: string }> {
  try {
    const res = await apiFetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { ok?: boolean; feedback?: PartnerFeedbackRow; error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Could not submit feedback.' };
    }
    return { ok: true, feedback: data.feedback };
  } catch {
    return { ok: false, error: 'Network error while sending feedback.' };
  }
}

// ── Grounded AI Navigation Assistant ("AQ Guide") ───────────────────────────

export interface AssistantAction {
  label: string;
  type: 'tab' | 'auth' | 'url' | 'feedback';
  target: string;
}

export interface AssistantAskResponse {
  ok: boolean;
  reply: string;
  actions: AssistantAction[];
  source: string;
  intent: string;
  grounded: boolean;
  guardrailTriggered?: boolean;
  error?: string;
}

export interface AssistantWorkflowState {
  activeTab: string;
  estimateNo?: string;
  hasVehicle?: boolean;
  hasVin?: boolean;
  hasRego?: boolean;
  partsCount?: number;
  labourCount?: number;
  photosCount?: number;
  savedCount?: number;
  hasWorkshopAbn?: boolean;
  hasWorkshopName?: boolean;
  printDocMode?: string;
  grandTotalFormatted?: string;
}

export async function askAssistantWithServer(payload: {
  question: string;
  context: 'landing' | 'app';
  activeTab?: string;
  lang?: 'en' | 'bg';
  workflowState?: AssistantWorkflowState;
}): Promise<AssistantAskResponse> {
  try {
    const res = await apiFetch('/api/assistant/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as AssistantAskResponse;
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        reply: data.error || 'AQ Guide is temporarily unavailable. Please try again in a moment.',
        actions: [],
        source: 'client-error',
        intent: 'ERROR',
        grounded: true,
      };
    }
    return data;
  } catch {
    return {
      ok: false,
      reply: 'Cannot reach AQ Guide right now. Check your connection or contact Melbourne Desk on +61 423 269 586.',
      actions: [],
      source: 'client-error',
      intent: 'ERROR',
      grounded: true,
    };
  }
}
