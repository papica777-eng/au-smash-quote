import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMasterDb } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');

const SEVEN_DAYS_SEC = 7 * 86400;
const ONE_MIN_SEC = 60;
const TRIAL_BURST_PER_MIN = 10;
const PRO_BURST_PER_MIN = 30;

function ensureSigningSecret() {
  if (process.env.LICENSE_SIGNING_SECRET && process.env.LICENSE_SIGNING_SECRET.length >= 32) {
    return process.env.LICENSE_SIGNING_SECRET;
  }
  if (fs.existsSync(ENV_PATH)) {
    const raw = fs.readFileSync(ENV_PATH, 'utf8');
    const match = raw.match(/^LICENSE_SIGNING_SECRET=(.+)$/m);
    if (match && match[1].trim().length >= 32) {
      process.env.LICENSE_SIGNING_SECRET = match[1].trim();
      return process.env.LICENSE_SIGNING_SECRET;
    }
  }
  const generated = crypto.randomBytes(32).toString('hex');
  process.env.LICENSE_SIGNING_SECRET = generated;
  try {
    const prefix = fs.existsSync(ENV_PATH) ? '\n' : '';
    fs.appendFileSync(ENV_PATH, `${prefix}LICENSE_SIGNING_SECRET=${generated}\n`, 'utf8');
  } catch {
    // Non-fatal in read-only environments
  }
  return generated;
}

