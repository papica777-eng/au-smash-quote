import crypto from 'node:crypto';
import { getMasterDb } from './db.mjs';
import { issueLicenseKey, verifyLicenseKey } from './license.mjs';
import { notifyNewTrialSignup } from './notify.mjs';
import { normalizePartnerAttributionCode } from './plans.mjs';

const SESSION_TTL_DAYS = 14;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function sha256Hex(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    companyName: row.company_name,
    abn: row.abn,
    phone: row.phone,
    role: row.role,
    resellerCode: row.reseller_code,
    ownResellerCode: row.own_reseller_code,
    licenseId: row.license_id,
    status: row.status,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

export function ensureSeedMelbournePartners() {
  const db = getMasterDb();
  const partnerEmail = 'justin@digitalworldau.com';
  const existing = db.prepare(`SELECT id FROM users WHERE email = ? OR own_reseller_code = 'JUSTIN'`).get(partnerEmail);
  if (existing) return;

  const id = 'USR-PARTNER-JUSTIN';
  const now = new Date().toISOString();
  const seedPass = (process.env.PARTNER_JUSTIN_PASSWORD || 'MelbournePartner2026!').trim();
  const lic = issueLicenseKey({
    id: 'PARTNER-JUSTIN-PRO',
    client: 'Justin — Melbourne Assessing Partner',
    tier: 'PRO',
    hours: 8760,
    weeklyLimit: 400,
    maxLiveSearches: 2000,
    activateOnFirstLogin: false,
    resellerCode: 'JUSTIN',
    userId: id,
  });

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, full_name, company_name, abn, phone,
      role, reseller_code, own_reseller_code, license_id, license_key, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'RESELLER', '', 'JUSTIN', ?, ?, 'active', ?)
  `).run(
    id,
    partnerEmail,
    hashPassword(seedPass),
    'Justin (Melbourne Partner)',
    'AutoQuote AU Melbourne Assessing Network',
    '',
    '',
    lic.id,
    lic.key,
    now
  );
}

export function ensureSeedSuperadmin() {
  ensureSeedMelbournePartners();
  const db = getMasterDb();
  const adminEmail = (process.env.ADMIN_EMAIL || 'papica777@gmail.com').trim().toLowerCase();
  const adminPass = (process.env.ADMIN_PASSWORD || '').trim();
  const existing = db.prepare(`SELECT id, license_id, license_key FROM users WHERE email = ?`).get(adminEmail);
  if (existing) {
    if (!existing.license_key || !verifyLicenseKey(existing.license_key).valid) {
      const lic = issueLicenseKey({
        id: 'ADMIN-ARCHITECT-01',
        client: 'Dimitar Prodromov (Admin)',
        tier: 'ADMIN',
        hours: 8760,
        weeklyLimit: 0,
        maxLiveSearches: 0,
        activateOnFirstLogin: false,
        userId: existing.id,
      });
      db.prepare(`UPDATE users SET license_id = ?, license_key = ? WHERE id = ?`).run(
        lic.id,
        lic.key,
        existing.id
      );
    }
    return;
  }
  if (!adminPass) return;

  const id = 'USR-SUPERADMIN-01';
  const now = new Date().toISOString();
  const lic = issueLicenseKey({
    id: 'ADMIN-ARCHITECT-01',
    client: 'Dimitar Prodromov (Admin)',
    tier: 'ADMIN',
    hours: 8760,
    weeklyLimit: 0,
    maxLiveSearches: 0,
    activateOnFirstLogin: false,
    userId: id,
  });

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, full_name, company_name, abn, phone,
      role, reseller_code, own_reseller_code, license_id, license_key, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'SUPERADMIN', '', 'DIGITALWORLD-AU', ?, ?, 'active', ?)
  `).run(
    id,
    adminEmail,
    hashPassword(adminPass),
    'Dimitar Prodromov',
    'DigitalWorld AU',
    '',
    '',
    lic.id,
    lic.key,
    now
  );
}

export function createSessionForUser(userId) {
  const db = getMasterDb();
  const rawToken = `aqses_${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = sha256Hex(rawToken);
  const now = new Date();
  const exp = new Date(now.getTime() + SESSION_TTL_DAYS * 86400 * 1000);
  db.prepare(`
    INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, userId, exp.toISOString(), now.toISOString());
  return { sessionToken: rawToken, expiresAt: exp.toISOString() };
}

