#!/usr/bin/env node
/**
 * AutoQuote AU — Live eBay Australia (EBAY_AU) Parts Lookup Proxy & Local Cache
 *
 * Uses official eBay OAuth2 Client Credentials + Buy Browse API (EBAY_AU marketplace).
 * Zero third-party npm dependencies (Node 24 native fetch + http + fs).
 *
 * Endpoints:
 *   GET /api/health
 *   GET /api/parts/search?q=MI-6410F220&make=Mitsubishi&model=Outlander&limit=25
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addYardCapturePhoto,
  createYardCaptureSession,
  getAssessorLearningProfile,
  getMasterStats,
  getWorkspaceSync,
  getYardCaptureSessionInfo,
  learnPrivateWorkshopParts,
  listMakes,
  listModelsByMake,
  listPartnerFeedback,
  pollYardCapturePhotos,
  recordAssessorPanelFeedback,
  resetAssessorLearningProfile,
  savePartnerFeedback,
  saveWorkspaceSync,
  searchLocalCatalog,
  searchPrivateWorkshopParts,
  seedVerifiedDealerParts,
  upsertCatalogItems,
} from './db.mjs';
import {
  ensureSeedSuperadmin,
  listAllUsers,
  loginWithEmailPassword,
  registerAccount,
  resolveSessionUser,
  sanitizeUser,
  updateUserAdmin,
} from './auth.mjs';
import {
  consumeLicenseFeature,
  getMaxResultsCapForTier,
  issueLicenseKey,
  listLicenses,
  redeemTopUpKeyIntoActiveLicense,
  resetLicenseDevices,
  updateLicenseAdmin,
  verifyLicenseKey,
} from './license.mjs';
import { listPublicPaidPlans, SAAS_PLANS } from './plans.mjs';
import { notifyPartnerFeedback } from './notify.mjs';
import {
  createStripeCheckoutSession,
  fulfillPaidCheckoutRecord,
  isStripeConfigured,
  listPaymentsAndCommissions,
  verifyAndFulfillStripeSession,
  verifyStripeWebhookSignature,
} from './stripe.mjs';
import { parseAustralianQuotePdf } from './pdf-parser.mjs';
import { analyzeDamagePayloadOnServer, analyzeNeuralVisionOnServer } from './vision-engine.mjs';
import { computeBeforeAfterDiff } from './surface-integrity-oracle.mjs';
import { askAutoQuoteAssistant } from './assistant-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const CACHE_DIR = path.join(__dirname, 'cache');
const CACHE_FILE = path.join(CACHE_DIR, 'ebay_au_cache.json');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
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

const PORT = Number(process.env.PORT || process.env.PROXY_PORT || 4323);
const HOST = process.env.HOST || '0.0.0.0';
const assistantIpBuckets = new Map();

function allowAssistantRequest(req) {
  const ip =
    String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon')
      .split(',')[0]
      .trim() || 'anon';
  const now = Date.now();
  const prev = assistantIpBuckets.get(ip) || [];
  const fresh = prev.filter((t) => now - t < 60_000);
  if (fresh.length >= 20) return false;
  fresh.push(now);
  assistantIpBuckets.set(ip, fresh);
  if (assistantIpBuckets.size > 2000) {
    for (const [k, arr] of assistantIpBuckets.entries()) {
      if (!arr.length || now - arr[arr.length - 1] > 60_000) assistantIpBuckets.delete(k);
    }
  }
  return true;
}
const EBAY_ENV = (process.env.EBAY_ENV || 'production').toLowerCase();
const APP_ID = process.env.EBAY_PRD_APP_ID || '';
const CERT_ID = process.env.EBAY_PRD_CERT_ID || '';
const isEbayConfigured = () => Boolean(APP_ID && CERT_ID);

const EBAY_TOKEN_URL =
  EBAY_ENV === 'sandbox'
    ? 'https://api.sandbox.ebay.com/identity/v1/oauth2/token'
    : 'https://api.ebay.com/identity/v1/oauth2/token';

const EBAY_BROWSE_URL =
  EBAY_ENV === 'sandbox'
    ? 'https://api.sandbox.ebay.com/buy/browse/v1/item_summary/search'
    : 'https://api.ebay.com/buy/browse/v1/item_summary/search';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours local disk cache
let tokenCache = { accessToken: '', expiresAt: 0 };

function readDiskCache() {
  try {
    if (!fs.existsSync(CACHE_FILE)) return {};
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeDiskCache(store) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

/**
 * Strips Australian crash-quoting prefixes like MI-, TY-, MZ-, FD-, HY-, SU-, HO-, NI-, VW-
 * so `MI-6410F220` cleanly searches `6410F220` on eBay AU.
 */
export function normalizeOemQuery(rawQuery) {
  const cleaned = String(rawQuery || '').trim();
  const stripped = cleaned.replace(/\b(MI|TY|MZ|FD|HY|KI|SU|SB|HO|NI|VW|BM|MB|AU|IS|LD|MG|GE|GW|BY|CH|HA)-([A-Z0-9]{4,})/gi, '$2');
  return stripped.trim();
}

const KNOWN_AU_OEM_SELLERS = new Set([
  'suttonsparts',
  'snparts14',
  'sheppartonautomotivegroup',
  'australianonlinecarparts',
  'genuineedge',
  'mitsubishigenuineparts',
  'toyotagenuineparts',
  'mazdagenuineparts',
]);

function classifySupplyType(title, condition, sellerUsername, exactPartMatch) {
  const t = String(title || '').toUpperCase();
  const c = String(condition || '').toUpperCase();
  const s = String(sellerUsername || '').toLowerCase();
  if (c.includes('USED') || c.includes('PRE-OWNED') || t.includes('WRECK') || t.includes('USED')) {
    return 'Recycled';
  }
  if (
    t.includes('GENUINE') ||
    t.includes('OEM') ||
    t.includes('FACTORY ORIGINAL') ||
    (KNOWN_AU_OEM_SELLERS.has(s) && exactPartMatch)
  ) {
    return 'OEM';
  }
  return 'Aftermarket';
}

