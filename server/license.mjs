import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMasterDb } from './db.mjs';
import { getPlanSpec } from './plans.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');

const SEVEN_DAYS_SEC = 7 * 86400;
const ONE_MIN_SEC = 60;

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
  hours,
  weeklyLimit,
  maxLiveSearches,
  activateOnFirstLogin = true,
  activationWindowDays = 7,
  resellerCode = '',
  userId = '',
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const plan = getPlanSpec(tier);
  const tierUp = plan.tier;
  const resolvedHours = hours !== undefined && hours !== null ? Number(hours) : plan.durationHours;
  const resolvedWeekly =
    weeklyLimit !== undefined && weeklyLimit !== null ? Number(weeklyLimit) : plan.weeklyLimit;

  const durSec = Math.max(60, Math.round(resolvedHours * 3600));
  const useFirstLogin = Boolean(activateOnFirstLogin) && tierUp !== 'ADMIN';
  const activationWindowSec = Math.max(7, Number(activationWindowDays) || 30) * 86400;
  const expSec = useFirstLogin ? nowSec + activationWindowSec + durSec : nowSec + durSec;

  const cleanId =
    id ||
    `${tierUp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const safeWeekly = tierUp === 'ADMIN' ? 0 : Math.max(0, Math.trunc(resolvedWeekly || 0));
  const safeLive =
    tierUp === 'ADMIN'
      ? 0
      : Math.max(0, Math.trunc(Number(maxLiveSearches !== undefined ? maxLiveSearches : safeWeekly * 4) || 0));
  const cleanReseller = String(resellerCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

  const payload = {
    id: cleanId,
    client: String(client).trim(),
    tier: tierUp,
    iat: nowSec,
    exp: expSec,
    dur: useFirstLogin ? durSec : 0,
    wkl: safeWeekly,
    max: safeLive,
    rsl: cleanReseller || undefined,
  };

  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sig = signPayloadB64(payloadB64);
  const key = `AQAU-${payloadB64}.${sig}`;

  const db = getMasterDb();
  db.prepare(`
    INSERT INTO licenses (
      id, client, tier, issued_at, expires_at, duration_seconds, activated_at,
      max_live_searches, used_live_searches, weekly_limit, reseller_code, user_id, license_key, revoked, last_seen_at
    )
    VALUES (?, ?, ?, ?, ?, ?, '', ?, 0, ?, ?, ?, ?, 0, '')
    ON CONFLICT(id) DO UPDATE SET
      client = excluded.client,
      tier = excluded.tier,
      expires_at = excluded.expires_at,
      duration_seconds = excluded.duration_seconds,
      activated_at = '',
      max_live_searches = excluded.max_live_searches,
      used_live_searches = 0,
      weekly_limit = excluded.weekly_limit,
      reseller_code = excluded.reseller_code,
      user_id = CASE WHEN excluded.user_id != '' THEN excluded.user_id ELSE licenses.user_id END,
      license_key = excluded.license_key,
      revoked = 0
  `).run(
    payload.id,
    payload.client,
    payload.tier,
    new Date(nowSec * 1000).toISOString(),
    new Date(expSec * 1000).toISOString(),
    payload.dur,
    payload.max,
    payload.wkl,
    cleanReseller,
    String(userId || ''),
    key
  );

  return {
    key,
    id: payload.id,
    client: payload.client,
    tier: payload.tier,
    hours: resolvedHours,
    activateOnFirstLogin: useFirstLogin,
    durationSeconds: payload.dur,
    issuedAt: new Date(nowSec * 1000).toISOString(),
    expiresAt: new Date(expSec * 1000).toISOString(),
    weeklyLimit: payload.wkl,
    maxLiveSearches: payload.max,
    resellerCode: cleanReseller,
  };
}

export function getMaxResultsCapForTier(tier) {
  return getPlanSpec(tier).maxResultsPerQuery;
}

export function verifyLicenseKey(
  rawKey,
  { consumeSearch = false, consumeLiveSearch = false, endpoint = '', deviceId = '', deviceLabel = '' } = {}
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
  const durSec = row ? Number(row.duration_seconds || 0) : Number(payload.dur || 0);
  let effectiveExpMs = Number(payload.exp || 0) * 1000;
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
    const dbExpMs = Date.parse(row.expires_at);
    if (!Number.isNaN(dbExpMs)) {
      effectiveExpMs = dbExpMs;
    }
  }

  const remainingSeconds = Math.max(0, Math.floor((effectiveExpMs - nowMs) / 1000));
  if (remainingSeconds <= 0) {
    return {
      valid: false,
      code: 'LICENSE_EXPIRED',
      message:
        tierUp === 'PARTNER_7D'
          ? 'Your 7-day Partner Pilot has ended. Thank you for testing AutoQuote AU — please send your feedback or contact DigitalWorld AU.'
          : tierUp === 'TRIAL'
            ? 'Your 14-day preview session has ended. Upgrade to a monthly plan or contact DigitalWorld AU.'
            : 'This license has expired. Renew your plan in Billing or contact DigitalWorld AU.',
      id: payload.id,
      client: payload.client,
      tier: tierUp,
      expiresAt: new Date(effectiveExpMs).toISOString(),
      activatedAt,
    };
  }

  // Hardware / Device seat-locking (prevents sharing 1 key across unauthorized PCs)
  const planSpec = getPlanSpec(tierUp);
  const maxSeats = tierUp === 'ADMIN' ? 0 : Number(planSpec.maxSeats || 1);
  const cleanDevice = String(deviceId || '').trim().slice(0, 128);
  let boundDevicesCount = db
    .prepare(`SELECT COUNT(*) AS c FROM license_devices WHERE license_id = ?`)
    .get(payload.id).c;

  if (cleanDevice && tierUp !== 'ADMIN') {
    const existingDev = db
      .prepare(`SELECT device_id FROM license_devices WHERE license_id = ? AND device_id = ?`)
      .get(payload.id, cleanDevice);

    if (existingDev) {
      db.prepare(
        `UPDATE license_devices SET last_seen_at = ?, device_label = CASE WHEN ? != '' THEN ? ELSE device_label END WHERE license_id = ? AND device_id = ?`
      ).run(nowIso, String(deviceLabel || ''), String(deviceLabel || ''), payload.id, cleanDevice);
    } else {
      if (maxSeats > 0 && boundDevicesCount >= maxSeats) {
        return {
          valid: false,
          code: 'DEVICE_LIMIT_REACHED',
          message: `This license key is already bound to ${boundDevicesCount}/${maxSeats} computer${maxSeats === 1 ? '' : 's'}. Contact DigitalWorld AU to reset devices or upgrade your plan.`,
          id: payload.id,
          client: payload.client,
          tier: tierUp,
          boundDevices: boundDevicesCount,
          maxSeats,
        };
      }
      db.prepare(
        `INSERT INTO license_devices (license_id, device_id, device_label, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?)`
      ).run(payload.id, cleanDevice, String(deviceLabel || '').slice(0, 80), nowIso, nowIso);
      boundDevicesCount++;
    }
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
    const burstCap = getPlanSpec(tierUp).burstPerMinute;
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

  const featureUsage = getLicenseFeatureUsage(payload.id);
  const creditHistory = getLicenseCreditHistory(payload.id);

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
    remainingDays: Number((remainingSeconds / 86400).toFixed(1)),
    weeklyLimit,
    weeklyUsed,
    weeklyRemaining: weeklyLimit > 0 ? Math.max(0, weeklyLimit - weeklyUsed) : null,
    maxResultsPerQuery: getMaxResultsCapForTier(tierUp),
    usedLiveSearches: usedSearches,
    maxLiveSearches: maxSearches,
    boundDevices: boundDevicesCount,
    maxSeats,
    entitlements: planSpec.entitlements,
    featureUsage,
    creditHistory,
  };
}

const TIER_RANK = { TRIAL: 0, STARTER: 1, PRO: 2, TEAM: 3, ADMIN: 4 };

export function getLicenseCreditHistory(licenseId) {
  const db = getMasterDb();
  return db
    .prepare(
      `SELECT id, source_type, source_ref, added_hours, tier_after, new_expires_at, created_at
       FROM license_credit_log
       WHERE license_id = ?
       ORDER BY id DESC
       LIMIT 25`
    )
    .all(String(licenseId || '').trim());
}

/**
 * Adds hours/days onto an existing license (preserving all remaining time!) and
 * promotes tier/weeklyLimit if the new credit is a higher tier.
 */
export function stackDaysOntoLicense(
  targetLicenseId,
  { addedHours, tier, sourceType = 'stripe_checkout', sourceRef = '' }
) {
  const db = getMasterDb();
  const cleanId = String(targetLicenseId || '').trim();
  const existing = db.prepare(`SELECT * FROM licenses WHERE id = ?`).get(cleanId);
  if (!existing) return null;

  const hours = Math.max(1, Math.round(Number(addedHours) || 720));
  const nowMs = Date.now();
  let currentExpMs = Date.parse(existing.expires_at) || nowMs;
  if (Number(existing.duration_seconds || 0) > 0 && existing.activated_at) {
    const actEndMs = Date.parse(existing.activated_at) + Number(existing.duration_seconds) * 1000;
    if (!Number.isNaN(actEndMs)) {
      currentExpMs = Math.min(currentExpMs, actEndMs);
    }
  }
  const baseMs = Math.max(nowMs, currentExpMs);
  const newExpIso = new Date(baseMs + hours * 3600 * 1000).toISOString();

  const existingTier = String(existing.tier || 'TRIAL').toUpperCase();
  const incomingTier = getPlanSpec(tier || existingTier).tier;
  const nextTier =
    (TIER_RANK[incomingTier] ?? 0) >= (TIER_RANK[existingTier] ?? 0)
      ? incomingTier
      : existingTier;

  const nextPlan = getPlanSpec(nextTier);
  const nextWeekly =
    nextTier === 'ADMIN'
      ? 0
      : Math.max(Number(existing.weekly_limit || 0), Number(nextPlan.weeklyLimit || 0));
  const nextMaxLive =
    nextTier === 'ADMIN'
      ? 0
      : Math.max(Number(existing.max_live_searches || 0), nextWeekly * 5);

  const nowIso = new Date(nowMs).toISOString();
  db.prepare(`
    UPDATE licenses
    SET tier = ?, expires_at = ?, duration_seconds = 0, weekly_limit = ?, max_live_searches = ?, revoked = 0
    WHERE id = ?
  `).run(nextTier, newExpIso, nextWeekly, nextMaxLive, cleanId);

  db.prepare(`
    INSERT INTO license_credit_log (
      license_id, source_type, source_ref, added_hours, tier_after, new_expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(cleanId, sourceType, String(sourceRef || ''), hours, nextTier, newExpIso, nowIso);

  const remainingSeconds = Math.max(0, Math.floor((Date.parse(newExpIso) - nowMs) / 1000));
  return {
    id: cleanId,
    licenseKey: existing.license_key || '',
    tier: nextTier,
    addedHours: hours,
    addedDays: Number((hours / 24).toFixed(1)),
    expiresAt: newExpIso,
    remainingSeconds,
    remainingDays: Number((remainingSeconds / 86400).toFixed(1)),
    weeklyLimit: nextWeekly,
    creditHistory: getLicenseCreditHistory(cleanId),
  };
}

