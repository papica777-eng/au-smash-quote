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
  getMasterStats,
  listMakes,
  listModelsByMake,
  searchLocalCatalog,
  upsertCatalogItems,
} from './db.mjs';
import { getMaxResultsCapForTier, verifyLicenseKey } from './license.mjs';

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
const EBAY_ENV = (process.env.EBAY_ENV || 'production').toLowerCase();
const APP_ID = process.env.EBAY_PRD_APP_ID || '';
const CERT_ID = process.env.EBAY_PRD_CERT_ID || '';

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
  const stripped = cleaned.replace(/\b(MI|TY|MZ|FD|HY|KI|SU|SB|HO|NI|VW|BM|MB|AU|IS|LD|MG)-([A-Z0-9]{4,})/gi, '$2');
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

function extractPartNoFromTitle(title, fallbackQuery) {
  const qNorm = normalizeOemQuery(fallbackQuery).toUpperCase();
  if (/^[A-Z0-9-]{6,18}$/.test(qNorm) && /\d/.test(qNorm)) {
    return qNorm;
  }
  const match = String(title || '')
    .toUpperCase()
    .match(/\b([0-9]{4,5}[A-Z]{1,2}[0-9]{2,4}[A-Z0-9]{0,3}|[A-Z]{2,4}[0-9]{4,}[A-Z0-9-]*)\b/);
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

export async function searchEbayAuParts({ q = '', make = '', model = '', limit = 25, bypassCache = false }) {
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
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key, X-AutoQuote-License',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16_384) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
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
  if (!fullPath.startsWith(DIST_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    fullPath = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=3600';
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

export function startServer() {
  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key, X-AutoQuote-License',
      });
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

    // Public endpoints: /api/health and /api/auth/verify
    if (reqUrl.pathname === '/api/health') {
      try {
        await getAccessToken();
        sendJson(res, 200, {
          ok: true,
          platform: 'AutoQuote AU (autoquote.digitalworldau.com)',
          marketplace: 'EBAY_AU',
          env: EBAY_ENV,
          appIdConfigured: Boolean(APP_ID),
          masterDb: getMasterStats(),
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (reqUrl.pathname === '/api/auth/verify' && (req.method === 'POST' || req.method === 'GET')) {
      const body = req.method === 'POST' ? await readJsonBody(req) : {};
      const key = String(body.key || extractLicenseHeader(req) || '').trim();
      const check = verifyLicenseKey(key, { consumeLiveSearch: false });
      sendJson(res, check.valid ? 200 : 401, check);
      return;
    }

    // All remaining /api/* endpoints require a valid, non-expired, non-revoked license key
    if (reqUrl.pathname.startsWith('/api/')) {
      const key = extractLicenseHeader(req);
      const isCatalogLookup =
        reqUrl.pathname === '/api/parts/search' || reqUrl.pathname === '/api/catalog/search';
      const isLiveTextSearch =
        reqUrl.pathname === '/api/parts/search' &&
        Boolean(normalizeOemQuery(reqUrl.searchParams.get('q') || ''));

      const authCheck = verifyLicenseKey(key, {
        consumeSearch: isCatalogLookup,
        consumeLiveSearch: isLiveTextSearch,
        endpoint: reqUrl.pathname,
      });
      if (!authCheck.valid) {
        const status =
          authCheck.code === 'RATE_LIMITED' ||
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

      const maxCap = getMaxResultsCapForTier(authCheck.tier);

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
        const limit = Math.min(maxCap, Math.max(1, Number(reqUrl.searchParams.get('limit') || maxCap)));
        const bypassCache = reqUrl.searchParams.get('fresh') === '1';

        try {
          const result = await searchEbayAuParts({ q, make, model, limit, bypassCache });
          sendJson(res, 200, {
            ...result,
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