function isRealOemSerial(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s || s.length < 5 || s.length > 24) return false;
  if (/\s/.test(s)) return false;
  if (!/\d/.test(s)) return false;
  if (/^(DOESNOTAPPLY|NOTAPPLICABLE|UNKNOWN|UNBRANDED|UNIVERSAL|CUSTOM|EBAY-AU|STOCK|OEM|N\/A)$/i.test(s)) {
    return false;
  }
  return /^[A-Z0-9][A-Z0-9./_-]{3,22}[A-Z0-9]$/.test(s);
}

function pickCleanOemToken(rawVal) {
  const parts = String(rawVal || '')
    .split(/[,;|/]+/)
    .map((x) => x.trim().toUpperCase().replace(/\s+/g, ''))
    .filter(Boolean);
  for (const cand of parts) {
    if (isRealOemSerial(cand)) return cand;
  }
  return '';
}

async function enrichRealOemNumbersFromEbay(items, token, maxItems = 4) {
  const candidates = items.filter((it) => it?.itemId && !isRealOemSerial(it.partNo)).slice(0, maxItems);
  if (candidates.length === 0) return;

  const baseItemUrl = EBAY_BROWSE_URL.replace(/\/item_summary\/search$/, '/item/');
  await Promise.allSettled(
    candidates.map(async (it) => {
      try {
        const resp = await fetch(`${baseItemUrl}${encodeURIComponent(it.itemId)}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-EBAY-C-MARKETPLACE-ID': 'EBAY_AU',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(2500),
        });
        if (!resp.ok) return;
        const d = await resp.json();
        const aspects = Array.isArray(d.localizedAspects) ? d.localizedAspects : [];
        const findAspect = (re) => aspects.find((a) => re.test(String(a?.name || '')))?.value || '';

        const oem =
          pickCleanOemToken(findAspect(/reference\s*oe\/oem|oe\/oem\s*number|oem\s*part\s*number/i)) ||
          pickCleanOemToken(d.mpn) ||
          pickCleanOemToken(findAspect(/manufacturer\s*part\s*number|^mpn$/i)) ||
          pickCleanOemToken(findAspect(/interchange\s*part\s*number/i));

        if (oem) {
          it.partNo = oem;
          it.oemVerified = true;
        }
      } catch {
        // Non-fatal timeout or network hiccup
      }
    })
  );
}

function extractPartNoFromTitle(title, fallbackQuery) {
  const qNorm = normalizeOemQuery(fallbackQuery).toUpperCase();
  if (/^[A-Z0-9-]{6,18}$/.test(qNorm) && /\d/.test(qNorm)) {
    return qNorm;
  }
  const match = String(title || '')
    .toUpperCase()
    .match(/\b([0-9]{4,5}[A-Z]{1,2}[0-9]{2,4}[A-Z0-9]{0,3}|[A-Z]{2,4}[0-9]{4,}[A-Z0-9-]*|[0-9]{2}[A-Z][0-9]{5,7}[A-Z]?)\b/);
  return match ? match[1] : qNorm || 'EBAY-AU';
}

async function getAccessToken() {
  const now = Date.now();
  if (tokenCache.accessToken && now < tokenCache.expiresAt - 60_000) {
    return tokenCache.accessToken;
  }
  if (!APP_ID || !CERT_ID) {
    throw new Error('Missing EBAY_PRD_APP_ID / EBAY_PRD_CERT_ID in .env');
  }

  const basic = Buffer.from(`${APP_ID}:${CERT_ID}`).toString('base64');
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    scope: 'https://api.ebay.com/oauth/api_scope',
  });

  const resp = await fetch(EBAY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`eBay OAuth failed (HTTP ${resp.status}): ${errText.slice(0, 200)}`);
  }

  const data = await resp.json();
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + (Number(data.expires_in) || 7200) * 1000,
  };
  return tokenCache.accessToken;
}

const AU_COMPETING_MAKE_PATTERNS = [
  { group: 'toyota', re: /\btoyota\b/i },
  { group: 'lexus', re: /\blexus\b/i },
  { group: 'mitsubishi', re: /\bmitsubishi\b/i },
  { group: 'mazda', re: /\bmazda\b/i },
  { group: 'ford', re: /\bford\b/i },
  { group: 'hyundai', re: /\bhyundai\b/i },
  { group: 'kia', re: /\bkia\b/i },
  { group: 'nissan', re: /\bnissan\b/i },
  { group: 'subaru', re: /\bsubaru\b/i },
  { group: 'holden', re: /\bholden\b/i },
  { group: 'honda', re: /\bhonda\b/i },
  { group: 'volkswagen', re: /\b(?:volkswagen|vw)\b/i },
  { group: 'isuzu', re: /\bisuzu\b/i },
  { group: 'suzuki', re: /\bsuzuki\b/i },
  { group: 'bmw', re: /\bbmw\b/i },
  { group: 'mercedes', re: /\bmercedes(?:-benz)?\b/i },
  { group: 'audi', re: /\baudi\b/i },
  { group: 'mg', re: /\bmg\b/i },
  { group: 'gwm', re: /\b(?:gwm|great wall|haval)\b/i },
  { group: 'byd', re: /\bbyd\b/i },
  { group: 'tesla', re: /\btesla\b/i },
  { group: 'jeep', re: /\bjeep\b/i },
  { group: 'landrover', re: /\bland\s*rover\b/i },
  { group: 'volvo', re: /\bvolvo\b/i },
  { group: 'peugeot', re: /\bpeugeot\b/i },
  { group: 'renault', re: /\brenault\b/i },
  { group: 'skoda', re: /\bskoda\b/i },
  { group: 'porsche', re: /\bporsche\b/i },
  { group: 'chery', re: /\bchery\b/i },
  { group: 'geely', re: /\bgeely\b/i },
  { group: 'ssangyong', re: /\bssangyong\b/i },
  { group: 'ram', re: /\bram\s*(?:1500|2500|3500)\b/i },
];

export function hasForeignMakeInTitle(title, selectedMake) {
  const mk = String(selectedMake || '').trim();
  const txt = String(title || '').trim();
  if (!mk || !txt) return false;
  const activeGroups = new Set(
    AU_COMPETING_MAKE_PATTERNS.filter((p) => p.re.test(mk)).map((p) => p.group)
  );
  if (activeGroups.size === 0) return false;
  return AU_COMPETING_MAKE_PATTERNS.some((p) => !activeGroups.has(p.group) && p.re.test(txt));
}

export async function searchEbayAuParts({ q = '', make = '', model = '', limit = 25, bypassCache = false, strictMake = false }) {
  const normQ = normalizeOemQuery(q);
  const safeLimit = Math.max(1, Math.min(60, Number(limit) || 25));

  // Instant 0-quota browse directly from our harvested SQLite Master DB when browsing by Make/Model without a search string
  if (!normQ && (make.trim() || model.trim())) {
    const localItems = searchLocalCatalog({ q: '', make, model, limit: safeLimit });
    const sortedEx = localItems.map((x) => x.priceAudExGst).filter((v) => v > 0).sort((a, b) => a - b);
    return {
      query: [make, model].filter(Boolean).join(' '),
      normalizedQuery: '',
      source: 'sqlite-master-db',
      cached: true,
      stats:
        sortedEx.length > 0
          ? {
              count: sortedEx.length,
              minExGstAud: sortedEx[0],
              medianExGstAud: sortedEx[Math.floor(sortedEx.length / 2)],
              maxExGstAud: sortedEx[sortedEx.length - 1],
              scopeNote: 'AU SQLite Master DB',
            }
          : null,
      items: localItems,
    };
  }

  const fullQuery = [make, model, normQ].filter(Boolean).join(' ').trim();
  if (!fullQuery) {
    return { query: '', normalizedQuery: '', source: 'ebay-au', cached: false, stats: null, items: [] };
  }

  const cacheKey = `${fullQuery.toUpperCase()}::${safeLimit}`;
  const diskCache = readDiskCache();

  if (!bypassCache && diskCache[cacheKey] && Date.now() - diskCache[cacheKey].savedAt < CACHE_TTL_MS) {
    return { ...diskCache[cacheKey].payload, cached: true };
  }

  const token = await getAccessToken();
  const url = new URL(EBAY_BROWSE_URL);
  url.searchParams.set('q', fullQuery);
  url.searchParams.set('limit', String(safeLimit));
  // Category 6030 = eBay AU Car & Truck Parts & Accessories
  url.searchParams.set('category_ids', '6030');
  url.searchParams.set('filter', 'priceCurrency:AUD,itemLocationCountry:AU');

  const resp = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-EBAY-C-MARKETPLACE-ID': 'EBAY_AU',
      Accept: 'application/json',
    },
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`eBay Browse API error (HTTP ${resp.status}): ${errText.slice(0, 240)}`);
  }

  const json = await resp.json();
  const rawSummaries = Array.isArray(json.itemSummaries) ? json.itemSummaries : [];

  // Fallback without AU-only location filter if global OEM sellers (e.g. Japan/UAE) carry the rare part
  let summaries = rawSummaries;
  let scopeNote = 'AU Stock';
  if (summaries.length === 0) {
    const fallbackUrl = new URL(EBAY_BROWSE_URL);
    fallbackUrl.searchParams.set('q', fullQuery);
    fallbackUrl.searchParams.set('limit', String(safeLimit));
    fallbackUrl.searchParams.set('category_ids', '6030');
    const fbResp = await fetch(fallbackUrl.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-EBAY-C-MARKETPLACE-ID': 'EBAY_AU',
        Accept: 'application/json',
      },
    });
    if (fbResp.ok) {
      const fbJson = await fbResp.json();
      summaries = Array.isArray(fbJson.itemSummaries) ? fbJson.itemSummaries : [];
      scopeNote = 'EBAY_AU (Incl. Int. OEM)';
    }
  }

  const normUpper = normQ.toUpperCase();
  const isPartNoQuery = /^[A-Z0-9-]{6,18}$/.test(normUpper) && /\d/.test(normUpper);

  const items = summaries
    .filter((it) => it?.price?.value && Number(it.price.value) > 0)
    .map((it) => {
      const incGstAud = Number(it.price.value);
      const incGstCents = Math.round(incGstAud * 100);
      // Australian GST is 1/11th of GST-inclusive retail price
      const gstCents = Math.floor((incGstCents + 5) / 11);
      const exGstCents = incGstCents - gstCents;
      const titleStr = String(it.title || '').trim();
      const seller = it.seller?.username || 'eBay AU Seller';
      const exactPartMatch = isPartNoQuery && titleStr.toUpperCase().includes(normUpper);
      const supplyType = classifySupplyType(titleStr, it.condition, seller, exactPartMatch);
      const loc = it.itemLocation?.postalCode
        ? `${it.itemLocation.country || 'AU'} ${it.itemLocation.postalCode}`
        : it.itemLocation?.country || 'AU';

      return {
        itemId: it.itemId,
        partNo: extractPartNoFromTitle(titleStr, normQ),
        exactPartMatch,
        description: titleStr,
        make: make || 'AU Market',
        model: model || scopeNote,
        supplyType,
        condition: it.condition || 'Unspecified',
        supplier: `${seller} (${loc})`,
        priceAudIncGst: Number((incGstCents / 100).toFixed(2)),
        priceAudExGst: Number((exGstCents / 100).toFixed(2)),
        currency: it.price.currency || 'AUD',
        inStock: true,
        itemWebUrl: it.itemWebUrl || '',
        imageUrl: it.thumbnailImages?.[0]?.imageUrl || it.image?.imageUrl || '',
      };
    });

  // Sort exact OEM part number matches first, then OEM before Aftermarket/Recycled
  const typeRank = { OEM: 0, Aftermarket: 1, Recycled: 2 };
  items.sort((a, b) => {
    if (a.exactPartMatch !== b.exactPartMatch) return a.exactPartMatch ? -1 : 1;
    const tr = (typeRank[a.supplyType] ?? 3) - (typeRank[b.supplyType] ?? 3);
    if (tr !== 0) return tr;
    return a.priceAudExGst - b.priceAudExGst;
  });

  // Auto-enrich real OEM / Manufacturer Part Numbers from eBay Item Specifics (`Reference OE/OEM Number`, `MPN`)
  // for top live hits whose titles truncated or omitted the serial number (cached permanently in SQLite below)
  await enrichRealOemNumbersFromEbay(items, token, 4);

  const statsSource = items.some((x) => x.exactPartMatch)
    ? items.filter((x) => x.exactPartMatch)
    : items;
  const sortedEx = statsSource.map((x) => x.priceAudExGst).sort((a, b) => a - b);
  const stats =
    sortedEx.length > 0
      ? {
          count: sortedEx.length,
          minExGstAud: sortedEx[0],
          medianExGstAud: sortedEx[Math.floor(sortedEx.length / 2)],
          maxExGstAud: sortedEx[sortedEx.length - 1],
          scopeNote,
        }
      : null;

  // Auto-ingest live hits into the permanent SQLite Master DB (self-growing AU catalog)
  try {
    upsertCatalogItems(items, 'ebay-au-live');
  } catch {
    // Non-fatal
  }

  // Merge any additional matching records from our harvested SQLite Master DB
  let mergedItems = items;
  try {
    const localHits = searchLocalCatalog({ q: normQ, make, model, limit: safeLimit });
    const seen = new Set(items.map((x) => x.itemId));
    for (const lh of localHits) {
      if (!seen.has(lh.itemId)) {
        seen.add(lh.itemId);
        mergedItems.push(lh);
      }
    }
  } catch {
    // Non-fatal
  }

  const payload = {
    query: fullQuery,
    normalizedQuery: normQ,
    source: 'ebay-au-live+sqlite',
    cached: false,
    stats,
    items: mergedItems.slice(0, safeLimit),
  };

  diskCache[cacheKey] = { savedAt: Date.now(), payload };
  writeDiskCache(diskCache);

  return payload;
}

const DIST_DIR = path.join(ROOT, 'dist');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-API-Key, X-AutoQuote-License, X-AutoQuote-Session, X-AutoQuote-Device',
  });
  res.end(JSON.stringify(data));
}

function readRawBody(req, maxBytes = 65_536) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) req.destroy();
    });
    req.on('end', () => resolve(raw));
    req.on('error', () => resolve(''));
  });
}

async function readJsonBody(req, maxBytes = 32_768) {
  const raw = await readRawBody(req, maxBytes);
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function serveStaticDist(reqUrl, res) {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Production dist/ not built yet. Run npm run build.');
    return;
  }
  let pathname = decodeURIComponent(reqUrl.pathname || '/');
  if (pathname === '/' || pathname.endsWith('/')) {
    pathname = `${pathname}index.html`;
  }
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  let fullPath = path.join(DIST_DIR, safePath);
  if (
    fullPath.startsWith(DIST_DIR) &&
    fs.existsSync(fullPath) &&
    fs.statSync(fullPath).isDirectory() &&
    fs.existsSync(path.join(fullPath, 'index.html'))
  ) {
    res.writeHead(301, {
      Location: `${reqUrl.pathname}/${reqUrl.search || ''}`,
      'Cache-Control': 'public, max-age=3600',
    });
    res.end();
    return;
  }
  if (!fullPath.startsWith(DIST_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    fullPath = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const isImmutableAsset =
    pathname.startsWith('/_astro/') || ext === '.glb' || ext === '.wasm' || ext === '.woff2';
  const cacheControl =
    ext === '.html'
      ? 'no-cache'
      : isImmutableAsset
        ? 'public, max-age=604800, immutable'
        : 'public, max-age=3600';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': cacheControl,
  });
  fs.createReadStream(fullPath).pipe(res);
}

function extractLicenseHeader(req) {
  const direct = req.headers['x-autoquote-license'];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer AQAU-')) {
    return auth.slice(7).trim();
  }
  return '';
}

function extractSessionHeader(req) {
  const direct = req.headers['x-autoquote-session'];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer aqses_')) {
    return auth.slice(7).trim();
  }
  return '';
}

function extractDeviceHeader(req) {
  const direct = req.headers['x-autoquote-device'];
  return typeof direct === 'string' ? direct.trim().slice(0, 128) : '';
}

function resolveRequestActor(req) {
  const sessionToken = extractSessionHeader(req);
  const deviceId = extractDeviceHeader(req);
  const userRow = sessionToken ? resolveSessionUser(sessionToken) : null;
  const rawLicense = extractLicenseHeader(req) || userRow?.license_key || '';
  const licCheck = rawLicense ? verifyLicenseKey(rawLicense, { consumeSearch: false, deviceId }) : null;

  const isSuperAdmin =
    userRow?.role === 'SUPERADMIN' || (licCheck?.valid && licCheck.tier === 'ADMIN');
  const isReseller = !isSuperAdmin && userRow?.role === 'RESELLER';

  return { userRow, rawLicense, deviceId, licCheck, isSuperAdmin, isReseller };
}

export function startServer() {
  ensureSeedSuperadmin();
  seedVerifiedDealerParts();

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-API-Key, X-AutoQuote-License, X-AutoQuote-Session, X-AutoQuote-Device',
      });
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

    // Public endpoints: /api/health, /api/plans, /api/auth/*, /api/billing/*
    if (reqUrl.pathname === '/api/health') {
      try {
        await getAccessToken();
        sendJson(res, 200, {
          ok: true,
          platform: 'AutoQuote AU (autoquoteservice.com.au)',
          marketplace: 'EBAY_AU',
          env: EBAY_ENV,
          appIdConfigured: Boolean(APP_ID),
          stripeConfigured: isStripeConfigured(),
          masterDb: getMasterStats(),
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (reqUrl.pathname === '/api/plans') {
      sendJson(res, 200, {
        stripeEnabled: isStripeConfigured(),
        plans: listPublicPaidPlans(),
        allTiers: SAAS_PLANS,
      });
      return;
    }

    // Public & Authenticated Grounded AI Navigation Assistant ("AQ Guide")
    if (reqUrl.pathname === '/api/assistant/ask' && req.method === 'POST') {
      if (!allowAssistantRequest(req)) {
        sendJson(res, 429, {
          ok: false,
          error: 'Too many assistant requests. Please wait a minute and try again.',
        });
        return;
      }
      try {
        const body = await readJsonBody(req, 16 * 1024);
        const actor = resolveRequestActor(req);
        const isLoggedIn = Boolean(actor.licCheck?.valid || actor.userRow);
        const rawWs = body.workflowState && typeof body.workflowState === 'object' ? body.workflowState : null;
        const workflowState = isLoggedIn && rawWs
          ? {
              estimateNo: String(rawWs.estimateNo || '').slice(0, 32),
              hasVehicle: Boolean(rawWs.hasVehicle),
              hasVin: Boolean(rawWs.hasVin),
              hasRego: Boolean(rawWs.hasRego),
              partsCount: Math.max(0, Math.min(500, Number(rawWs.partsCount) || 0)),
              labourCount: Math.max(0, Math.min(500, Number(rawWs.labourCount) || 0)),
              photosCount: Math.max(0, Math.min(100, Number(rawWs.photosCount) || 0)),
              savedCount: Math.max(0, Math.min(5000, Number(rawWs.savedCount) || 0)),
              hasWorkshopAbn: Boolean(rawWs.hasWorkshopAbn),
              hasWorkshopName: Boolean(rawWs.hasWorkshopName),
              printDocMode: String(rawWs.printDocMode || 'estimate').slice(0, 24),
              grandTotalFormatted: String(rawWs.grandTotalFormatted || '').slice(0, 32),
            }
          : null;
        const result = await askAutoQuoteAssistant({
          question: body.question || '',
          context: isLoggedIn && body.context === 'app' ? 'app' : 'landing',
          activeTab: String(body.activeTab || 'editor'),
          tier: isLoggedIn ? String(actor.licCheck?.tier || '') : '',
          lang: body.lang === 'bg' ? 'bg' : 'en',
          workflowState,
        });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : 'Assistant request failed.',
        });
      }
      return;
    }

    if (reqUrl.pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const resObj = registerAccount(body);
      sendJson(res, resObj.ok ? 201 : 400, resObj);
      return;
    }

    if (reqUrl.pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const resObj = loginWithEmailPassword(body);
      sendJson(res, resObj.ok ? 200 : 401, resObj);
      return;
    }

    if (reqUrl.pathname === '/api/auth/me') {
      const actor = resolveRequestActor(req);
      if (!actor.userRow && !actor.licCheck?.valid) {
        sendJson(res, 401, { valid: false, error: 'Not authenticated' });
        return;
      }
      sendJson(res, 200, {
        valid: Boolean(actor.licCheck?.valid),
        user: sanitizeUser(actor.userRow),
        license: actor.licCheck,
        role: actor.isSuperAdmin ? 'SUPERADMIN' : actor.isReseller ? 'RESELLER' : actor.userRow?.role || 'USER',
      });
      return;
    }

    if (reqUrl.pathname === '/api/auth/verify' && (req.method === 'POST' || req.method === 'GET')) {
      const body = req.method === 'POST' ? await readJsonBody(req) : {};
      const key = String(body.key || extractLicenseHeader(req) || '').trim();
      const deviceId = String(body.deviceId || extractDeviceHeader(req) || '').trim();
      const deviceLabel = String(body.deviceLabel || '').trim();
      const check = verifyLicenseKey(key, { consumeSearch: false, deviceId, deviceLabel });
      const actor = resolveRequestActor(req);
      sendJson(res, check.valid ? 200 : check.code === 'DEVICE_LIMIT_REACHED' ? 403 : 401, {
        ...check,
        role: check.valid && check.tier === 'ADMIN' ? 'SUPERADMIN' : actor.userRow?.role || 'USER',
        user: sanitizeUser(actor.userRow),
      });
      return;
    }

    // Stripe Checkout AUD & Fulfillment
    if (reqUrl.pathname === '/api/billing/checkout' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const actor = resolveRequestActor(req);
        const hostOrigin =
          req.headers.origin && /^https?:\/\//i.test(req.headers.origin)
            ? req.headers.origin
            : 'https://autoquoteservice.com.au';
        const existingLicId =
          body.existingLicenseId ||
          (actor.licCheck?.id && actor.licCheck.tier !== 'ADMIN' ? actor.licCheck.id : '');
        const result = await createStripeCheckoutSession({
          tier: body.tier,
          email: body.email || actor.userRow?.email || '',
          userId: actor.userRow?.id || '',
          clientName:
            body.clientName ||
            actor.licCheck?.client ||
            actor.userRow?.company_name ||
            actor.userRow?.full_name ||
            '',
          resellerCode: body.resellerCode || actor.userRow?.reseller_code || '',
          existingLicenseId: existingLicId,
          originUrl: hostOrigin,
        });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : 'Checkout creation failed' });
      }
      return;
    }

    if (reqUrl.pathname === '/api/billing/verify-session' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = await verifyAndFulfillStripeSession(body.sessionId);
        sendJson(res, result.paid ? 200 : 402, result);
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : 'Session verification failed' });
      }
      return;
    }

    if (reqUrl.pathname === '/api/billing/webhook' && req.method === 'POST') {
      const rawBody = await readRawBody(req, 131_072);
      const sig = req.headers['stripe-signature'];
      if (!verifyStripeWebhookSignature(rawBody, sig)) {
        sendJson(res, 400, { error: 'Invalid Stripe webhook signature' });
        return;
      }
      try {
        const event = JSON.parse(rawBody);
        if (event.type === 'checkout.session.completed' && event.data?.object) {
          fulfillPaidCheckoutRecord(event.data.object);
        }
        sendJson(res, 200, { received: true });
      } catch {
        sendJson(res, 400, { error: 'Invalid webhook payload' });
      }
      return;
    }

    // RBAC Manager / Superadmin & Reseller Console endpoints
    if (reqUrl.pathname.startsWith('/api/admin/')) {
      const actor = resolveRequestActor(req);
      if (!actor.isSuperAdmin && !actor.isReseller) {
        sendJson(res, 403, { error: 'Manager or Authorised Partner privileges required.' });
        return;
      }

      if (reqUrl.pathname === '/api/admin/overview' && req.method === 'GET') {
        const resellerScope = actor.isSuperAdmin ? '' : actor.userRow?.own_reseller_code || '__NONE__';
        const licenses = listLicenses(resellerScope);
        const billing = listPaymentsAndCommissions(resellerScope);
        const users = actor.isSuperAdmin
          ? listAllUsers()
          : listAllUsers().filter(
              (u) => resellerScope && u.resellerCode.toUpperCase() === resellerScope.toUpperCase()
            );

        sendJson(res, 200, {
          role: actor.isSuperAdmin ? 'SUPERADMIN' : 'RESELLER',
          ownResellerCode: actor.userRow?.own_reseller_code || (actor.isSuperAdmin ? 'DIGITALWORLD-AU' : ''),
          masterDb: getMasterStats(),
          plans: SAAS_PLANS,
          users,
          licenses,
          payments: billing.payments,
          feedback: actor.isSuperAdmin ? listPartnerFeedback(100) : [],
          revenueAudCents: billing.totalPaidAudCents,
          resellerCommissionAudCents: billing.totalCommissionAudCents,
          commissionRate: billing.commissionRate,
        });
        return;
      }

      if (reqUrl.pathname === '/api/admin/licenses/issue' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const requestedTier = String(body.tier || 'TRIAL').toUpperCase();
        if (!actor.isSuperAdmin && requestedTier !== 'TRIAL') {
          sendJson(res, 403, { error: 'Authorised Partners can only issue 2-hour TRIAL preview keys.' });
          return;
        }
        const issued = issueLicenseKey({
          client: body.client || 'Melbourne Assessor Client',
          tier: actor.isSuperAdmin ? requestedTier : 'TRIAL',
          hours: actor.isSuperAdmin ? body.hours : 2,
          weeklyLimit: actor.isSuperAdmin ? body.weeklyLimit : 25,
          activateOnFirstLogin: body.activateOnFirstLogin !== false,
          resellerCode: actor.isSuperAdmin
            ? body.resellerCode || ''
            : actor.userRow?.own_reseller_code || '',
        });
        sendJson(res, 201, issued);
        return;
      }

      if (reqUrl.pathname === '/api/admin/licenses/update' && req.method === 'POST') {
        if (!actor.isSuperAdmin) {
          sendJson(res, 403, { error: 'Superadmin role required to modify licenses.' });
          return;
        }
        const body = await readJsonBody(req);
        const updated = updateLicenseAdmin(body.id, body);
        if (!updated) {
          sendJson(res, 404, { error: 'License ID not found.' });
          return;
        }
        sendJson(res, 200, { ok: true, license: updated });
        return;
      }

      if (reqUrl.pathname === '/api/admin/licenses/reset-devices' && req.method === 'POST') {
        if (!actor.isSuperAdmin) {
          sendJson(res, 403, { error: 'Superadmin role required to reset bound devices.' });
          return;
        }
        const body = await readJsonBody(req);
        const cleared = resetLicenseDevices(body.id);
        sendJson(res, 200, { ok: true, cleared });
        return;
      }

      if (reqUrl.pathname === '/api/admin/users/update' && req.method === 'POST') {
        if (!actor.isSuperAdmin) {
          sendJson(res, 403, { error: 'Superadmin role required to modify users.' });
          return;
        }
        const body = await readJsonBody(req);
        const updated = updateUserAdmin(body.userId, body);
        if (!updated) {
          sendJson(res, 404, { error: 'User not found.' });
          return;
        }
        sendJson(res, 200, { ok: true, user: updated });
        return;
      }

      sendJson(res, 404, { error: 'Unknown admin endpoint' });
      return;
    }

    // Public Mobile QR Yard Capture endpoints (secured by unguessable 128-bit 30-min token)
    if (reqUrl.pathname === '/api/yard-capture/info' && req.method === 'GET') {
      const tok = reqUrl.searchParams.get('t') || '';
      const info = getYardCaptureSessionInfo(tok);
      if (!info) {
        sendJson(res, 404, { ok: false, error: 'QR session expired or invalid.' });
        return;
      }
      sendJson(res, 200, { ok: true, ...info });
      return;
    }

    if (reqUrl.pathname === '/api/yard-capture/upload' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req, 4 * 1024 * 1024);
        const saved = addYardCapturePhoto(body.token, body);
        sendJson(res, saved.ok ? 200 : saved.status || 400, saved);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Upload failed.' });
      }
      return;
    }

    // All remaining /api/* endpoints require a valid, non-expired, non-revoked license key
    if (reqUrl.pathname.startsWith('/api/')) {
      const actor = resolveRequestActor(req);
      const key = actor.rawLicense;
      const isCatalogLookup =
        reqUrl.pathname === '/api/parts/search' || reqUrl.pathname === '/api/catalog/search';
      const isLiveTextSearch =
        reqUrl.pathname === '/api/parts/search' &&
        Boolean(normalizeOemQuery(reqUrl.searchParams.get('q') || ''));

      const authCheck = verifyLicenseKey(key, {
        consumeSearch: isCatalogLookup,
        consumeLiveSearch: isLiveTextSearch,
        endpoint: reqUrl.pathname,
        deviceId: actor.deviceId,
      });
      if (!authCheck.valid) {
        const status =
          authCheck.code === 'DEVICE_LIMIT_REACHED'
            ? 403
            : authCheck.code === 'RATE_LIMITED' ||
                authCheck.code === 'WEEKLY_QUOTA_REACHED' ||
                authCheck.code === 'SEARCH_QUOTA_REACHED'
              ? 429
              : 401;
        sendJson(res, status, {
          error: authCheck.message,
          code: authCheck.code,
          weeklyLimit: authCheck.weeklyLimit,
          weeklyUsed: authCheck.weeklyUsed,
          weeklyRemaining: authCheck.weeklyRemaining,
          items: [],
        });
        return;
      }

      const ownerKey = actor.userRow?.id || authCheck.id;

      if (reqUrl.pathname === '/api/learning/profile' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, ...getAssessorLearningProfile(ownerKey) });
        return;
      }

      if (reqUrl.pathname === '/api/learning/feedback' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req, 512 * 1024);
          const panelRes = Array.isArray(body.panels)
            ? recordAssessorPanelFeedback(ownerKey, body.panels)
            : { ok: true, updated: 0 };
          const partsLearned = Array.isArray(body.parts)
            ? learnPrivateWorkshopParts(ownerKey, body.parts, body.sourceKind || 'assessor-feedback')
            : 0;
          sendJson(res, 200, {
            ok: true,
            updatedPriors: panelRes.updated,
            partsLearned,
            profile: getAssessorLearningProfile(ownerKey),
          });
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Learning update failed.' });
        }
        return;
      }

      if (reqUrl.pathname === '/api/learning/reset' && req.method === 'DELETE') {
        sendJson(res, 200, resetAssessorLearningProfile(ownerKey));
        return;
      }

      if (reqUrl.pathname === '/api/feedback' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req, 64 * 1024);
          const msg = String(body.message || '').trim();
          const missing = String(body.missingFeatures || '').trim();
          if (!msg && !missing && !body.rating) {
            sendJson(res, 400, { ok: false, error: 'Please include a rating, missing features, or feedback notes.' });
            return;
          }
          const saved = savePartnerFeedback({
            ownerKey,
            licenseId: authCheck.id || '',
            tier: authCheck.tier || '',
            clientName: actor.userRow?.full_name || authCheck.client || '',
            email: actor.userRow?.email || '',
            resellerCode: actor.userRow?.own_reseller_code || actor.userRow?.reseller_code || '',
            rating: Number(body.rating || 0),
            verdict: String(body.verdict || 'needs_tweaks'),
            missingFeatures: missing,
            message: msg,
          });
          notifyPartnerFeedback(saved);
          sendJson(res, 201, { ok: true, feedback: saved });
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Could not save feedback.' });
        }
        return;
      }

      const maxCap = getMaxResultsCapForTier(authCheck.tier);

      if (reqUrl.pathname === '/api/license/stack' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = redeemTopUpKeyIntoActiveLicense(authCheck.id, body.topUpKey);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (reqUrl.pathname === '/api/features/consume' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = consumeLicenseFeature(authCheck.id, authCheck.tier, String(body.featureKey || ''));
        sendJson(res, result.allowed ? 200 : 402, result);
        return;
      }

      if (reqUrl.pathname === '/api/quotes/auto-generate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const make = String(body.make || '').trim();
        const model = String(body.model || '').trim();
        const keywords = Array.isArray(body.keywords) ? body.keywords.map(String) : ['rear bumper', 'tailgate', 'tail lamp'];
        const matched = [];
        const seen = new Set();

        for (const kw of keywords.slice(0, 8)) {
          // Prefer local SQLite Master DB first (instant, 0 external quota)
          let hits = searchLocalCatalog({ q: kw, make, model, limit: 8 });
          if (hits.length === 0 && (make || model)) {
            hits = searchLocalCatalog({ q: kw, make, model: '', limit: 8 });
          }
          // Self-healing Live eBay AU fallback when brand/model has no local hits yet
          if (hits.length === 0 && make && isEbayConfigured()) {
            try {
              const live = await searchEbayAuParts({ q: kw, make, model, limit: 10 });
              if (Array.isArray(live?.items) && live.items.length > 0) {
                hits = live.items;
              }
            } catch {
              // Non-fatal
            }
          }
          // Prefer Genuine OEM upper-justified pricing so Not-At-Fault assessors never under-quote
          const oemFirst = hits.filter((x) => x.supplyType === 'OEM');
          const pool = oemFirst.length > 0 ? oemFirst : hits;
          pool.sort((a, b) => Number(b.priceAudExGst || 0) - Number(a.priceAudExGst || 0));
          const pick = pool.find((x) => x.partNo && !seen.has(x.partNo));
          if (pick) {
            seen.add(pick.partNo);
            matched.push({
              description: pick.description,
              partNo: pick.partNo,
              supplyType: pick.supplyType || 'OEM',
              supplier: pick.supplier || 'AU Master DB',
              priceAudExGst: Number(pick.priceAudExGst || 0),
              itemWebUrl: pick.itemWebUrl || '',
            });
          }
        }

        sendJson(res, 200, {
          ok: true,
          make,
          model,
          matchedCount: matched.length,
          parts: matched,
        });
        return;
      }

      if (reqUrl.pathname === '/api/vision/neural' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req, 8 * 1024 * 1024);
          const result = await analyzeNeuralVisionOnServer(body);
          sendJson(res, 200, result);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            detectedPanels: [],
            error: err instanceof Error ? err.message : 'Neural vision analysis failed.',
          });
        }
        return;
      }

      if (reqUrl.pathname === '/api/vision/analyze' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req, 8 * 1024 * 1024);
          const result = await analyzeDamagePayloadOnServer(body, {
            livePartsSearcher: isEbayConfigured() ? searchEbayAuParts : null,
            ownerKey,
          });
          sendJson(res, 200, result);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : 'Vision assessment failed.',
          });
        }
        return;
      }

      if (reqUrl.pathname === '/api/vision/diff' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req, 16 * 1024 * 1024);
          const result = await computeBeforeAfterDiff(body.baselineImageDataUrl, body.currentImageDataUrl);
          sendJson(res, result.ok ? 200 : 400, result);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : 'Before/After surface diff failed.',
          });
        }
        return;
      }

      if (reqUrl.pathname === '/api/quotes/parse-pdf' && req.method === 'POST') {
        const entitlementCheck = consumeLicenseFeature(authCheck.id, authCheck.tier, 'pdfAuditor');
        if (!entitlementCheck.allowed) {
          sendJson(res, 402, entitlementCheck);
          return;
        }
        try {
          const chunks = [];
          let totalBytes = 0;
          const MAX_PDF_BYTES = 10 * 1024 * 1024;
          await new Promise((resolve, reject) => {
            req.on('data', (chunk) => {
              totalBytes += chunk.length;
              if (totalBytes > MAX_PDF_BYTES) {
                reject(new Error('PDF file exceeds 10 MB limit.'));
                req.destroy();
                return;
              }
              chunks.push(chunk);
            });
            req.on('end', resolve);
            req.on('error', reject);
          });

          const rawBuf = Buffer.concat(chunks);
          let pdfBytes;
          const ctype = String(req.headers['content-type'] || '').toLowerCase();
          if (ctype.includes('application/json')) {
            const parsedBody = JSON.parse(rawBuf.toString('utf8'));
            const b64 = String(parsedBody.pdfBase64 || '').replace(/^data:[^;]+;base64,/, '');
            pdfBytes = new Uint8Array(Buffer.from(b64, 'base64'));
          } else {
            pdfBytes = new Uint8Array(rawBuf);
          }

          if (!pdfBytes || pdfBytes.length < 32) {
            sendJson(res, 400, { error: 'Empty or invalid PDF upload.' });
            return;
          }

          const parsedQuote = await parseAustralianQuotePdf(pdfBytes);
          // Automatically learn this workshop's private Capricorn/Pentana OEM prices (100% isolated by ownerKey)
          let learnedPrivateParts = 0;
          try {
            const pdfMake = String(parsedQuote?.header?.make || '').trim();
            const pdfModel = String(parsedQuote?.header?.model || '').trim();
            const pdfSupplier = String(parsedQuote?.header?.supplier || 'Capricorn Dealer PDF').trim();
            if (Array.isArray(parsedQuote?.parts) && parsedQuote.parts.length > 0) {
              learnedPrivateParts = learnPrivateWorkshopParts(
                ownerKey,
                parsedQuote.parts.map((p) => ({
                  partNo: p.partNo,
                  description: p.description,
                  make: pdfMake,
                  model: pdfModel,
                  supplyType: p.supplyType || 'OEM',
                  supplier: p.supplier || pdfSupplier,
                  unitPriceCents: p.unitPriceCents,
                  listRrpCents: p.unitListCents || 0,
                })),
                'capricorn-pdf'
              );
            }
          } catch {
            // Non-fatal
          }
          sendJson(res, 200, {
            ok: true,
            ...parsedQuote,
            learnedPrivateParts,
            entitlement: entitlementCheck,
          });
        } catch (err) {
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Failed to parse Australian quote PDF.',
          });
        }
        return;
      }

      if (reqUrl.pathname === '/api/workspace/sync' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, ...getWorkspaceSync(ownerKey) });
        return;
      }

      if (reqUrl.pathname === '/api/workspace/sync' && req.method === 'PUT') {
        try {
          const body = await readJsonBody(req, 12 * 1024 * 1024);
          const saved = saveWorkspaceSync(ownerKey, body);
          // Opportunistically learn verified OEM parts edited/saved by this workshop into its isolated memory
          try {
            if (Array.isArray(body.estimates)) {
              for (const est of body.estimates.slice(0, 10)) {
                if (Array.isArray(est?.parts) && est.parts.length > 0) {
                  learnPrivateWorkshopParts(
                    ownerKey,
                    est.parts.map((p) => ({
                      ...p,
                      make: est.header?.make || '',
                      model: est.header?.model || '',
                    })),
                    'quote-edit'
                  );
                }
              }
            }
          } catch {
            // Non-fatal
          }
          sendJson(res, 200, saved);
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Cloud sync failed.' });
        }
        return;
      }

      if (reqUrl.pathname === '/api/yard-capture/session' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const sess = createYardCaptureSession(ownerKey, body.vehicleLabel || '');
        sendJson(res, 200, {
          ok: true,
          ...sess,
          capturePath: `/yard-capture/?t=${sess.token}`,
        });
        return;
      }

      if (reqUrl.pathname === '/api/yard-capture/poll' && req.method === 'GET') {
        const tok = reqUrl.searchParams.get('token') || '';
        sendJson(res, 200, pollYardCapturePhotos(tok, ownerKey));
        return;
      }

      if (reqUrl.pathname === '/api/catalog/stats') {
        sendJson(res, 200, getMasterStats());
        return;
      }

      if (reqUrl.pathname === '/api/vehicles/makes') {
        sendJson(res, 200, { makes: listMakes() });
        return;
      }

      if (reqUrl.pathname === '/api/vehicles/models') {
        const make = reqUrl.searchParams.get('make') || '';
        sendJson(res, 200, { make, models: listModelsByMake(make) });
        return;
      }

      if (reqUrl.pathname === '/api/catalog/search') {
        const q = reqUrl.searchParams.get('q') || '';
        const make = reqUrl.searchParams.get('make') || '';
        const model = reqUrl.searchParams.get('model') || '';
        // Block unrestricted full-table dump queries for non-ADMIN keys
        if (authCheck.tier !== 'ADMIN' && !q.trim() && !make.trim() && !model.trim()) {
          sendJson(res, 400, { error: 'Specify a part number, make, or model to search.', items: [] });
          return;
        }
        const limit = Math.min(maxCap, Math.max(1, Number(reqUrl.searchParams.get('limit') || maxCap)));
        sendJson(res, 200, {
          weeklyLimit: authCheck.weeklyLimit,
          weeklyUsed: authCheck.weeklyUsed,
          weeklyRemaining: authCheck.weeklyRemaining,
          items: searchLocalCatalog({ q, make, model, limit }),
        });
        return;
      }

      if (reqUrl.pathname === '/api/parts/search') {
        const q = reqUrl.searchParams.get('q') || '';
        const make = reqUrl.searchParams.get('make') || '';
        const model = reqUrl.searchParams.get('model') || '';
        const strictMake = reqUrl.searchParams.get('strictMake') === '1';
        const limit = Math.min(maxCap, Math.max(1, Number(reqUrl.searchParams.get('limit') || maxCap)));
        const bypassCache = reqUrl.searchParams.get('fresh') === '1';

        try {
          const result = await searchEbayAuParts({ q, make, model, limit, bypassCache, strictMake });
          // Prepend this workshop's own private learned Capricorn/dealer parts (strictly isolated by ownerKey)
          const privHits = searchPrivateWorkshopParts(ownerKey, { q, make, model, limit: 8 });
          const seenPartNos = new Set(privHits.map((p) => p.partNo));
          const mergedRaw = [
            ...privHits,
            ...(result.items || []).filter((it) => !seenPartNos.has(it.partNo)),
          ];
          const mergedItems = (
            strictMake && make
              ? mergedRaw.filter((it) => !hasForeignMakeInTitle(it.description, make))
              : mergedRaw
          ).slice(0, limit);
          sendJson(res, 200, {
            ...result,
            items: mergedItems,
            privateHitsCount: privHits.length,
            weeklyLimit: authCheck.weeklyLimit,
            weeklyUsed: authCheck.weeklyUsed,
            weeklyRemaining: authCheck.weeklyRemaining,
          });
        } catch (err) {
          sendJson(res, 502, {
            error: err instanceof Error ? err.message : 'eBay AU lookup failed',
            items: [],
          });
        }
        return;
      }

      sendJson(res, 404, { error: 'Unknown API endpoint' });
      return;
    }

    // Serve built Astro frontend (dist/) for unified production deployment
    serveStaticDist(reqUrl, res);
  });

  server.listen(PORT, HOST, () => {
    console.log(`[AutoQuote AU] Full-Stack Licensed Platform listening on http://${HOST}:${PORT} (${EBAY_ENV})`);
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer();
}