/**
 * Redeems a 2nd unused AQAU-... license key and stacks all of its hours/days
 * directly onto the client's active license key (revoking the redeemed key so it cannot be reused).
 */
export function redeemTopUpKeyIntoActiveLicense(activeLicenseId, rawTopUpKey) {
  const cleanActiveId = String(activeLicenseId || '').trim();
  const trimmedKey = String(rawTopUpKey || '').trim();
  if (!cleanActiveId || !trimmedKey.startsWith('AQAU-')) {
    return { ok: false, error: 'Enter a valid AQAU-... top-up license key to stack.' };
  }

  const topUpCheck = verifyLicenseKey(trimmedKey, { consumeSearch: false });
  if (!topUpCheck.valid) {
    return { ok: false, error: topUpCheck.message || 'Top-up key is invalid, expired, or already redeemed.' };
  }
  if (topUpCheck.id === cleanActiveId) {
    return { ok: false, error: 'Cannot stack your currently active key onto itself.' };
  }
  if (topUpCheck.tier === 'ADMIN') {
    return { ok: false, error: 'Admin keys cannot be redeemed as top-up vouchers.' };
  }

  const db = getMasterDb();
  const topUpRow = db.prepare(`SELECT * FROM licenses WHERE id = ?`).get(topUpCheck.id);
  const topUpHours =
    topUpRow && Number(topUpRow.duration_seconds || 0) > 0
      ? Math.max(1, Math.round(Number(topUpRow.duration_seconds) / 3600))
      : Math.max(1, Math.round(Number(topUpCheck.remainingSeconds || 0) / 3600));

  const stacked = stackDaysOntoLicense(cleanActiveId, {
    addedHours: topUpHours,
    tier: topUpCheck.tier,
    sourceType: 'stacked_key',
    sourceRef: `${topUpCheck.id} (${topUpCheck.tier})`,
  });
  if (!stacked) {
    return { ok: false, error: 'Active license record not found.' };
  }

  // Mark the redeemed top-up key as consumed/revoked so it can never be double-stacked
  db.prepare(`UPDATE licenses SET revoked = 1 WHERE id = ?`).run(topUpCheck.id);

  return {
    ok: true,
    redeemedKeyId: topUpCheck.id,
    redeemedTier: topUpCheck.tier,
    ...stacked,
  };
}

