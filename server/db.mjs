import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.AUTOQUOTE_DATA_DIR || path.join(__dirname, 'data');
export const DB_PATH = process.env.AUTOQUOTE_DB_PATH || path.join(DATA_DIR, 'au_parts_master.sqlite');
const SEED_DB_PATH = process.env.AUTOQUOTE_SEED_DB_PATH || path.join(__dirname, 'seed', 'au_parts_master.sqlite');

let singletonDb = null;

export function getMasterDb() {
  if (singletonDb) return singletonDb;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  // On fresh container/Akash persistent volume boot, copy the pre-harvested 7,348-part SQLite DB if present
  if (!fs.existsSync(DB_PATH) && fs.existsSync(SEED_DB_PATH)) {
    fs.copyFileSync(SEED_DB_PATH, DB_PATH);
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS vehicle_makes (
      make TEXT PRIMARY KEY,
      models_synced INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicle_models (
      make TEXT NOT NULL,
      model TEXT NOT NULL,
      years_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (make, model)
    );

    CREATE TABLE IF NOT EXISTS oem_parts_catalog (
      item_id TEXT PRIMARY KEY,
      part_no TEXT NOT NULL,
      normalized_part_no TEXT NOT NULL,
      description TEXT NOT NULL,
      make TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      year TEXT NOT NULL DEFAULT '',
      supply_type TEXT NOT NULL DEFAULT 'OEM',
      condition TEXT NOT NULL DEFAULT '',
      supplier TEXT NOT NULL DEFAULT '',
      price_ex_gst_cents INTEGER NOT NULL DEFAULT 0,
      price_inc_gst_cents INTEGER NOT NULL DEFAULT 0,
      item_url TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'ebay-au',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_parts_norm ON oem_parts_catalog(normalized_part_no);
    CREATE INDEX IF NOT EXISTS idx_parts_make_model ON oem_parts_catalog(make, model);
    CREATE INDEX IF NOT EXISTS idx_parts_supply ON oem_parts_catalog(supply_type);

    CREATE TABLE IF NOT EXISTS harvest_checkpoints (
      stage TEXT NOT NULL,
      cursor_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'done',
      items_saved INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (stage, cursor_key)
    );

    CREATE TABLE IF NOT EXISTS licenses (
      id TEXT PRIMARY KEY,
      client TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'TRIAL',
      issued_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      activated_at TEXT NOT NULL DEFAULT '',
      max_live_searches INTEGER NOT NULL DEFAULT 150,
      used_live_searches INTEGER NOT NULL DEFAULT 0,
      weekly_limit INTEGER NOT NULL DEFAULT 25,
      reseller_code TEXT NOT NULL DEFAULT '',
      user_id TEXT NOT NULL DEFAULT '',
      license_key TEXT NOT NULL DEFAULT '',
      revoked INTEGER NOT NULL DEFAULT 0,
      last_seen_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS license_search_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      license_id TEXT NOT NULL,
      endpoint TEXT NOT NULL DEFAULT '',
      created_at_sec INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_search_log_lic_ts
      ON license_search_log(license_id, created_at_sec);

    CREATE TABLE IF NOT EXISTS license_devices (
      license_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      device_label TEXT NOT NULL DEFAULT '',
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      PRIMARY KEY (license_id, device_id)
    );

    CREATE TABLE IF NOT EXISTS license_feature_usage (
      license_id TEXT NOT NULL,
      feature_key TEXT NOT NULL,
      used_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (license_id, feature_key)
    );

    CREATE TABLE IF NOT EXISTS license_credit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      license_id TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_ref TEXT NOT NULL DEFAULT '',
      added_hours INTEGER NOT NULL,
      tier_after TEXT NOT NULL,
      new_expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_credit_log_lic
      ON license_credit_log(license_id, id DESC);

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      company_name TEXT NOT NULL DEFAULT '',
      abn TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'USER',
      reseller_code TEXT NOT NULL DEFAULT '',
      own_reseller_code TEXT NOT NULL DEFAULT '',
      license_id TEXT NOT NULL DEFAULT '',
      license_key TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      last_login_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      plan_tier TEXT NOT NULL,
      amount_aud_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'AUD',
      status TEXT NOT NULL DEFAULT 'pending',
      stripe_session_id TEXT NOT NULL DEFAULT '',
      issued_license_id TEXT NOT NULL DEFAULT '',
      issued_license_key TEXT NOT NULL DEFAULT '',
      reseller_code TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      paid_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS workspace_profiles (
      owner_key TEXT PRIMARY KEY,
      profile_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_quotes (
      owner_key TEXT NOT NULL,
      quote_id TEXT NOT NULL,
      estimate_no TEXT NOT NULL DEFAULT '',
      vehicle TEXT NOT NULL DEFAULT '',
      quote_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (owner_key, quote_id)
    );

    CREATE INDEX IF NOT EXISTS idx_ws_quotes_owner_upd
      ON workspace_quotes(owner_key, updated_at DESC);

    CREATE TABLE IF NOT EXISTS yard_capture_sessions (
      token TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      vehicle_label TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS yard_capture_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL,
      zone TEXT NOT NULL DEFAULT 'Auto-Detect (AI)',
      file_name TEXT NOT NULL DEFAULT 'yard-photo.jpg',
      data_url TEXT NOT NULL,
      delivered INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_yard_photos_token
      ON yard_capture_photos(token, delivered, id);

    CREATE TABLE IF NOT EXISTS private_workshop_parts (
      owner_key TEXT NOT NULL,
      normalized_part_no TEXT NOT NULL,
      part_no TEXT NOT NULL,
      description TEXT NOT NULL,
      make TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      supply_type TEXT NOT NULL DEFAULT 'OEM',
      supplier TEXT NOT NULL DEFAULT '',
      unit_price_ex_gst_cents INTEGER NOT NULL DEFAULT 0,
      list_rrp_ex_gst_cents INTEGER NOT NULL DEFAULT 0,
      source_kind TEXT NOT NULL DEFAULT 'capricorn-pdf',
      uses_count INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (owner_key, normalized_part_no)
    );

    CREATE INDEX IF NOT EXISTS idx_priv_parts_owner_make
      ON private_workshop_parts(owner_key, make);

    CREATE TABLE IF NOT EXISTS assessor_panel_priors (
      owner_key TEXT NOT NULL,
      panel_code TEXT NOT NULL,
      replace_votes INTEGER NOT NULL DEFAULT 0,
      repair_votes INTEGER NOT NULL DEFAULT 0,
      deselect_votes INTEGER NOT NULL DEFAULT 0,
      select_votes INTEGER NOT NULL DEFAULT 0,
      preferred_action TEXT NOT NULL DEFAULT '',
      ema_rr_mult_bps INTEGER NOT NULL DEFAULT 10000,
      ema_repair_mult_bps INTEGER NOT NULL DEFAULT 10000,
      samples_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (owner_key, panel_code)
    );

    CREATE TABLE IF NOT EXISTS partner_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_key TEXT NOT NULL,
      license_id TEXT NOT NULL DEFAULT '',
      tier TEXT NOT NULL DEFAULT '',
      client_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      reseller_code TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL DEFAULT 0,
      verdict TEXT NOT NULL DEFAULT 'needs_tweaks',
      missing_features TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_partner_feedback_created
      ON partner_feedback(created_at DESC);
  `);
  // Safe additive migration for existing SQLite files
  try { db.exec(`ALTER TABLE licenses ADD COLUMN duration_seconds INTEGER NOT NULL DEFAULT 0`); } catch { /* already exists */ }
  try { db.exec(`ALTER TABLE licenses ADD COLUMN activated_at TEXT NOT NULL DEFAULT ''`); } catch { /* already exists */ }
  try { db.exec(`ALTER TABLE licenses ADD COLUMN weekly_limit INTEGER NOT NULL DEFAULT 25`); } catch { /* already exists */ }
  try { db.exec(`ALTER TABLE licenses ADD COLUMN reseller_code TEXT NOT NULL DEFAULT ''`); } catch { /* already exists */ }
  try { db.exec(`ALTER TABLE licenses ADD COLUMN user_id TEXT NOT NULL DEFAULT ''`); } catch { /* already exists */ }
  try { db.exec(`ALTER TABLE licenses ADD COLUMN license_key TEXT NOT NULL DEFAULT ''`); } catch { /* already exists */ }
  singletonDb = db;
  return db;
}

export function upsertMakes(makes) {
  const db = getMasterDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO vehicle_makes (make, models_synced, updated_at)
    VALUES (?, 0, ?)
    ON CONFLICT(make) DO UPDATE SET updated_at = excluded.updated_at
  `);
  db.exec('BEGIN');
  try {
    for (const make of makes) {
      if (make && make.trim()) stmt.run(make.trim(), now);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function upsertModels(make, models) {
  const db = getMasterDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO vehicle_models (make, model, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(make, model) DO UPDATE SET updated_at = excluded.updated_at
  `);
  const markSynced = db.prepare(`
    INSERT INTO vehicle_makes (make, models_synced, updated_at)
    VALUES (?, 1, ?)
    ON CONFLICT(make) DO UPDATE SET models_synced = 1, updated_at = excluded.updated_at
  `);
  db.exec('BEGIN');
  try {
    for (const model of models) {
      if (model && model.trim()) stmt.run(make.trim(), model.trim(), now);
    }
    markSynced.run(make.trim(), now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function upsertCatalogItems(items, source = 'ebay-au') {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const db = getMasterDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO oem_parts_catalog (
      item_id, part_no, normalized_part_no, description, make, model, year,
      supply_type, condition, supplier, price_ex_gst_cents, price_inc_gst_cents,
      item_url, image_url, source, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(item_id) DO UPDATE SET
      part_no = excluded.part_no,
      normalized_part_no = excluded.normalized_part_no,
      description = excluded.description,
      make = CASE WHEN excluded.make != '' AND excluded.make != 'AU Market' THEN excluded.make ELSE oem_parts_catalog.make END,
      model = CASE WHEN excluded.model != '' AND excluded.model != 'AU Stock' THEN excluded.model ELSE oem_parts_catalog.model END,
      supply_type = excluded.supply_type,
      supplier = excluded.supplier,
      price_ex_gst_cents = excluded.price_ex_gst_cents,
      price_inc_gst_cents = excluded.price_inc_gst_cents,
      item_url = excluded.item_url,
      image_url = excluded.image_url,
      updated_at = excluded.updated_at
  `);

  let count = 0;
  db.exec('BEGIN');
  try {
    for (const it of items) {
      if (!it || !it.itemId) continue;
      const partNo = String(it.partNo || '').trim().toUpperCase();
      const norm = partNo.replace(/[^A-Z0-9]/g, '');
      const exCents = Math.round(Number(it.priceAudExGst || 0) * 100);
      const incCents = Math.round(Number(it.priceAudIncGst || 0) * 100);
      stmt.run(
        String(it.itemId),
        partNo,
        norm,
        String(it.description || '').trim(),
        String(it.make || '').trim(),
        String(it.model || '').trim(),
        String(it.year || '').trim(),
        String(it.supplyType || 'OEM'),
        String(it.condition || ''),
        String(it.supplier || ''),
        exCents,
        incCents,
        String(it.itemWebUrl || ''),
        String(it.imageUrl || ''),
        source,
        now
      );
      count++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return count;
}

/**
 * Idempotently seeds verified Australian Capricorn OEM dealer parts from
 * Geely Berwick (Autosports Castle Hill Pty Ltd, Quote #300468A, 03 DEC 2026)
 * for Pakenham Mechanical & Smash Repairs into the Master SQLite catalog.
 */
export function seedVerifiedDealerParts() {
  const geelyBerwickParts = [
    { itemId: 'cap-geely-6608028539C15', partNo: 'GE-6608028539C15', description: 'GEELY FRONT FENDER LH / FRONT GUARD OEM (STOCK)', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Stock', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 268.30, priceAudIncGst: 295.13 },
    { itemId: 'cap-geely-6608512782', partNo: 'GE-6608512782', description: 'GEELY FRONT BUMPER UPR / UPPER FRONT BUMPER BAR OEM', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Special Order', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 364.19, priceAudIncGst: 400.61 },
    { itemId: 'cap-geely-6608443643', partNo: 'GE-6608443643', description: 'GEELY ALLOY WHEEL RIM OEM (EX CHINA NO ETA)', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Ex China', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 565.13, priceAudIncGst: 621.64 },
    { itemId: 'cap-geely-6608021633', partNo: 'GE-6608021633', description: 'GEELY BARRIER ASSY-FRT WHEEL TRIM LH / FRONT WHEEL ARCH LINER OEM', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Special Order', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 140.24, priceAudIncGst: 154.26 },
    { itemId: 'cap-geely-6608130371', partNo: 'GE-6608130371', description: 'GEELY COMBINATION HEADLAMP ASSY-LH F / FRONT LEFT HEADLIGHT OEM', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Special Order', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 1170.64, priceAudIncGst: 1287.70 },
    { itemId: 'cap-geely-6608021625', partNo: 'GE-6608021625', description: 'GEELY TRIM STRIP-FRT BUMPER LWR LH / FRONT BUMPER LOWER MOULDING OEM', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Stock', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 84.93, priceAudIncGst: 93.42 },
    { itemId: 'cap-geely-6608021645', partNo: 'GE-6608021645', description: 'GEELY BRACKET ASSY-FRT BUMPER MOUNTING OEM', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Ex Sydney', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 12.68, priceAudIncGst: 13.95 },
    { itemId: 'cap-geely-8894778050B01', partNo: 'GE-8894778050B01', description: 'GEELY SENSOR-ULTRASONIC BLACK TEXTUR / FRONT PARKING SENSOR OEM', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Ex Melb', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 54.16, priceAudIncGst: 59.58 },
    { itemId: 'cap-geely-6608199592', partNo: 'GE-6608199592', description: 'GEELY EMBLEM-FRT / FRONT GRILLE BADGE OEM', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · Ex Melb', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 25.00, priceAudIncGst: 27.50 },
    { itemId: 'cap-geely-6608400213', partNo: 'GE-6608400213', description: 'GEELY RADAR-SIDE OBSTACLE / ADAS BLIND SPOT RADAR SENSOR OEM', make: 'Geely', model: 'EX5', year: '2025-2026', supplyType: 'OEM', condition: 'New OEM · In Stock', supplier: 'Geely Berwick (Capricorn AU 3806)', priceAudExGst: 465.17, priceAudIncGst: 511.69 },
  ];
  const cheryTiggo4AuParts = [
    { itemId: 'au-chery-407421199386', partNo: '602001372AB', description: 'CHERY TIGGO 4 PRO 2024-2026 FRONT BUMPER BAR ASSY (MELBOURNE VIC)', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · VIC Stock', supplier: 'Victoria Car Wreckers Pty Ltd (VIC)', priceAudExGst: 813.53, priceAudIncGst: 894.88, itemWebUrl: 'https://www.ebay.com.au/itm/407421199386' },
    { itemId: 'au-chery-407421199383', partNo: 'CH-T4P-GUARD-RH', description: 'CHERY TIGGO 4 PRO 2024-2026 RIGHT FRONT GUARD / FENDER RH (MELBOURNE VIC)', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · VIC Stock', supplier: 'Victoria Car Wreckers Pty Ltd (VIC)', priceAudExGst: 355.35, priceAudIncGst: 390.88, itemWebUrl: 'https://www.ebay.com.au/itm/407421199383' },
    { itemId: 'au-chery-407421199361', partNo: 'CH-T4P-GUARD-LH', description: 'CHERY TIGGO 4 PRO 2024-2026 LEFT FRONT GUARD / FENDER LH (MELBOURNE VIC)', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · VIC Stock', supplier: 'Victoria Car Wreckers Pty Ltd (VIC)', priceAudExGst: 355.35, priceAudIncGst: 390.88, itemWebUrl: 'https://www.ebay.com.au/itm/407421199361' },
    { itemId: 'au-chery-366468423832', partNo: 'J68-8402010-DY', description: 'CHERY TIGGO 4 PRO 1ST GEN 06/2024-2026 BONNET / HOOD PANEL OEM', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · AU Stock', supplier: 'Impel Auto Parts (AU)', priceAudExGst: 1200.00, priceAudIncGst: 1320.00, itemWebUrl: 'https://www.ebay.com.au/itm/366468423832' },
    { itemId: 'au-chery-407421199275', partNo: '605000629AA', description: 'CHERY TIGGO 4 PRO 2024-2026 RIGHT LED HEADLIGHT / HEADLAMP RH DRIVER SIDE', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · VIC Stock', supplier: 'Victoria Car Wreckers Pty Ltd (VIC)', priceAudExGst: 609.89, priceAudIncGst: 670.88, itemWebUrl: 'https://www.ebay.com.au/itm/407421199275' },
    { itemId: 'au-chery-407421199400', partNo: '605000628AA', description: 'CHERY TIGGO 4 PRO 2024-2026 LEFT LED HEADLIGHT / HEADLAMP LH', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · VIC Stock', supplier: 'Victoria Car Wreckers Pty Ltd (VIC)', priceAudExGst: 609.89, priceAudIncGst: 670.88, itemWebUrl: 'https://www.ebay.com.au/itm/407421199400' },
    { itemId: 'au-chery-366583573395', partNo: '509001131AA-ZC', description: 'CHERY TIGGO 4 PRO 06/2024-2026 RADIATOR SUPPORT PANEL ASSY OEM', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · AU Stock', supplier: 'Impel Auto Parts (AU)', priceAudExGst: 600.00, priceAudIncGst: 660.00, itemWebUrl: 'https://www.ebay.com.au/itm/366583573395' },
    { itemId: 'au-chery-168916427422', partNo: '602010670AA', description: 'CHERY TIGGO 4 PRO 2024-2026 FRONT RADIATOR GRILLE NEW GENUINE OEM', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'New Genuine OEM · AU Stock', supplier: 'WCP Australia (AU)', priceAudExGst: 768.18, priceAudIncGst: 845.00, itemWebUrl: 'https://www.ebay.com.au/itm/168916427422' },
    { itemId: 'au-chery-168866603403', partNo: 'CH-T4P-ADAS-RADAR', description: 'CHERY TIGGO 4 PRO 06/2024-2026 FRONT ADAS RADAR SENSOR BUMPER MOUNTED', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · AU Stock', supplier: 'Auto Dismantler (AU)', priceAudExGst: 436.00, priceAudIncGst: 479.60, itemWebUrl: 'https://www.ebay.com.au/itm/168866603403' },
    { itemId: 'au-chery-257822936200', partNo: 'J42-1301110AB', description: 'CHERY TIGGO 4 PRO 2024-2026 ENGINE RADIATOR CORE ASSEMBLY OEM', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · AU Stock', supplier: 'PartsHub Australia (AU)', priceAudExGst: 290.91, priceAudIncGst: 320.00, itemWebUrl: 'https://www.ebay.com.au/itm/257822936200' },
    { itemId: 'au-chery-407421199359', partNo: 'CH-T4P-FDOOR-RH', description: 'CHERY TIGGO 4 PRO 2025 RIGHT FRONT DOOR SHELL RH (MELBOURNE VIC)', make: 'Chery', model: 'Tiggo 4 Pro', year: '2024-2026', supplyType: 'OEM', condition: 'Recycled OEM · VIC Stock', supplier: 'Victoria Car Wreckers Pty Ltd (VIC)', priceAudExGst: 711.71, priceAudIncGst: 782.88, itemWebUrl: 'https://www.ebay.com.au/itm/407421199359' },
  ];
  upsertModels('Geely', ['EX5']);
  upsertModels('Chery', ['Tiggo 4 Pro', 'Tiggo 7 Pro', 'Omoda 5', 'Tiggo 8 Pro']);
  const c1 = upsertCatalogItems(geelyBerwickParts, 'capricorn-dealer-quote');
  const c2 = upsertCatalogItems(cheryTiggo4AuParts, 'verified-au-wrecker');
  return c1 + c2;
}

export function isCheckpointDone(stage, cursorKey) {
  const db = getMasterDb();
  const row = db
    .prepare(`SELECT status FROM harvest_checkpoints WHERE stage = ? AND cursor_key = ?`)
    .get(stage, cursorKey);
  return row?.status === 'done';
}

export function saveCheckpoint(stage, cursorKey, itemsSaved = 0, status = 'done') {
  const db = getMasterDb();
  db.prepare(`
    INSERT INTO harvest_checkpoints (stage, cursor_key, status, items_saved, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(stage, cursor_key) DO UPDATE SET
      status = excluded.status,
      items_saved = excluded.items_saved,
      updated_at = excluded.updated_at
  `).run(stage, cursorKey, status, itemsSaved, new Date().toISOString());
}

const MAKE_ALIAS_GROUPS = [
  ['Mercedes-Benz', 'Mercedes Benz', 'Mercedes'],
  ['MG', 'MG Motor', 'MG / SAIC'],
  ['Volkswagen', 'VW'],
  ['GWM', 'Haval', 'GWM / Haval', 'Great Wall'],
  ['BMW', 'BMW M'],
  ['Land Rover', 'Range Rover'],
];

export function getMakeSearchAliases(rawMake) {
  const clean = String(rawMake || '').trim();
  if (!clean) return [];
  const norm = clean.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const grp of MAKE_ALIAS_GROUPS) {
    if (grp.some((g) => g.toLowerCase().replace(/[^a-z0-9]/g, '') === norm)) {
      return Array.from(new Set([clean, ...grp]));
    }
  }
  return [clean];
}

export function listMakes() {
  const db = getMasterDb();
  return db
    .prepare(`SELECT make, models_synced FROM vehicle_makes ORDER BY make ASC`)
    .all();
}

export function listModelsByMake(make) {
  const db = getMasterDb();
  const aliases = getMakeSearchAliases(make);
  if (aliases.length === 0) return [];
  const placeholders = aliases.map(() => 'lower(?)').join(', ');
  return db
    .prepare(`SELECT DISTINCT model FROM vehicle_models WHERE lower(make) IN (${placeholders}) ORDER BY model ASC`)
    .all(...aliases)
    .map((r) => r.model);
}

export function searchLocalCatalog({ q = '', make = '', model = '', limit = 40 }) {
  const db = getMasterDb();
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 40));
  const normQ = String(q || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const likeQ = `%${String(q || '').trim()}%`;

  const clauses = [];
  const params = [];

  if (q.trim()) {
    clauses.push(`(normalized_part_no LIKE ? OR part_no LIKE ? OR description LIKE ?)`);
    params.push(`%${normQ}%`, likeQ, likeQ);
  }
  if (make.trim()) {
    const aliases = getMakeSearchAliases(make);
    const placeholders = aliases.map(() => 'lower(?)').join(', ');
    clauses.push(`lower(make) IN (${placeholders})`);
    params.push(...aliases);
  }
  if (model.trim()) {
    clauses.push(`lower(model) LIKE lower(?)`);
    params.push(`%${model.trim()}%`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const sql = `
    SELECT * FROM oem_parts_catalog
    ${where}
    ORDER BY
      CASE WHEN normalized_part_no = ? THEN 0 ELSE 1 END,
      CASE supply_type WHEN 'OEM' THEN 0 WHEN 'Aftermarket' THEN 1 ELSE 2 END,
      price_ex_gst_cents ASC
    LIMIT ?
  `;
  const rows = db.prepare(sql).all(...params, normQ, safeLimit);

  return rows.map((r) => ({
    itemId: r.item_id,
    partNo: r.part_no,
    description: r.description,
    make: r.make || 'AU Master DB',
    model: r.model || '',
    year: r.year || '',
    supplyType: r.supply_type,
    condition: r.condition,
    supplier: r.supplier,
    priceAudExGst: Number((r.price_ex_gst_cents / 100).toFixed(2)),
    priceAudIncGst: Number((r.price_inc_gst_cents / 100).toFixed(2)),
    inStock: true,
    itemWebUrl: r.item_url,
    imageUrl: r.image_url,
    source: 'sqlite-master-db',
  }));
}

export function getMasterStats() {
  const db = getMasterDb();
  const makesCount = db.prepare(`SELECT COUNT(*) AS c FROM vehicle_makes`).get().c;
  const makesSynced = db.prepare(`SELECT COUNT(*) AS c FROM vehicle_makes WHERE models_synced = 1`).get().c;
  const modelsCount = db.prepare(`SELECT COUNT(*) AS c FROM vehicle_models`).get().c;
  const partsCount = db.prepare(`SELECT COUNT(*) AS c FROM oem_parts_catalog`).get().c;
  const checkpointsCount = db.prepare(`SELECT COUNT(*) AS c FROM harvest_checkpoints WHERE status = 'done'`).get().c;
  return {
    dbPath: DB_PATH,
    makesCount,
    makesSynced,
    modelsCount,
    partsCount,
    checkpointsCount,
  };
}

// ── Multi-Device Cloud Sync (Saved Quotes & Workshop ABN Profile) ───────────

export function getWorkspaceSync(ownerKey) {
  const cleanKey = String(ownerKey || '').trim();
  if (!cleanKey) return { profile: null, estimates: [], syncedAt: new Date().toISOString() };
  const db = getMasterDb();
  const profRow = db
    .prepare(`SELECT profile_json, updated_at FROM workspace_profiles WHERE owner_key = ?`)
    .get(cleanKey);
  let profile = null;
  if (profRow?.profile_json) {
    try {
      profile = JSON.parse(profRow.profile_json);
    } catch {
      profile = null;
    }
  }
  const quoteRows = db
    .prepare(`SELECT quote_json FROM workspace_quotes WHERE owner_key = ? ORDER BY updated_at DESC LIMIT 60`)
    .all(cleanKey);
  const estimates = [];
  for (const r of quoteRows) {
    try {
      const parsed = JSON.parse(r.quote_json);
      if (parsed && parsed.id && parsed.header) estimates.push(parsed);
    } catch {
      // Skip malformed row
    }
  }
  return {
    profile,
    estimates,
    syncedAt: new Date().toISOString(),
  };
}

export function saveWorkspaceSync(ownerKey, { profile = null, estimates = [], deletedIds = [] } = {}) {
  const cleanKey = String(ownerKey || '').trim();
  if (!cleanKey) return { ok: false, savedQuotes: 0 };
  const db = getMasterDb();
  const now = new Date().toISOString();
  let savedQuotes = 0;

  db.exec('BEGIN');
  try {
    if (profile && typeof profile === 'object') {
      db.prepare(`
        INSERT INTO workspace_profiles (owner_key, profile_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(owner_key) DO UPDATE SET
          profile_json = excluded.profile_json,
          updated_at = excluded.updated_at
      `).run(cleanKey, JSON.stringify(profile), now);
    }

    if (Array.isArray(deletedIds) && deletedIds.length > 0) {
      const delStmt = db.prepare(`DELETE FROM workspace_quotes WHERE owner_key = ? AND quote_id = ?`);
      for (const did of deletedIds.slice(0, 50)) {
        const cleanId = String(did || '').trim();
        if (cleanId) delStmt.run(cleanKey, cleanId);
      }
    }

    if (Array.isArray(estimates) && estimates.length > 0) {
      const upsertStmt = db.prepare(`
        INSERT INTO workspace_quotes (owner_key, quote_id, estimate_no, vehicle, quote_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_key, quote_id) DO UPDATE SET
          estimate_no = excluded.estimate_no,
          vehicle = excluded.vehicle,
          quote_json = excluded.quote_json,
          updated_at = excluded.updated_at
        WHERE excluded.updated_at >= workspace_quotes.updated_at
      `);
      for (const est of estimates.slice(0, 60)) {
        if (!est || !est.id || !est.header) continue;
        const estUpd = String(est.updatedAt || now);
        // Strip massive base64 photo blobs only if serialized quote exceeds 2.5MB to keep SQLite snappy
        let rawJson = JSON.stringify(est);
        if (rawJson.length > 2_500_000 && Array.isArray(est.photos)) {
          const compact = {
            ...est,
            photos: est.photos.map((ph) => ({
              ...ph,
              dataUrl: String(ph.dataUrl || '').length > 250_000 ? '' : ph.dataUrl,
            })),
          };
          rawJson = JSON.stringify(compact);
        }
        upsertStmt.run(
          cleanKey,
          String(est.id),
          String(est.header.estimateNo || ''),
          String(est.header.vehicle || `${est.header.year || ''} ${est.header.make || ''} ${est.header.model || ''}`).trim(),
          rawJson,
          estUpd
        );
        savedQuotes++;
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { ok: true, savedQuotes, syncedAt: now };
}

// ── Mobile QR Yard Capture Sessions (30-min TTL, max 8 photos) ──────────────

export function createYardCaptureSession(ownerKey, vehicleLabel = '') {
  const cleanKey = String(ownerKey || '').trim();
  if (!cleanKey) throw new Error('Owner key required');
  const db = getMasterDb();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  const token = crypto.randomBytes(16).toString('hex');

  // Opportunistic cleanup of expired sessions
  db.prepare(`DELETE FROM yard_capture_photos WHERE token IN (SELECT token FROM yard_capture_sessions WHERE expires_at < ?)`).run(now.toISOString());
  db.prepare(`DELETE FROM yard_capture_sessions WHERE expires_at < ?`).run(now.toISOString());

  db.prepare(`
    INSERT INTO yard_capture_sessions (token, owner_key, vehicle_label, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(token, cleanKey, String(vehicleLabel || 'Workshop Yard Vehicle').trim().slice(0, 120), expiresAt, now.toISOString());

  return { token, expiresAt, maxPhotos: 8 };
}

export function getYardCaptureSessionInfo(token) {
  const cleanTok = String(token || '').trim().toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(cleanTok)) return null;
  const db = getMasterDb();
  const row = db
    .prepare(`SELECT token, vehicle_label, expires_at FROM yard_capture_sessions WHERE token = ?`)
    .get(cleanTok);
  if (!row || row.expires_at < new Date().toISOString()) return null;
  const cnt = db.prepare(`SELECT COUNT(*) AS c FROM yard_capture_photos WHERE token = ?`).get(cleanTok).c;
  return {
    token: row.token,
    vehicleLabel: row.vehicle_label,
    expiresAt: row.expires_at,
    photoCount: cnt,
    maxPhotos: 8,
  };
}

export function addYardCapturePhoto(token, { zone = 'Auto-Detect (AI)', fileName = 'yard-photo.jpg', dataUrl = '' } = {}) {
  const info = getYardCaptureSessionInfo(token);
  if (!info) return { ok: false, status: 404, error: 'QR capture session expired or invalid. Generate a fresh QR on desktop.' };
  if (info.photoCount >= info.maxPhotos) {
    return { ok: false, status: 429, error: 'Maximum 8 yard photos reached for this session.' };
  }
  const cleanUrl = String(dataUrl || '').trim();
  if (!cleanUrl.startsWith('data:image/') || cleanUrl.length < 120) {
    return { ok: false, status: 400, error: 'Invalid image payload.' };
  }
  if (cleanUrl.length > 3_500_000) {
    return { ok: false, status: 413, error: 'Photo too large after compression.' };
  }
  const db = getMasterDb();
  const now = new Date().toISOString();
  const cleanZone = String(zone || 'Auto-Detect (AI)').trim().slice(0, 40);
  const cleanName = String(fileName || 'yard-photo.jpg').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const res = db
    .prepare(`
      INSERT INTO yard_capture_photos (token, zone, file_name, data_url, delivered, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `)
    .run(info.token, cleanZone, cleanName, cleanUrl, now);

  return {
    ok: true,
    id: Number(res.lastInsertRowid),
    photoCount: info.photoCount + 1,
    maxPhotos: info.maxPhotos,
  };
}

export function pollYardCapturePhotos(token, ownerKey) {
  const cleanTok = String(token || '').trim().toLowerCase();
  const cleanOwner = String(ownerKey || '').trim();
  if (!/^[a-f0-9]{32}$/.test(cleanTok) || !cleanOwner) return { ok: false, photos: [] };
  const db = getMasterDb();
  const sess = db
    .prepare(`SELECT token, owner_key, expires_at FROM yard_capture_sessions WHERE token = ?`)
    .get(cleanTok);
  if (!sess || sess.owner_key !== cleanOwner) {
    return { ok: false, expired: true, photos: [] };
  }
  const expired = sess.expires_at < new Date().toISOString();
  const rows = db
    .prepare(`SELECT id, zone, file_name, data_url, created_at FROM yard_capture_photos WHERE token = ? AND delivered = 0 ORDER BY id ASC LIMIT 8`)
    .all(cleanTok);

  if (rows.length > 0) {
    const mark = db.prepare(`UPDATE yard_capture_photos SET delivered = 1 WHERE id = ?`);
    for (const r of rows) mark.run(r.id);
  }

  return {
    ok: true,
    expired,
    photos: rows.map((r) => ({
      id: r.id,
      zone: r.zone,
      fileName: r.file_name,
      dataUrl: r.data_url,
      capturedAt: r.created_at,
    })),
  };
}

// ── Per-Workshop Isolated Self-Learning Engine (100% APP-Compliant) ─────────
// Strictly scoped by `owner_key` — one workshop's Capricorn prices or assessor
// corrections NEVER leak to any other customer account.

export function learnPrivateWorkshopParts(ownerKey, parts = [], sourceKind = 'workshop-edit') {
  const cleanOwner = String(ownerKey || '').trim();
  if (!cleanOwner || !Array.isArray(parts) || parts.length === 0) return 0;
  const db = getMasterDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO private_workshop_parts (
      owner_key, normalized_part_no, part_no, description, make, model,
      supply_type, supplier, unit_price_ex_gst_cents, list_rrp_ex_gst_cents,
      source_kind, uses_count, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(owner_key, normalized_part_no) DO UPDATE SET
      part_no = excluded.part_no,
      description = CASE WHEN length(excluded.description) >= length(private_workshop_parts.description) THEN excluded.description ELSE private_workshop_parts.description END,
      make = CASE WHEN excluded.make != '' THEN excluded.make ELSE private_workshop_parts.make END,
      model = CASE WHEN excluded.model != '' THEN excluded.model ELSE private_workshop_parts.model END,
      supply_type = excluded.supply_type,
      supplier = CASE WHEN excluded.supplier != '' THEN excluded.supplier ELSE private_workshop_parts.supplier END,
      unit_price_ex_gst_cents = excluded.unit_price_ex_gst_cents,
      list_rrp_ex_gst_cents = CASE WHEN excluded.list_rrp_ex_gst_cents > 0 THEN excluded.list_rrp_ex_gst_cents ELSE private_workshop_parts.list_rrp_ex_gst_cents END,
      source_kind = excluded.source_kind,
      uses_count = private_workshop_parts.uses_count + 1,
      updated_at = excluded.updated_at
  `);

  let learned = 0;
  db.exec('BEGIN');
  try {
    for (const p of parts.slice(0, 100)) {
      if (!p) continue;
      const partNo = String(p.partNo || '').trim().toUpperCase();
      const norm = partNo.replace(/[^A-Z0-9]/g, '');
      if (!norm || norm.length < 4 || norm === 'STOCK' || norm.startsWith('OEMFR') || norm.startsWith('OEMRR')) {
        continue;
      }
      const priceCents = Number.isFinite(Number(p.unitPriceCents))
        ? Math.round(Number(p.unitPriceCents))
        : Math.round(Number(p.priceAudExGst || 0) * 100);
      if (priceCents <= 0) continue;

      const listCents = Number.isFinite(Number(p.listRrpCents))
        ? Math.round(Number(p.listRrpCents))
        : Math.round(Number(p.listRrpAudExGst || 0) * 100);
      const desc = String(p.description || '').trim();
      if (!desc) continue;

      stmt.run(
        cleanOwner,
        norm,
        partNo,
        desc.slice(0, 220),
        String(p.make || '').trim().slice(0, 60),
        String(p.model || '').trim().slice(0, 80),
        String(p.supplyType || 'OEM').trim().slice(0, 32),
        String(p.supplier || 'Private Workshop Pricebook').trim().slice(0, 120),
        priceCents,
        Math.max(0, listCents),
        String(sourceKind || 'workshop-edit').slice(0, 40),
        now
      );
      learned++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return learned;
}

export function searchPrivateWorkshopParts(ownerKey, { q = '', make = '', model = '', limit = 20 } = {}) {
  const cleanOwner = String(ownerKey || '').trim();
  if (!cleanOwner) return [];
  const db = getMasterDb();
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  const normQ = String(q || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const likeQ = `%${String(q || '').trim()}%`;

  const clauses = [`owner_key = ?`];
  const params = [cleanOwner];

  if (q.trim()) {
    clauses.push(`(normalized_part_no LIKE ? OR part_no LIKE ? OR description LIKE ?)`);
    params.push(`%${normQ}%`, likeQ, likeQ);
  }
  if (make.trim()) {
    const aliases = getMakeSearchAliases(make);
    const placeholders = aliases.map(() => 'lower(?)').join(', ');
    clauses.push(`(lower(make) IN (${placeholders}) OR make = '')`);
    params.push(...aliases);
  }
  if (model.trim()) {
    clauses.push(`(lower(model) LIKE lower(?) OR model = '')`);
    params.push(`%${model.trim()}%`);
  }

  const rows = db
    .prepare(`
      SELECT * FROM private_workshop_parts
      WHERE ${clauses.join(' AND ')}
      ORDER BY uses_count DESC, updated_at DESC
      LIMIT ?
    `)
    .all(...params, safeLimit);

  return rows.map((r) => ({
    itemId: `priv-${r.normalized_part_no}`,
    partNo: r.part_no,
    description: r.description,
    make: r.make || make || 'Private Workshop',
    model: r.model || model || '',
    year: '',
    supplyType: r.supply_type || 'OEM',
    condition: 'Private Workshop Memory',
    supplier: `${r.supplier || 'Workshop Pricebook'} [Your Workshop Memory]`,
    priceAudExGst: Number((r.unit_price_ex_gst_cents / 100).toFixed(2)),
    priceAudIncGst: Number(((r.unit_price_ex_gst_cents * 1.1) / 100).toFixed(2)),
    listRrpAudExGst: r.list_rrp_ex_gst_cents ? Number((r.list_rrp_ex_gst_cents / 100).toFixed(2)) : 0,
    inStock: true,
    itemWebUrl: '',
    imageUrl: '',
    source: 'private-workshop-memory',
    isPrivateMemory: true,
    usesCount: r.uses_count,
  }));
}

export function recordAssessorPanelFeedback(ownerKey, panels = []) {
  const cleanOwner = String(ownerKey || '').trim();
  if (!cleanOwner || !Array.isArray(panels) || panels.length === 0) return { ok: false, updated: 0 };
  const db = getMasterDb();
  const now = new Date().toISOString();
  let updated = 0;

  db.exec('BEGIN');
  try {
    for (const p of panels.slice(0, 20)) {
      const code = String(p?.code || '').trim().toUpperCase();
      if (!code) continue;
      const selected = Boolean(p.selected);
      const actionCode = Number(p.actionCode || 0);
      const actionLabel = String(p.action || '').trim().slice(0, 48);
      const isReplace = actionCode >= 3 || /replace/i.test(actionLabel);
      const isRepair = !isReplace && (actionCode === 1 || actionCode === 2 || /repair|blend/i.test(actionLabel));

      const existing = db
        .prepare(`SELECT * FROM assessor_panel_priors WHERE owner_key = ? AND panel_code = ?`)
        .get(cleanOwner, code);

      const repVotes = (existing?.replace_votes || 0) + (selected && isReplace ? 1 : 0);
      const rprVotes = (existing?.repair_votes || 0) + (selected && isRepair ? 1 : 0);
      const selVotes = (existing?.select_votes || 0) + (selected ? 1 : 0);
      const deselVotes = (existing?.deselect_votes || 0) + (!selected ? 1 : 0);
      const samples = (existing?.samples_count || 0) + 1;

      const rrRatio = Number(p.rrRatioBps || 10000);
      const clampedRr = Math.max(6000, Math.min(18000, Math.round(rrRatio)));
      const prevRr = existing?.ema_rr_mult_bps || 10000;
      const nextRr = existing ? Math.round(prevRr * 0.7 + clampedRr * 0.3) : clampedRr;

      const prefAction =
        repVotes > rprVotes
          ? actionLabel && isReplace
            ? actionLabel
            : existing?.preferred_action || 'Replace + Paint'
          : rprVotes > repVotes
            ? actionLabel && isRepair
              ? actionLabel
              : existing?.preferred_action || 'Panel Repair + Paint'
            : actionLabel || existing?.preferred_action || '';

      db.prepare(`
        INSERT INTO assessor_panel_priors (
          owner_key, panel_code, replace_votes, repair_votes, deselect_votes, select_votes,
          preferred_action, ema_rr_mult_bps, ema_repair_mult_bps, samples_count, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 10000, ?, ?)
        ON CONFLICT(owner_key, panel_code) DO UPDATE SET
          replace_votes = excluded.replace_votes,
          repair_votes = excluded.repair_votes,
          deselect_votes = excluded.deselect_votes,
          select_votes = excluded.select_votes,
          preferred_action = excluded.preferred_action,
          ema_rr_mult_bps = excluded.ema_rr_mult_bps,
          samples_count = excluded.samples_count,
          updated_at = excluded.updated_at
      `).run(cleanOwner, code, repVotes, rprVotes, deselVotes, selVotes, prefAction, nextRr, samples, now);
      updated++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { ok: true, updated };
}

export function getAssessorLearningProfile(ownerKey) {
  const cleanOwner = String(ownerKey || '').trim();
  if (!cleanOwner) return { privatePartsCount: 0, panelPriors: {}, totalSamples: 0 };
  const db = getMasterDb();
  const privatePartsCount = db
    .prepare(`SELECT COUNT(*) AS c FROM private_workshop_parts WHERE owner_key = ?`)
    .get(cleanOwner).c;
  const rows = db
    .prepare(`SELECT * FROM assessor_panel_priors WHERE owner_key = ? ORDER BY samples_count DESC`)
    .all(cleanOwner);
  const panelPriors = {};
  let totalSamples = 0;
  for (const r of rows) {
    totalSamples += r.samples_count;
    panelPriors[r.panel_code] = {
      panelCode: r.panel_code,
      replaceVotes: r.replace_votes,
      repairVotes: r.repair_votes,
      selectVotes: r.select_votes,
      deselectVotes: r.deselect_votes,
      preferredAction: r.preferred_action,
      emaRrMultBps: r.ema_rr_mult_bps,
      samplesCount: r.samples_count,
      updatedAt: r.updated_at,
    };
  }
  return {
    privatePartsCount,
    panelPriors,
    totalSamples,
  };
}

export function resetAssessorLearningProfile(ownerKey) {
  const cleanOwner = String(ownerKey || '').trim();
  if (!cleanOwner) return { ok: false };
  const db = getMasterDb();
  db.exec('BEGIN');
  try {
    db.prepare(`DELETE FROM private_workshop_parts WHERE owner_key = ?`).run(cleanOwner);
    db.prepare(`DELETE FROM assessor_panel_priors WHERE owner_key = ?`).run(cleanOwner);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { ok: true, privatePartsCount: 0, panelPriors: {}, totalSamples: 0 };
}

export function savePartnerFeedback({
  ownerKey,
  licenseId = '',
  tier = '',
  clientName = '',
  email = '',
  resellerCode = '',
  rating = 0,
  verdict = 'needs_tweaks',
  missingFeatures = '',
  message = '',
}) {
  const db = getMasterDb();
  const cleanVerdict = ['ready', 'needs_tweaks', 'not_ready'].includes(String(verdict || ''))
    ? String(verdict)
    : 'needs_tweaks';
  const cleanRating = Math.max(0, Math.min(5, Math.round(Number(rating || 0))));
  const cleanMsg = String(message || '').trim().slice(0, 4000);
  const cleanMissing = String(missingFeatures || '').trim().slice(0, 1500);
  const now = new Date().toISOString();

  const info = db
    .prepare(`
      INSERT INTO partner_feedback (
        owner_key, license_id, tier, client_name, email, reseller_code,
        rating, verdict, missing_features, message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      String(ownerKey || '').trim(),
      String(licenseId || '').trim().slice(0, 64),
      String(tier || '').trim().toUpperCase().slice(0, 24),
      String(clientName || '').trim().slice(0, 120),
      String(email || '').trim().slice(0, 160),
      String(resellerCode || '').trim().toUpperCase().slice(0, 40),
      cleanRating,
      cleanVerdict,
      cleanMissing,
      cleanMsg,
      now
    );

  return {
    id: Number(info.lastInsertRowid),
    ownerKey: String(ownerKey || '').trim(),
    licenseId: String(licenseId || '').trim(),
    tier: String(tier || '').trim().toUpperCase(),
    clientName: String(clientName || '').trim(),
    email: String(email || '').trim(),
    resellerCode: String(resellerCode || '').trim().toUpperCase(),
    rating: cleanRating,
    verdict: cleanVerdict,
    missingFeatures: cleanMissing,
    message: cleanMsg,
    createdAt: now,
  };
}

export function listPartnerFeedback(limit = 100) {
  const db = getMasterDb();
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
  return db
    .prepare(`SELECT * FROM partner_feedback ORDER BY id DESC LIMIT ?`)
    .all(safeLimit)
    .map((r) => ({
      id: r.id,
      ownerKey: r.owner_key,
      licenseId: r.license_id,
      tier: r.tier,
      clientName: r.client_name,
      email: r.email,
      resellerCode: r.reseller_code,
      rating: r.rating,
      verdict: r.verdict,
      missingFeatures: r.missing_features,
      message: r.message,
      createdAt: r.created_at,
    }));
}
