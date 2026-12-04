import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMasterDb } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');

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
 * Generates a cryptographically signed, time-limited license key:
 *   AQAU-<BASE64URL_JSON_PAYLOAD>.<BASE64URL_HMAC_SHA256>
 *
 * When `activateOnFirstLogin = true` (default for TRIAL keys), `dur` stores the active
 * session duration in seconds (e.g., 7200 = 2 hours), starting from the client's FIRST login,
 * while `exp` is a generous 7-day activation deadline so a key sent tonight still gives a full
 * 2-hour window when opened tomorrow morning in Melbourne.
 */
export function issueLicenseKey({
  id,
  client = 'Melbourne Assessor Preview',
  tier = 'TRIAL',
  hours = 2,
  maxLiveSearches = 80,
  activateOnFirstLogin = true,
  activationWindowDays = 7,
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const durSec = Math.max(60, Math.round(Number(hours) * 3600));
  const useFirstLogin = Boolean(activateOnFirstLogin) && String(tier).toUpperCase() !== 'ADMIN';
  const expSec = useFirstLogin
    ? nowSec + Math.max(1, Number(activationWindowDays) || 7) * 86400
    : nowSec + durSec;

  const cleanId =
    id ||
    `${tier.toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const payload = {
    id: cleanId,
    client: String(client).trim(),
    tier: String(tier).toUpperCase(),
    iat: nowSec,
    exp: expSec,
    dur: useFirstLogin ? durSec : 0,
    max: Math.max(0, Math.trunc(Number(maxLiveSearches) || 0)),
  };

  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sig = signPayloadB64(payloadB64);
  const key = `AQAU-${payloadB64}.${sig}`;

  const db = getMasterDb();
  db.prepare(`
    INSERT INTO licenses (
      id, client, tier, issued_at, expires_at, duration_seconds, activated_at,
      max_live_searches, used_live_searches, revoked, last_seen_at
    )
    VALUES (?, ?, ?, ?, ?, ?, '', ?, 0, 0, '')
    ON CONFLICT(id) DO UPDATE SET
      client = excluded.client,
      tier = excluded.tier,
      expires_at = excluded.expires_at,
      duration_seconds = excluded.duration_seconds,
      activated_at = '',
      max_live_searches = excluded.max_live_searches,
      used_live_searches = 0,
      revoked = 0
  `).run(
    payload.id,
    payload.client,
    payload.tier,
    new Date(nowSec * 1000).toISOString(),
    new Date(expSec * 1000).toISOString(),
    payload.dur,
    payload.max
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
    maxLiveSearches: payload.max,
  };
}

export function verifyLicenseKey(rawKey, { consumeLiveSearch = false } = {}) {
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

  // Check outer activation deadline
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
  let row = db.prepare(`SELECT * FROM licenses WHERE id = ?`).get(payload.id);

  if (row && row.revoked === 1) {
    return {
      valid: false,
      code: 'LICENSE_REVOKED',
      message: 'This license key has been revoked by DigitalWorld AU.',
      id: payload.id,
    };
  }

  const durSec = Number(row?.duration_seconds || payload.dur || 0);
  let effectiveExpMs = Number(payload.exp) * 1000;
  let activatedAt = row?.activated_at || '';

  // First-login activation: starts the strict countdown (e.g., 2 hours) on first login!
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
      tier: payload.tier,
      expiresAt: new Date(effectiveExpMs).toISOString(),
      activatedAt,
    };
  }

  let usedSearches = row ? Number(row.used_live_searches) : 0;
  const maxSearches = row ? Number(row.max_live_searches) : Number(payload.max || 0);

  if (consumeLiveSearch && maxSearches > 0 && usedSearches >= maxSearches) {
    return {
      valid: false,
      code: 'SEARCH_QUOTA_REACHED',
      message: `Preview live search limit reached (${usedSearches}/${maxSearches}). Local 7,348-part AU Master DB remains browsable.`,
      id: payload.id,
      client: payload.client,
      tier: payload.tier,
      expiresAt: new Date(effectiveExpMs).toISOString(),
      remainingSeconds,
      usedLiveSearches: usedSearches,
      maxLiveSearches: maxSearches,
    };
  }

  const effectiveExpIso = new Date(effectiveExpMs).toISOString();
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
        max_live_searches, used_live_searches, revoked, last_seen_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      payload.id,
      payload.client,
      payload.tier,
      new Date(payload.iat * 1000).toISOString(),
      effectiveExpIso,
      durSec,
      activatedAt,
      maxSearches,
      usedSearches,
      nowIso
    );
  }

  return {
    valid: true,
    code: 'OK',
    id: payload.id,
    client: payload.client,
    tier: payload.tier,
    issuedAt: new Date(payload.iat * 1000).toISOString(),
    activatedAt: activatedAt || nowIso,
    expiresAt: effectiveExpIso,
    remainingSeconds,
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
  return db.prepare(`SELECT * FROM licenses ORDER BY issued_at DESC`).all();
}