export function getLicenseFeatureUsage(licenseId) {
  const db = getMasterDb();
  const rows = db
    .prepare(`SELECT feature_key, used_count FROM license_feature_usage WHERE license_id = ?`)
    .all(String(licenseId || '').trim());
  const map = {
    pdfAuditor: 0,
    bulkAudit: 0,
    insurerRules: 0,
    xeroTaxInvoice: 0,
    restApiConnectors: 0,
  };
  for (const r of rows) {
    map[r.feature_key] = Number(r.used_count || 0);
  }
  return map;
}

const FEATURE_META = {
  pdfAuditor: {
    label: '1-Click PDF Quote Auditor',
    requiredTier: 'PRO',
    upgradeHint: 'Upgrade to PRO (A$449/mo) or TEAM (A$799/mo) for unlimited PDF quote auditing & live overquote detection.',
  },
  bulkAudit: {
    label: '1-Click Bulk eBay AU Parts Audit',
    requiredTier: 'PRO',
    upgradeHint: 'Upgrade to PRO (A$449/mo) or TEAM (A$799/mo) for unlimited 1-click bulk market audits.',
  },
  insurerRules: {
    label: 'Australian Insurer Write-Off, Salvage & WOVR Engine',
    requiredTier: 'PRO',
    upgradeHint: 'Upgrade to PRO (A$449/mo) or TEAM (A$799/mo) for unlimited insurer policy audits.',
  },
  xeroTaxInvoice: {
    label: 'ATO Tax Invoice PDF, Xero AU, MYOB AU & DMS CSV Export',
    requiredTier: 'STARTER',
    upgradeHint: 'Upgrade to STARTER (A$299/mo) or PRO (A$449/mo) for unlimited ATO Tax Invoices & Xero exports.',
  },
  restApiConnectors: {
    label: 'Custom B2B Supplier REST API Connectors',
    requiredTier: 'PRO',
    upgradeHint: 'Upgrade to PRO (A$449/mo) or TEAM (A$799/mo) to connect live B2B supplier APIs.',
  },
};

