#!/usr/bin/env node
/**
 * AutoQuote AU — Staged, Rate-Limit-Safe Australian Vehicle & OEM Parts Harvester
 *
 * Pulls official EBAY_AU Taxonomy (Master Vehicle List: Make -> Model) and
 * compatible Australian crash-repair parts (OEM / Aftermarket / Recycled) in small,
 * resumable batches with polite pacing + HTTP 429 exponential backoff.
 *
 * Usage:
 *   node server/harvester.mjs --stage=status
 *   node server/harvester.mjs --stage=makes --delay-ms=350
 *   node server/harvester.mjs --stage=models-all --max-requests=25 --delay-ms=400
 *   node server/harvester.mjs --stage=au-crash-parts --max-requests=20 --delay-ms=500
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getMasterDb,
  getMasterStats,
  isCheckpointDone,
  listMakes,
  saveCheckpoint,
  upsertCatalogItems,
  upsertMakes,
  upsertModels,
} from './db.mjs';
import { extractRealOemFromTitle, isSyntheticPartTag } from './vision-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnv(ENV_PATH);

const APP_ID = process.env.EBAY_PRD_APP_ID || '';
const CERT_ID = process.env.EBAY_PRD_CERT_ID || '';
const EBAY_TOKEN_URL = 'https://api.ebay.com/identity/v1/oauth2/token';
const EBAY_TAXONOMY_BASE = 'https://api.ebay.com/commerce/taxonomy/v1/category_tree/15';
const EBAY_BROWSE_URL = 'https://api.ebay.com/buy/browse/v1/item_summary/search';

const TOP_20_AU_MAKES = [
  'Toyota', 'Mitsubishi', 'Mazda', 'Ford', 'Hyundai',
  'Kia', 'Nissan', 'Subaru', 'Holden', 'Honda',
  'Volkswagen', 'Isuzu', 'Suzuki', 'BMW', 'Mercedes-Benz',
  'Audi', 'MG', 'GWM', 'BYD', 'Tesla',
];

const MITSUBISHI_PRIORITY_OEMS = [
  '6410F220', '85010W001P', '8336A153', '8337A138',
  '8651A253WB', '8651A251WB', '8781A163', '8331A179',
  '8331A180', '5257A967', '5801C324', '5817A265WB',
  '6400J827', '8301D149', '8301D150', '5900A722',
];

const MITSUBISHI_PRIORITY_VEHICLES = [
  { make: 'Mitsubishi', model: 'Outlander', year: '2018' },
  { make: 'Mitsubishi', model: 'Outlander', year: '2020' },
  { make: 'Mitsubishi', model: 'Outlander', year: '2021' },
  { make: 'Mitsubishi', model: 'Outlander', year: '2022' },
  { make: 'Mitsubishi', model: 'Triton', year: '2020' },
  { make: 'Mitsubishi', model: 'Triton', year: '2022' },
  { make: 'Mitsubishi', model: 'ASX', year: '2020' },
  { make: 'Mitsubishi', model: 'Eclipse Cross', year: '2020' },
  { make: 'Mitsubishi', model: 'Pajero Sport', year: '2020' },
];

const AU_TOP30_VEHICLES = [
  // Toyota AU fleet
  { make: 'Toyota', model: 'Camry', year: '2020' },
  { make: 'Toyota', model: 'LandCruiser Prado', year: '2020' },
  { make: 'Toyota', model: 'Kluger', year: '2020' },
  { make: 'Toyota', model: 'Yaris', year: '2020' },
  { make: 'Toyota', model: 'C-HR', year: '2020' },
  // Mazda & Nissan AU fleet
  { make: 'Mazda', model: '3', year: '2020' },
  { make: 'Mazda', model: 'BT-50', year: '2021' },
  { make: 'Mazda', model: 'CX-30', year: '2021' },
  { make: 'Mazda', model: 'CX-3', year: '2020' },
  { make: 'Nissan', model: 'Navara', year: '2020' },
  { make: 'Nissan', model: 'X-Trail', year: '2020' },
  { make: 'Nissan', model: 'Qashqai', year: '2020' },
  // Hyundai & Kia AU fleet
  { make: 'Hyundai', model: 'Kona', year: '2020' },
  { make: 'Hyundai', model: 'Santa Fe', year: '2020' },
  { make: 'Kia', model: 'Cerato', year: '2020' },
  { make: 'Kia', model: 'Seltos', year: '2021' },
  { make: 'Kia', model: 'Carnival', year: '2021' },
  // Ford & Holden AU fleet
  { make: 'Ford', model: 'Everest', year: '2020' },
  { make: 'Holden', model: 'Commodore', year: '2016' },
  { make: 'Holden', model: 'Colorado', year: '2019' },
  // VW, Honda, Suzuki, Subaru
  { make: 'Volkswagen', model: 'Golf', year: '2020' },
  { make: 'Volkswagen', model: 'Tiguan', year: '2020' },
  { make: 'Volkswagen', model: 'Amarok', year: '2020' },
  { make: 'Honda', model: 'CR-V', year: '2020' },
  { make: 'Honda', model: 'Civic', year: '2020' },
  { make: 'Suzuki', model: 'Swift', year: '2020' },
  { make: 'Subaru', model: 'Outback', year: '2020' },
  // Melbourne New Wave EV & Euro
  { make: 'MG', model: 'ZS', year: '2021' },
  { make: 'Tesla', model: 'Model 3', year: '2022' },
  { make: 'BMW', model: 'X3', year: '2020' },
  { make: 'Mercedes Benz', model: 'C-Class', year: '2019' },
];

const POPULAR_AU_VEHICLES = [
  { make: 'Mitsubishi', model: 'Outlander', year: '2019' },
  { make: 'Toyota', model: 'Hilux', year: '2021' },
  { make: 'Toyota', model: 'RAV4', year: '2021' },
  { make: 'Toyota', model: 'Corolla', year: '2020' },
  { make: 'Ford', model: 'Ranger', year: '2022' },
  { make: 'Mazda', model: 'CX-5', year: '2020' },
  { make: 'Hyundai', model: 'i30', year: '2020' },
  { make: 'Hyundai', model: 'Tucson', year: '2021' },
  { make: 'Mitsubishi', model: 'Triton', year: '2020' },
  { make: 'Subaru', model: 'Forester', year: '2020' },
  { make: 'Kia', model: 'Sportage', year: '2021' },
  { make: 'Isuzu', model: 'D-Max', year: '2021' },
];

const CRASH_PART_KEYWORDS = [
  'front bumper',
  'rear bumper',
  'headlamp',
  'tail lamp',
  'tailgate',
  'bonnet',
  'front guard',
  'grille',
  'door mirror',
  'parking sensor',
  'reverse camera',
];

const KNOWN_AU_OEM_SELLERS = new Set([
  'suttonsparts', 'snparts14', 'sheppartonautomotivegroup',
  'australianonlinecarparts', 'genuineedge',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv) {
  const opts = {
    stage: 'status',
    delayMs: 400,
    maxRequests: 30,
  };
  for (const arg of argv) {
    if (arg.startsWith('--stage=')) opts.stage = arg.slice(8);
    else if (arg.startsWith('--delay-ms=')) opts.delayMs = Math.max(200, Number(arg.slice(11)) || 400);
    else if (arg.startsWith('--max-requests=')) opts.maxRequests = Math.max(1, Number(arg.slice(15)) || 30);
  }
  return opts;
}

let cachedToken = { token: '', expiresAt: 0 };

async function getAccessToken() {
  const now = Date.now();
  if (cachedToken.token && now < cachedToken.expiresAt - 60_000) return cachedToken.token;
  if (!APP_ID || !CERT_ID) throw new Error('Missing EBAY_PRD_APP_ID / EBAY_PRD_CERT_ID in .env');
  const basic = Buffer.from(`${APP_ID}:${CERT_ID}`).toString('base64');
  const resp = await fetch(EBAY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
  });
  if (!resp.ok) throw new Error(`OAuth HTTP ${resp.status}`);
  const data = await resp.json();
  cachedToken = { token: data.access_token, expiresAt: now + (Number(data.expires_in) || 7200) * 1000 };
  return cachedToken.token;
}

async function safeEbayGet(url, attempt = 1) {
  const token = await getAccessToken();
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      'X-EBAY-C-MARKETPLACE-ID': 'EBAY_AU',
      Accept: 'application/json',
    },
  });

  if (resp.status === 429 || resp.status === 503) {
    if (attempt >= 3) {
      throw new Error(`RATE_LIMITED (HTTP ${resp.status}) — stopping cleanly to protect quota`);
    }
    const backoff = 2000 * attempt;
    console.warn(`[Harvester] HTTP ${resp.status}, backing off ${backoff}ms...`);
    await sleep(backoff);
    return safeEbayGet(url, attempt + 1);
  }
  if (resp.status === 204) {
    return {};
  }
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`HTTP ${resp.status}: ${txt.slice(0, 180)}`);
  }
  const text = await resp.text();
  return text.trim() ? JSON.parse(text) : {};
}

function classifySupplyType(title, condition, seller) {
  const t = String(title || '').toUpperCase();
  const c = String(condition || '').toUpperCase();
  const s = String(seller || '').toLowerCase();
  if (c.includes('USED') || c.includes('PRE-OWNED') || t.includes('WRECK') || t.includes('USED')) {
    return 'Recycled';
  }
  if (t.includes('GENUINE') || t.includes('OEM') || KNOWN_AU_OEM_SELLERS.has(s)) {
    return 'OEM';
  }
  return 'Aftermarket';
}

function extractPartNo(title) {
  return extractRealOemFromTitle(title);
}

async function runStageMakes(opts) {
  let requests = 0;
  if (!isCheckpointDone('makes', 'ALL_MAKES')) {
    const url = `${EBAY_TAXONOMY_BASE}/get_compatibility_property_values?category_id=6030&compatibility_property=Make`;
    const data = await safeEbayGet(url);
    requests++;
    const values = (data.compatibilityPropertyValues || []).map((v) => v.value).filter(Boolean);
    upsertMakes(values);
    saveCheckpoint('makes', 'ALL_MAKES', values.length);
    console.log(`[Stage makes] Saved ${values.length} official EBAY_AU vehicle makes.`);
    await sleep(opts.delayMs);
  } else {
    console.log('[Stage makes] ALL_MAKES already checkpointed — skipping.');
  }

  for (const make of TOP_20_AU_MAKES) {
    if (requests >= opts.maxRequests) break;
    if (isCheckpointDone('models', make)) continue;
    const url = `${EBAY_TAXONOMY_BASE}/get_compatibility_property_values?category_id=6030&compatibility_property=Model&filter=Make:${encodeURIComponent(make)}`;
    try {
      const data = await safeEbayGet(url);
      requests++;
      const models = (data.compatibilityPropertyValues || []).map((v) => v.value).filter(Boolean);
      upsertModels(make, models);
      saveCheckpoint('models', make, models.length);
      console.log(`[Stage makes] ${make}: ${models.length} models saved (req ${requests}/${opts.maxRequests})`);
    } catch (err) {
      console.warn(`[Stage makes] ${make} skipped: ${err.message}`);
      if (String(err.message).includes('RATE_LIMITED')) break;
    }
    await sleep(opts.delayMs);
  }
}

async function runStageModelsAll(opts) {
  let requests = 0;
  const allMakes = listMakes().filter((m) => !m.models_synced);
  console.log(`[Stage models-all] Pending makes without models: ${allMakes.length}`);

  for (const row of allMakes) {
    if (requests >= opts.maxRequests) break;
    if (isCheckpointDone('models', row.make)) continue;
    const url = `${EBAY_TAXONOMY_BASE}/get_compatibility_property_values?category_id=6030&compatibility_property=Model&filter=Make:${encodeURIComponent(row.make)}`;
    try {
      const data = await safeEbayGet(url);
      requests++;
      const models = (data.compatibilityPropertyValues || []).map((v) => v.value).filter(Boolean);
      upsertModels(row.make, models);
      saveCheckpoint('models', row.make, models.length);
      console.log(`[Stage models-all] ${row.make}: ${models.length} models (req ${requests}/${opts.maxRequests})`);
    } catch (err) {
      console.warn(`[Stage models-all] ${row.make} error: ${err.message}`);
      if (String(err.message).includes('RATE_LIMITED')) break;
    }
    await sleep(opts.delayMs);
  }
}

async function runStageMitsubishiPriority(opts) {
  let requests = 0;
  let totalSaved = 0;

  // 1. Exact Estimate #107 + Outlander OEM Part Numbers first
  for (const oem of MITSUBISHI_PRIORITY_OEMS) {
    if (requests >= opts.maxRequests) break;
    const cursor = `OEM|${oem}`;
    if (isCheckpointDone('mitsubishi-priority', cursor)) continue;

    const url = new URL(EBAY_BROWSE_URL);
    url.searchParams.set('q', oem);
    url.searchParams.set('category_ids', '6030');
    url.searchParams.set('limit', '15');
    url.searchParams.set('filter', 'priceCurrency:AUD,itemLocationCountry:AU');

    try {
      const data = await safeEbayGet(url.toString());
      requests++;
      const summaries = Array.isArray(data.itemSummaries) ? data.itemSummaries : [];
      const normalized = summaries
        .filter((it) => it?.price?.value && Number(it.price.value) > 10)
        .map((it) => {
          const incCents = Math.round(Number(it.price.value) * 100);
          const exCents = incCents - Math.floor((incCents + 5) / 11);
          const seller = it.seller?.username || 'eBay AU Seller';
          const loc = it.itemLocation?.postalCode
            ? `${it.itemLocation.country || 'AU'} ${it.itemLocation.postalCode}`
            : 'AU';
          return {
            itemId: it.itemId,
            partNo: oem,
            description: String(it.title || '').trim(),
            make: 'Mitsubishi',
            model: 'Outlander ZL/ZM',
            year: '2018-2023',
            supplyType: classifySupplyType(it.title, it.condition, seller),
            condition: it.condition || '',
            supplier: `${seller} (${loc})`,
            priceAudExGst: Number((exCents / 100).toFixed(2)),
            priceAudIncGst: Number((incCents / 100).toFixed(2)),
            itemWebUrl: it.itemWebUrl || '',
            imageUrl: it.thumbnailImages?.[0]?.imageUrl || it.image?.imageUrl || '',
          };
        });
      const saved = upsertCatalogItems(normalized, 'ebay-au-mitsubishi-oem');
      totalSaved += saved;
      saveCheckpoint('mitsubishi-priority', cursor, saved);
      console.log(`[Stage mitsubishi-priority] OEM ${oem} -> ${saved} AU listings saved (req ${requests}/${opts.maxRequests})`);
    } catch (err) {
      console.warn(`[Stage mitsubishi-priority] OEM ${oem} error: ${err.message}`);
      if (String(err.message).includes('RATE_LIMITED')) break;
    }
    await sleep(opts.delayMs);
  }

  // 2. Full Mitsubishi AU fleet crash parts
  for (const veh of MITSUBISHI_PRIORITY_VEHICLES) {
    for (const kw of CRASH_PART_KEYWORDS) {
      if (requests >= opts.maxRequests) break;
      const cursor = `${veh.make}|${veh.model}|${veh.year}|${kw}`;
      if (isCheckpointDone('mitsubishi-priority', cursor)) continue;

      const url = new URL(EBAY_BROWSE_URL);
      url.searchParams.set('q', kw);
      url.searchParams.set('category_ids', '6030');
      url.searchParams.set('limit', '20');
      url.searchParams.set('filter', 'priceCurrency:AUD,itemLocationCountry:AU');
      url.searchParams.set(
        'compatibility_filter',
        `Year:${veh.year};Make:${veh.make};Model:${veh.model}`
      );

      try {
        const data = await safeEbayGet(url.toString());
        requests++;
        const summaries = Array.isArray(data.itemSummaries) ? data.itemSummaries : [];
        const normalized = summaries
          .filter((it) => it?.price?.value && Number(it.price.value) > 15)
          .map((it) => {
            const incCents = Math.round(Number(it.price.value) * 100);
            const exCents = incCents - Math.floor((incCents + 5) / 11);
            const seller = it.seller?.username || 'eBay AU Seller';
            const loc = it.itemLocation?.postalCode
              ? `${it.itemLocation.country || 'AU'} ${it.itemLocation.postalCode}`
              : 'AU';
            return {
              itemId: it.itemId,
              partNo:
                extractPartNo(it.title) ||
                `MI-${veh.model.slice(0, 3).toUpperCase()}-${kw.replace(/\s+/g, '-').toUpperCase()}`,
              description: String(it.title || '').trim(),
              make: veh.make,
              model: `${veh.model} (${veh.year})`,
              year: veh.year,
              supplyType: classifySupplyType(it.title, it.condition, seller),
              condition: it.condition || '',
              supplier: `${seller} (${loc})`,
              priceAudExGst: Number((exCents / 100).toFixed(2)),
              priceAudIncGst: Number((incCents / 100).toFixed(2)),
              itemWebUrl: it.itemWebUrl || '',
              imageUrl: it.thumbnailImages?.[0]?.imageUrl || it.image?.imageUrl || '',
            };
          });
        const saved = upsertCatalogItems(normalized, 'ebay-au-mitsubishi');
        totalSaved += saved;
        saveCheckpoint('mitsubishi-priority', cursor, saved);
        console.log(`[Stage mitsubishi-priority] ${cursor} -> ${saved} parts saved (req ${requests}/${opts.maxRequests})`);
      } catch (err) {
        console.warn(`[Stage mitsubishi-priority] ${cursor} error: ${err.message}`);
        if (String(err.message).includes('RATE_LIMITED')) break;
      }
      await sleep(opts.delayMs);
    }
    if (requests >= opts.maxRequests) break;
  }

  console.log(`[Stage mitsubishi-priority] Complete: ${requests} API calls, ${totalSaved} parts saved.`);
}

async function runStageAuTop30(opts) {
  let requests = 0;
  let totalSaved = 0;

  for (const veh of AU_TOP30_VEHICLES) {
    for (const kw of CRASH_PART_KEYWORDS) {
      if (requests >= opts.maxRequests) break;
      const cursor = `${veh.make}|${veh.model}|${veh.year}|${kw}`;
      if (isCheckpointDone('au-top30', cursor)) continue;

      const url = new URL(EBAY_BROWSE_URL);
      url.searchParams.set('q', kw);
      url.searchParams.set('category_ids', '6030');
      url.searchParams.set('limit', '18');
      url.searchParams.set('filter', 'priceCurrency:AUD,itemLocationCountry:AU');
      url.searchParams.set(
        'compatibility_filter',
        `Year:${veh.year};Make:${veh.make};Model:${veh.model}`
      );

      try {
        const data = await safeEbayGet(url.toString());
        requests++;
        const summaries = Array.isArray(data.itemSummaries) ? data.itemSummaries : [];
        const normalized = summaries
          .filter((it) => it?.price?.value && Number(it.price.value) > 15)
          .map((it) => {
            const incCents = Math.round(Number(it.price.value) * 100);
            const exCents = incCents - Math.floor((incCents + 5) / 11);
            const seller = it.seller?.username || 'eBay AU Seller';
            const loc = it.itemLocation?.postalCode
              ? `${it.itemLocation.country || 'AU'} ${it.itemLocation.postalCode}`
              : 'AU';
            return {
              itemId: it.itemId,
              partNo:
                extractPartNo(it.title) ||
                `${veh.make.slice(0, 2).toUpperCase()}-${veh.model.slice(0, 3).toUpperCase()}-${kw.replace(/\s+/g, '-').toUpperCase()}`,
              description: String(it.title || '').trim(),
              make: veh.make,
              model: `${veh.model} (${veh.year})`,
              year: veh.year,
              supplyType: classifySupplyType(it.title, it.condition, seller),
              condition: it.condition || '',
              supplier: `${seller} (${loc})`,
              priceAudExGst: Number((exCents / 100).toFixed(2)),
              priceAudIncGst: Number((incCents / 100).toFixed(2)),
              itemWebUrl: it.itemWebUrl || '',
              imageUrl: it.thumbnailImages?.[0]?.imageUrl || it.image?.imageUrl || '',
            };
          });

        const saved = upsertCatalogItems(normalized, 'ebay-au-top30');
        totalSaved += saved;
        saveCheckpoint('au-top30', cursor, saved);
        console.log(`[Stage au-top30] ${cursor} -> ${saved} parts (req ${requests}/${opts.maxRequests})`);
      } catch (err) {
        console.warn(`[Stage au-top30] ${cursor} error: ${err.message}`);
        if (String(err.message).includes('RATE_LIMITED')) break;
      }
      await sleep(opts.delayMs);
    }
    if (requests >= opts.maxRequests) break;
  }
  console.log(`[Stage au-top30] Batch complete: ${requests} API calls, ${totalSaved} parts saved.`);
}

async function runStageEnrichOem(opts) {
  const db = getMasterDb();
  // First pass (instant offline): extract real OEM/MPN codes already sitting in listing titles
  const allRows = db.prepare(`SELECT item_id, part_no, description FROM oem_parts_catalog`).all();
  const updateStmt = db.prepare(`
    UPDATE oem_parts_catalog
    SET part_no = ?, normalized_part_no = ?, updated_at = ?
    WHERE item_id = ?
  `);
  let titleExtracted = 0;
  const nowIso = new Date().toISOString();
  db.exec('BEGIN');
  try {
    for (const row of allRows) {
      if (!isSyntheticPartTag(row.part_no)) continue;
      const realCode = extractRealOemFromTitle(row.description);
      if (realCode && !isSyntheticPartTag(realCode)) {
        updateStmt.run(realCode, realCode.replace(/[^A-Z0-9]/g, ''), nowIso, row.item_id);
        titleExtracted++;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  if (titleExtracted > 0) {
    console.log(`[Stage enrich-oem] Offline title pass extracted ${titleExtracted} real OEM codes.`);
  }

  // Second pass (live eBay Item API): fetch MPN / Reference OE/OEM Number for remaining synthetic tags
  const candidates = db
    .prepare(`
      SELECT item_id, part_no FROM oem_parts_catalog
      WHERE part_no LIKE '%-%'
      ORDER BY CASE supply_type WHEN 'OEM' THEN 0 WHEN 'Aftermarket' THEN 1 ELSE 2 END, price_ex_gst_cents DESC
      LIMIT ?
    `)
    .all(opts.maxRequests * 3)
    .filter((r) => isSyntheticPartTag(r.part_no));

  let requests = 0;
  let enriched = 0;

  for (const row of candidates) {
    if (requests >= opts.maxRequests) break;
    if (isCheckpointDone('enrich-oem', row.item_id)) continue;
    const url = `https://api.ebay.com/buy/browse/v1/item/${encodeURIComponent(row.item_id)}`;
    try {
      const detail = await safeEbayGet(url);
      requests++;
      const aspects = Array.isArray(detail.localizedAspects) ? detail.localizedAspects : [];
      const oeAspect = aspects.find((a) =>
        /reference oe|oem|manufacturer part number|mpn/i.test(String(a.name || ''))
      );
      const rawVal = String(detail.mpn || oeAspect?.value || '').trim().toUpperCase();
      const firstCode = rawVal.split(/[,;/\s]+/).find((s) => s.length >= 5 && /\d/.test(s) && !/DOES|APPLY|N\/A/i.test(s));
      if (firstCode) {
        updateStmt.run(firstCode, firstCode.replace(/[^A-Z0-9]/g, ''), new Date().toISOString(), row.item_id);
        enriched++;
      }
      saveCheckpoint('enrich-oem', row.item_id, firstCode ? 1 : 0);
    } catch (err) {
      console.warn(`[Stage enrich-oem] ${row.item_id} error: ${err.message}`);
      if (String(err.message).includes('RATE_LIMITED')) break;
    }
    await sleep(opts.delayMs);
  }
  console.log(`[Stage enrich-oem] Checked ${requests} OEM items, extracted ${enriched} real MPN/OEM codes.`);
}

async function runStageAuCrashParts(opts) {
  let requests = 0;
  let totalSaved = 0;

  for (const veh of POPULAR_AU_VEHICLES) {
    for (const kw of CRASH_PART_KEYWORDS) {
      if (requests >= opts.maxRequests) break;
      const cursor = `${veh.make}|${veh.model}|${veh.year}|${kw}`;
      if (isCheckpointDone('au-crash-parts', cursor)) continue;

      const url = new URL(EBAY_BROWSE_URL);
      url.searchParams.set('q', kw);
      url.searchParams.set('category_ids', '6030');
      url.searchParams.set('limit', '20');
      url.searchParams.set('filter', 'priceCurrency:AUD,itemLocationCountry:AU');
      url.searchParams.set(
        'compatibility_filter',
        `Year:${veh.year};Make:${veh.make};Model:${veh.model}`
      );

      try {
        const data = await safeEbayGet(url.toString());
        requests++;
        const summaries = Array.isArray(data.itemSummaries) ? data.itemSummaries : [];
        const normalized = summaries
          .filter((it) => it?.price?.value && Number(it.price.value) > 15)
          .map((it) => {
            const incCents = Math.round(Number(it.price.value) * 100);
            const exCents = incCents - Math.floor((incCents + 5) / 11);
            const seller = it.seller?.username || 'eBay AU Seller';
            const loc = it.itemLocation?.postalCode
              ? `${it.itemLocation.country || 'AU'} ${it.itemLocation.postalCode}`
              : 'AU';
            return {
              itemId: it.itemId,
              partNo: extractPartNo(it.title) || `${veh.make.slice(0, 2).toUpperCase()}-${kw.replace(/\s+/g, '-').toUpperCase()}`,
              description: String(it.title || '').trim(),
              make: veh.make,
              model: `${veh.model} (${veh.year})`,
              year: veh.year,
              supplyType: classifySupplyType(it.title, it.condition, seller),
              condition: it.condition || '',
              supplier: `${seller} (${loc})`,
              priceAudExGst: Number((exCents / 100).toFixed(2)),
              priceAudIncGst: Number((incCents / 100).toFixed(2)),
              itemWebUrl: it.itemWebUrl || '',
              imageUrl: it.thumbnailImages?.[0]?.imageUrl || it.image?.imageUrl || '',
            };
          });

        const saved = upsertCatalogItems(normalized, 'ebay-au-harvest');
        totalSaved += saved;
        saveCheckpoint('au-crash-parts', cursor, saved);
        console.log(`[Stage au-crash-parts] ${cursor} -> ${saved} parts saved (req ${requests}/${opts.maxRequests})`);
      } catch (err) {
        console.warn(`[Stage au-crash-parts] ${cursor} error: ${err.message}`);
        if (String(err.message).includes('RATE_LIMITED')) break;
      }

      await sleep(opts.delayMs);
    }
    if (requests >= opts.maxRequests) break;
  }
  console.log(`[Stage au-crash-parts] Batch complete: ${requests} API calls, ${totalSaved} parts saved.`);
}

function writeCoverageReport() {
  const db = getMasterDb();
  const stats = getMasterStats();
  const syncedMakes = db
    .prepare(`
      SELECT m.make, COUNT(vm.model) AS model_count
      FROM vehicle_makes m
      LEFT JOIN vehicle_models vm ON lower(vm.make) = lower(m.make)
      WHERE m.models_synced = 1
      GROUP BY m.make
      ORDER BY model_count DESC, m.make ASC
    `)
    .all();

  const partsByMakeModel = db
    .prepare(`
      SELECT
        make,
        model,
        COUNT(*) AS total_parts,
        SUM(CASE WHEN supply_type = 'OEM' THEN 1 ELSE 0 END) AS oem_parts,
        SUM(CASE WHEN supply_type = 'Aftermarket' THEN 1 ELSE 0 END) AS am_parts,
        SUM(CASE WHEN supply_type = 'Recycled' THEN 1 ELSE 0 END) AS rec_parts
      FROM oem_parts_catalog
      GROUP BY make, model
      ORDER BY total_parts DESC, make ASC
    `)
    .all();

  const lines = [
    '# AutoQuote AU — Australian Master Database Coverage Report',
    '',
    `- **Updated:** ${new Date().toISOString()}`,
    `- **SQLite File:** \`${stats.dbPath}\``,
    `- **Total Official AU Makes:** ${stats.makesCount} (${stats.makesSynced} synced with models)`,
    `- **Total AU Models:** ${stats.modelsCount}`,
    `- **Total Harvested Parts (AUD):** ${stats.partsCount}`,
    `- **Completed Checkpoints:** ${stats.checkpointsCount}`,
    '',
    '## 1. Covered Vehicles with Harvested Crash-Repair Parts',
    '',
    '| Make | Model / Year | Total Parts | OEM | Aftermarket | Recycled |',
    '| :--- | :--- | ---: | ---: | ---: | ---: |',
    ...partsByMakeModel.map(
      (r) => `| ${r.make} | ${r.model} | ${r.total_parts} | ${r.oem_parts} | ${r.am_parts} | ${r.rec_parts} |`
    ),
    '',
    '## 2. Covered Australian Makes (Models Synced)',
    '',
    '| Make | Models Count |',
    '| :--- | ---: |',
    ...syncedMakes.map((r) => `| ${r.make} | ${r.model_count} |`),
    '',
  ];

  const reportPath = path.join(ROOT, 'AU_COVERAGE_REPORT.md');
  fs.writeFileSync(reportPath, lines.join('\n'), 'utf8');
  return { reportPath, stats, syncedMakesCount: syncedMakes.length, partsByMakeModel };
}

async function main() {
  getMasterDb();
  const opts = parseArgs(process.argv.slice(2));

  if (opts.stage === 'makes') {
    await runStageMakes(opts);
  } else if (opts.stage === 'models-all') {
    await runStageModelsAll(opts);
  } else if (opts.stage === 'mitsubishi-priority') {
    await runStageMitsubishiPriority(opts);
  } else if (opts.stage === 'au-top30') {
    await runStageAuTop30(opts);
  } else if (opts.stage === 'enrich-oem') {
    await runStageEnrichOem(opts);
  } else if (opts.stage === 'au-crash-parts') {
    await runStageAuCrashParts(opts);
  } else if (opts.stage !== 'status') {
    console.error(`Unknown --stage=${opts.stage}. Use: status | makes | models-all | mitsubishi-priority | au-top30 | enrich-oem | au-crash-parts`);
    process.exit(1);
  }

  const rep = writeCoverageReport();
  console.log('MASTER_DB_STATS:', JSON.stringify(rep.stats, null, 2));
  console.log('COVERAGE_REPORT:', rep.reportPath);
}

main().catch((err) => {
  console.error('[Harvester Fatal]', err);
  process.exit(1);
});