export function resolveSessionUser(rawToken) {
  const trimmed = String(rawToken || '').trim();
  if (!trimmed.startsWith('aqses_')) return null;
  const db = getMasterDb();
  const tokenHash = sha256Hex(trimmed);
  const sess = db.prepare(`SELECT * FROM user_sessions WHERE token_hash = ?`).get(tokenHash);
  if (!sess) return null;
  if (Date.now() > Date.parse(sess.expires_at)) {
    db.prepare(`DELETE FROM user_sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(sess.user_id);
  if (!user || user.status !== 'active') return null;
  return user;
}

export function registerAccount({
  email,
  password,
  fullName,
  companyName = '',
  abn = '',
  phone = '',
  resellerCode = '',
}) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  const cleanName = String(fullName || '').trim();

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (cleanPass.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters.' };
  }
  if (cleanName.length < 2) {
    return { ok: false, error: 'Please enter your full name.' };
  }

  const db = getMasterDb();
  const dup = db.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail);
  if (dup) {
    return { ok: false, error: 'An account with this email already exists. Please sign in.' };
  }

  const userId = `USR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const cleanReseller = normalizePartnerAttributionCode(resellerCode, db);

  // Auto-issue a protected 14-day Trial license (336h · 25 lookups/7d) so new users can test calmly without card
  const trialLic = issueLicenseKey({
    client: companyName.trim() ? `${cleanName} (${companyName.trim()})` : cleanName,
    tier: 'TRIAL',
    hours: 336,
    weeklyLimit: 25,
    maxLiveSearches: 25,
    activateOnFirstLogin: true,
    resellerCode: cleanReseller,
    userId,
  });

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, full_name, company_name, abn, phone,
      role, reseller_code, own_reseller_code, license_id, license_key, status, created_at, last_login_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'USER', ?, '', ?, ?, 'active', ?, ?)
  `).run(
    userId,
    cleanEmail,
    hashPassword(cleanPass),
    cleanName,
    String(companyName || '').trim(),
    String(abn || '').trim(),
    String(phone || '').trim(),
    cleanReseller,
    trialLic.id,
    trialLic.key,
    now,
    now
  );

  const session = createSessionForUser(userId);
  const license = verifyLicenseKey(trialLic.key, { consumeSearch: false });
  const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);

  notifyNewTrialSignup({
    userId,
    fullName: cleanName,
    email: cleanEmail,
    companyName: String(companyName || '').trim(),
    abn: String(abn || '').trim(),
    phone: String(phone || '').trim(),
    resellerCode: cleanReseller,
    licenseId: trialLic.id,
  });

  return {
    ok: true,
    user: sanitizeUser(userRow),
    sessionToken: session.sessionToken,
    licenseKey: trialLic.key,
    license,
  };
}

export function loginWithEmailPassword({ email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const db = getMasterDb();
  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(cleanEmail);

  if (!user || !verifyPassword(password, user.password_hash)) {
    return { ok: false, error: 'Invalid email or password.' };
  }
  if (user.status !== 'active') {
    return { ok: false, error: 'This account has been suspended. Contact DigitalWorld AU.' };
  }

  db.prepare(`UPDATE users SET last_login_at = ? WHERE id = ?`).run(new Date().toISOString(), user.id);

  const session = createSessionForUser(user.id);
  const license = user.license_key
    ? verifyLicenseKey(user.license_key, { consumeSearch: false })
    : { valid: false, code: 'NO_LICENSE', message: 'No active license assigned yet. Please choose a plan.' };

  return {
    ok: true,
    user: sanitizeUser(user),
    sessionToken: session.sessionToken,
    licenseKey: user.license_key || '',
    license,
  };
}

export function assignLicenseToUser(userId, licenseObj) {
  const db = getMasterDb();
  db.prepare(`UPDATE users SET license_id = ?, license_key = ? WHERE id = ?`).run(
    licenseObj.id,
    licenseObj.key,
    userId
  );
  db.prepare(`UPDATE licenses SET user_id = ? WHERE id = ?`).run(userId, licenseObj.id);
}

export function listAllUsers() {
  const db = getMasterDb();
  const rows = db
    .prepare(`
      SELECT u.*, l.tier AS lic_tier, l.expires_at AS lic_expires_at, l.weekly_limit AS lic_weekly_limit, l.revoked AS lic_revoked
      FROM users u
      LEFT JOIN licenses l ON l.id = u.license_id
      ORDER BY u.created_at DESC
    `)
    .all();

  return rows.map((r) => ({
    ...sanitizeUser(r),
    licenseTier: r.lic_tier || 'NONE',
    licenseExpiresAt: r.lic_expires_at || '',
    licenseWeeklyLimit: r.lic_weekly_limit ?? 0,
    licenseRevoked: Boolean(r.lic_revoked),
  }));
}

export function updateUserAdmin(userId, { role, status, ownResellerCode }) {
  const db = getMasterDb();
  const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);
  if (!existing) return null;

  const nextRole =
    role && ['USER', 'RESELLER', 'SUPERADMIN'].includes(String(role).toUpperCase())
      ? String(role).toUpperCase()
      : existing.role;
  const nextStatus =
    status && ['active', 'suspended'].includes(String(status).toLowerCase())
      ? String(status).toLowerCase()
      : existing.status;
  const nextCode =
    ownResellerCode !== undefined
      ? String(ownResellerCode).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
      : existing.own_reseller_code;

  db.prepare(`UPDATE users SET role = ?, status = ?, own_reseller_code = ? WHERE id = ?`).run(
    nextRole,
    nextStatus,
    nextCode,
    userId
  );
  return sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId));
}