/**
 * Checks and atomically consumes a gated premium feature entitlement for a license.
 * - Limit `-1` = Unlimited (always allowed)
 * - Limit `0` = Locked for this tier
 * - Limit `> 0` (e.g. `1`) = 1 Free Trial Taste, then locked with upgrade prompt!
 */
export function consumeLicenseFeature(licenseId, tier, featureKey) {
  const cleanId = String(licenseId || '').trim();
  const plan = getPlanSpec(tier);
  const entitlements = plan.entitlements || {};
  const meta = FEATURE_META[featureKey];
  if (!meta) {
    return { allowed: false, code: 'UNKNOWN_FEATURE', message: 'Unknown feature key.' };
  }

  const limit = Number(entitlements[featureKey] ?? 0);
  const usage = getLicenseFeatureUsage(cleanId);
  const used = Number(usage[featureKey] || 0);

  if (limit === -1 || plan.tier === 'ADMIN') {
    return {
      allowed: true,
      unlimited: true,
      featureKey,
      used,
      limit: -1,
      remaining: null,
      featureUsage: usage,
    };
  }

  if (limit <= 0 || used >= limit) {
    return {
      allowed: false,
      code: 'FEATURE_UPGRADE_REQUIRED',
      featureKey,
      requiredTier: meta.requiredTier,
      used,
      limit,
      remaining: 0,
      message:
        limit > 0
          ? `You have used your ${limit} free preview of ${meta.label}. ${meta.upgradeHint}`
          : `${meta.label} is locked on your ${plan.tier} plan. ${meta.upgradeHint}`,
      featureUsage: usage,
    };
  }

  const db = getMasterDb();
  const nextUsed = used + 1;
  db.prepare(`
    INSERT INTO license_feature_usage (license_id, feature_key, used_count, last_used_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(license_id, feature_key) DO UPDATE SET
      used_count = excluded.used_count,
      last_used_at = excluded.last_used_at
  `).run(cleanId, featureKey, nextUsed, new Date().toISOString());

  usage[featureKey] = nextUsed;
  return {
    allowed: true,
    unlimited: false,
    wasFreeTaste: true,
    featureKey,
    used: nextUsed,
    limit,
    remaining: Math.max(0, limit - nextUsed),
    featureUsage: usage,
  };
}