function toBase64Url(bufOrStr) {
  return Buffer.from(bufOrStr)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

function signPayloadB64(payloadB64) {
  const secret = ensureSigningSecret();
  return toBase64Url(crypto.createHmac('sha256', secret).update(payloadB64).digest());
}

/**
 * Issues a cryptographically signed, time-limited license key with rolling 7-day search quota
 * and anti-harvesting protections.
 *
 * Format: AQAU-<BASE64URL_JSON_PAYLOAD>.<BASE64URL_HMAC_SHA256>
 */
export function issueLicenseKey({
  id,
  client = 'Melbourne Assessor Preview',
  tier = 'TRIAL',
  hours = 2,
  weeklyLimit = 25,
  maxLiveSearches = 25,
  activateOnFirstLogin = true,
  activationWindowDays = 7,
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const tierUp = String(tier).toUpperCase();
  const durSec = Math.max(60, Math.round(Number(hours) * 3600));
  const useFirstLogin = Boolean(activateOnFirstLogin) && tierUp !== 'ADMIN';
  const expSec = useFirstLogin
    ? nowSec + Math.max(1, Number(activationWindowDays) || 7) * 86400
    : nowSec + durSec;

  const cleanId =
    id ||
    `${tierUp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const safeWeekly = tierUp === 'ADMIN' ? 0 : Math.max(0, Math.trunc(Number(weeklyLimit) || 0));
  const safeLive = tierUp === 'ADMIN' ? 0 : Math.max(0, Math.trunc(Number(maxLiveSearches) || safeWeekly));

  const payload = {
    id: cleanId,
    client: String(client).trim(),
    tier: tierUp,
    iat: nowSec,
    exp: expSec,
    dur: useFirstLogin ? durSec : 0,
    wkl: safeWeekly,
    max: safeLive,
  };

  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sig = signPayloadB64(payloadB64);
  const key = `AQAU-${payloadB64}.${sig}`;

  const db = getMasterDb();
  db.prepare(`
    INSERT INTO licenses (
      id, client, tier, issued_at, expires_at, duration_seconds, activated_at,
      max_live_searches, used_live_searches, weekly_limit, revoked, last_seen_at
    )
    VALUES (?, ?, ?, ?, ?, ?, '', ?, 0, ?, 0, '')
    ON CONFLICT(id) DO UPDATE SET
      client = excluded.client,
      tier = excluded.tier,
      expires_at = excluded.expires_at,
      duration_seconds = excluded.duration_seconds,
      activated_at = '',
      max_live_searches = excluded.max_live_searches,
      used_live_searches = 0,
      weekly_limit = excluded.weekly_limit,
      revoked = 0
  `).run(
    payload.id,
    payload.client,
    payload.tier,
    new Date(nowSec * 1000).toISOString(),
    new Date(expSec * 1000).toISOString(),
    payload.dur,
    payload.max,
    payload.wkl
  );

  return {
    key,
    id: payload.id,
    client: payload.client,
    tier: payload.tier,
    hours: Number(hours),
    activateOnFirstLogin: useFirstLogin,
    durationSeconds: payload.dur,
    issuedAt: new Date(nowSec * 1000).toISOString(),
    expiresAt: new Date(expSec * 1000).toISOString(),
    weeklyLimit: payload.wkl,
    maxLiveSearches: payload.max,
  };
}

export function getMaxResultsCapForTier(tier) {
  const up = String(tier || 'TRIAL').toUpperCase();
  if (up === 'ADMIN') return 60;
  if (up === 'PRO') return 35;
  return 12; // Anti-dump cap for TRIAL previews
}

export function verifyLicenseKey(
  rawKey,
  { consumeSearch = false, consumeLiveSearch = false, endpoint = '' } = {}
) {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed.startsWith('AQAU-')) {
    return { valid: false, code: 'INVALID_FORMAT', message: 'License key must start with AQAU-' };
  }

  const body = trimmed.slice(5);
  const dot = body.indexOf('.');
  if (dot <= 0) {
    return { valid: false, code: 'INVALID_FORMAT', message: 'Malformed license key structure' };
  }

  const payloadB64 = body.slice(0, dot);
  const providedSig = body.slice(dot + 1);
  const expectedSig = signPayloadB64(payloadB64);

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, code: 'INVALID_SIGNATURE', message: 'Invalid or tampered license key' };
  }

  let payload;
  try {
    payload = JSON.parse(fromBase64Url(payloadB64).toString('utf8'));
  } catch {
    return { valid: false, code: 'INVALID_PAYLOAD', message: 'Corrupt license payload' };
  }

  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const nowIso = new Date(nowMs).toISOString();

  if (nowSec >= Number(payload.exp || 0)) {
    return {
      valid: false,
      code: 'LICENSE_EXPIRED',
      message: 'This preview license has expired. Contact DigitalWorld AU to activate your full license.',
      id: payload.id,
      client: payload.client,
      tier: payload.tier,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    };
  }

  const db = getMasterDb();
  const row = db.prepare(`SELECT * FROM licenses WHERE id = ?`).get(payload.id);

  if (row && row.revoked === 1) {
    return {
      valid: false,
      code: 'LICENSE_REVOKED',
      message: 'This license key has been revoked by DigitalWorld AU.',
      id: payload.id,
    };
  }

  const tierUp = String(row?.tier || payload.tier || 'TRIAL').toUpperCase();
  const durSec = Number(row?.duration_seconds || payload.dur || 0);
  let effectiveExpMs = Number(payload.exp) * 1000;
  let activatedAt = row?.activated_at || '';

  if (durSec > 0) {
    if (!activatedAt) {
      activatedAt = nowIso;
      effectiveExpMs = Math.min(effectiveExpMs, nowMs + durSec * 1000);
    } else {
      const actMs = Date.parse(activatedAt);
      effectiveExpMs = Math.min(effectiveExpMs, actMs + durSec * 1000);
    }
  } else if (row?.expires_at) {
    effectiveExpMs = Math.min(effectiveExpMs, Date.parse(row.expires_at));
  }

  const remainingSeconds = Math.max(0, Math.floor((effectiveExpMs - nowMs) / 1000));
  if (remainingSeconds <= 0) {
    return {
      valid: false,
      code: 'LICENSE_EXPIRED',
      message: 'Your 2-hour preview session has ended. Contact DigitalWorld AU to activate your workshop license.',
      id: payload.id,
      client: payload.client,
      tier: tierUp,
      expiresAt: new Date(effectiveExpMs).toISOString(),
      activatedAt,
    };
  }

  // Rolling 7-day weekly quota & anti-scraping 1-minute burst limiter
  const weeklyLimit =
    tierUp === 'ADMIN'
      ? 0
      : Number(row?.weekly_limit ?? payload.wkl ?? (tierUp === 'TRIAL' ? 25 : 200));

  const windowStartSec = nowSec - SEVEN_DAYS_SEC;
  const minuteStartSec = nowSec - ONE_MIN_SEC;

  let weeklyUsed = db
    .prepare(
      `SELECT COUNT(*) AS c FROM license_search_log WHERE license_id = ? AND created_at_sec >= ?`
    )
    .get(payload.id, windowStartSec).c;

  const recentMinuteCount = db
    .prepare(
      `SELECT COUNT(*) AS c FROM license_search_log WHERE license_id = ? AND created_at_sec >= ?`
    )
    .get(payload.id, minuteStartSec).c;

  const shouldCountSearch = Boolean(consumeSearch || consumeLiveSearch);
  if (shouldCountSearch && tierUp !== 'ADMIN') {
    const burstCap = tierUp === 'PRO' ? PRO_BURST_PER_MIN : TRIAL_BURST_PER_MIN;
    if (recentMinuteCount >= burstCap) {
      return {
        valid: false,
        code: 'RATE_LIMITED',
        message: `Slow down: max ${burstCap} part lookups per minute to protect catalog integrity.`,
        id: payload.id,
        client: payload.client,
        tier: tierUp,
        remainingSeconds,
        weeklyLimit,
        weeklyUsed,
        weeklyRemaining: weeklyLimit > 0 ? Math.max(0, weeklyLimit - weeklyUsed) : null,
      };
    }
    if (weeklyLimit > 0 && weeklyUsed >= weeklyLimit) {
      return {
        valid: false,
        code: 'WEEKLY_QUOTA_REACHED',
        message: `Weekly search allowance reached (${weeklyUsed}/${weeklyLimit} lookups in the last 7 days). Contact DigitalWorld AU to upgrade your plan.`,
        id: payload.id,
        client: payload.client,
        tier: tierUp,
        expiresAt: new Date(effectiveExpMs).toISOString(),
        remainingSeconds,
        weeklyLimit,
        weeklyUsed,
        weeklyRemaining: 0,
      };
    }
  }

  let usedSearches = row ? Number(row.used_live_searches) : 0;
  const maxSearches = row ? Number(row.max_live_searches) : Number(payload.max || 0);

  if (consumeLiveSearch && tierUp !== 'ADMIN' && maxSearches > 0 && usedSearches >= maxSearches) {
    return {
      valid: false,
      code: 'SEARCH_QUOTA_REACHED',
      message: `Live search limit reached (${usedSearches}/${maxSearches}). Contact DigitalWorld AU to upgrade your license.`,
      id: payload.id,
      client: payload.client,
      tier: tierUp,
      expiresAt: new Date(effectiveExpMs).toISOString(),
      remainingSeconds,
      weeklyLimit,
      weeklyUsed,
      weeklyRemaining: weeklyLimit > 0 ? Math.max(0, weeklyLimit - weeklyUsed) : null,
      usedLiveSearches: usedSearches,
      maxLiveSearches: maxSearches,
    };
  }

  const effectiveExpIso = new Date(effectiveExpMs).toISOString();
  if (shouldCountSearch) {
    db.prepare(
      `INSERT INTO license_search_log (license_id, endpoint, created_at_sec) VALUES (?, ?, ?)`
    ).run(payload.id, String(endpoint || '/api/parts/search'), nowSec);
    weeklyUsed++;
  }

  if (row) {
    if (consumeLiveSearch) usedSearches++;
    db.prepare(`
      UPDATE licenses
      SET used_live_searches = ?, activated_at = ?, expires_at = ?, last_seen_at = ?
      WHERE id = ?
    `).run(usedSearches, activatedAt, effectiveExpIso, nowIso, payload.id);
  } else {
    if (consumeLiveSearch) usedSearches = 1;
    db.prepare(`
      INSERT INTO licenses (
        id, client, tier, issued_at, expires_at, duration_seconds, activated_at,
        max_live_searches, used_live_searches, weekly_limit, revoked, last_seen_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      payload.id,
      payload.client,
      tierUp,
      new Date(payload.iat * 1000).toISOString(),
      effectiveExpIso,
      durSec,
      activatedAt,
      maxSearches,
      usedSearches,
      weeklyLimit,
      nowIso
    );
  }

  return {
    valid: true,
    code: 'OK',
    id: payload.id,
    client: payload.client,
    tier: tierUp,
    issuedAt: new Date(payload.iat * 1000).toISOString(),
    activatedAt: activatedAt || nowIso,
    expiresAt: effectiveExpIso,
    remainingSeconds,
    weeklyLimit,
    weeklyUsed,
    weeklyRemaining: weeklyLimit > 0 ? Math.max(0, weeklyLimit - weeklyUsed) : null,
    maxResultsPerQuery: getMaxResultsCapForTier(tierUp),
    usedLiveSearches: usedSearches,
    maxLiveSearches: maxSearches,
  };
}

export function revokeLicenseById(id) {
  const db = getMasterDb();
  const info = db.prepare(`UPDATE licenses SET revoked = 1 WHERE id = ?`).run(String(id).trim());
  return info.changes > 0;
}

export function listLicenses() {
  const db = getMasterDb();
  const nowSec = Math.floor(Date.now() / 1000);
  const rows = db.prepare(`SELECT * FROM licenses ORDER BY issued_at DESC`).all();
  return rows.map((r) => {
    const weeklyUsed = db
      .prepare(
        `SELECT COUNT(*) AS c FROM license_search_log WHERE license_id = ? AND created_at_sec >= ?`
      )
      .get(r.id, nowSec - SEVEN_DAYS_SEC).c;
    return { ...r, weekly_used: weeklyUsed };
  });
}