export function resetLicenseDevices(id) {
  const db = getMasterDb();
  const info = db.prepare(`DELETE FROM license_devices WHERE license_id = ?`).run(String(id).trim());
  return info.changes;
}

export function revokeLicenseById(id) {
  const db = getMasterDb();
  const info = db.prepare(`UPDATE licenses SET revoked = 1 WHERE id = ?`).run(String(id).trim());
  return info.changes > 0;
}

export function updateLicenseAdmin(id, { tier, weeklyLimit, revoked, extendHours, resellerCode }) {
  const db = getMasterDb();
  const existing = db.prepare(`SELECT * FROM licenses WHERE id = ?`).get(String(id).trim());
  if (!existing) return null;

  const nextTier = tier ? getPlanSpec(tier).tier : existing.tier;
  const nextWeekly =
    weeklyLimit !== undefined && weeklyLimit !== null
      ? Math.max(0, Math.trunc(Number(weeklyLimit)))
      : existing.weekly_limit;
  const nextRevoked = revoked !== undefined ? (revoked ? 1 : 0) : existing.revoked;
  const nextReseller =
    resellerCode !== undefined
      ? String(resellerCode).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
      : existing.reseller_code;

  let nextExp = existing.expires_at;
  let nextDur = existing.duration_seconds;
  if (extendHours && Number(extendHours) > 0) {
    const baseMs = Math.max(Date.now(), Date.parse(existing.expires_at) || Date.now());
    nextExp = new Date(baseMs + Number(extendHours) * 3600 * 1000).toISOString();
    nextDur = 0; // Explicit extension switches off the fixed first-login countdown cap
  }

  db.prepare(`
    UPDATE licenses
    SET tier = ?, weekly_limit = ?, revoked = ?, expires_at = ?, duration_seconds = ?, reseller_code = ?
    WHERE id = ?
  `).run(nextTier, nextWeekly, nextRevoked, nextExp, nextDur, nextReseller, existing.id);

  return db.prepare(`SELECT * FROM licenses WHERE id = ?`).get(existing.id);
}

export function listLicenses(filterResellerCode = '') {
  const db = getMasterDb();
  const nowSec = Math.floor(Date.now() / 1000);
  const rows = filterResellerCode
    ? db
        .prepare(`SELECT * FROM licenses WHERE upper(reseller_code) = upper(?) ORDER BY issued_at DESC`)
        .all(filterResellerCode)
    : db.prepare(`SELECT * FROM licenses ORDER BY issued_at DESC`).all();
  return rows.map((r) => {
    const weeklyUsed = db
      .prepare(
        `SELECT COUNT(*) AS c FROM license_search_log WHERE license_id = ? AND created_at_sec >= ?`
      )
      .get(r.id, nowSec - SEVEN_DAYS_SEC).c;
    const boundDevices = db
      .prepare(`SELECT COUNT(*) AS c FROM license_devices WHERE license_id = ?`)
      .get(r.id).c;
    const maxSeats = String(r.tier || '').toUpperCase() === 'ADMIN' ? 0 : getPlanSpec(r.tier).maxSeats;
    return { ...r, weekly_used: weeklyUsed, bound_devices: boundDevices, max_seats: maxSeats };
  });
}
