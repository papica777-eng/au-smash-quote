import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const wasmPath = path.join(root, 'public', 'wasm', 'smash_quote_engine.wasm');
const distDir = path.join(root, 'dist');

async function loadWasm() {
  const bytes = fs.readFileSync(wasmPath);
  const { instance } = await WebAssembly.instantiate(bytes);
  return instance.exports;
}

function callStringFn(ex, fnName, text) {
  const bytes = new TextEncoder().encode(text);
  const ptr = ex.alloc(bytes.length);
  try {
    new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
    return ex[fnName](ptr, bytes.length);
  } finally {
    ex.dealloc(ptr, bytes.length);
  }
}

test('Rust/Wasm smash_quote_engine matches Estimate #107 to the exact cent and validates VINs', async () => {
  assert.ok(fs.existsSync(wasmPath), 'Compiled smash_quote_engine.wasm must exist in public/wasm/');
  const ex = await loadWasm();

  // Real Estimate #107 (Mitsubishi Outlander ZL MY19)
  const rr = 392500n;
  const repair = 125000n;
  const paint = 332500n;
  const parts = 768884n;
  const markup = ex.calc_markup_cents(parts, 0);
  const other = 71000n;

  assert.equal(markup, 0n);
  assert.equal(ex.calc_quote_ex_gst_cents(rr, repair, paint, parts, markup, other), 1689884n);
  assert.equal(ex.calc_au_gst_ex_cents(1689884n), 168988n);
  assert.equal(ex.calc_quote_grand_total_cents(rr, repair, paint, parts, markup, other), 1858872n);

  // Parking sensors: 2 × $499.92 = $999.84
  assert.equal(ex.calc_part_line_cents(49992n, 2), 99984n);
  // 15.00% markup on $7,688.84 = $1,153.33
  assert.equal(ex.calc_markup_cents(768884n, 1500), 115333n);
  // 2.50 hrs × $110.00/hr = $275.00
  assert.equal(ex.calc_labour_line_cents(250, 11000n), 27500n);
  // Excess deduction: $18,588.72 - $750.00 = $17,838.72
  assert.equal(ex.calc_net_insurer_cents(1858872n, 75000n), 1783872n);

  // ISO-3779 VIN validation
  assert.equal(callStringFn(ex, 'validate_vin_iso3779', 'JMFXTGF8WKZ010280'), 1);
  assert.equal(callStringFn(ex, 'validate_vin_iso3779', '1HGCM82633A004352'), 2);
  assert.equal(callStringFn(ex, 'validate_vin_iso3779', 'JMFXTGF8OKZ010280'), 0);
  assert.equal(callStringFn(ex, 'validate_vin_iso3779', 'TOO_SHORT'), 0);

  // Deterministic 64-bit FNV-1a integrity hash
  const h1 = BigInt.asUintN(64, callStringFn(ex, 'fnv1a_quote_hash', '107|JMFXTGF8WKZ010280|1858872'));
  const h2 = BigInt.asUintN(64, callStringFn(ex, 'fnv1a_quote_hash', '107|JMFXTGF8WKZ010280|1858872'));
  assert.equal(h1, h2);
  assert.ok(h1 > 0n);
});

test('Astro production build outputs clean dist/ with Zero-Trust pre-auth shell and Wasm binary', () => {
  const indexHtmlPath = path.join(distDir, 'index.html');
  assert.ok(fs.existsSync(indexHtmlPath), 'dist/index.html must exist after npm run build');
  const html = fs.readFileSync(indexHtmlPath, 'utf8');

  assert.match(html, /AutoQuote AU/);
  assert.match(html, /Verifying cryptographic license session/);
  assert.doesNotMatch(html, /LYLE B JONES/, 'Pre-auth SSR HTML must not leak estimate owner PII');
  assert.doesNotMatch(html, /\b(TODO|FIXME)\b|lorem ipsum/i);

  for (const rel of ['wasm/smash_quote_engine.wasm', 'favicon.svg']) {
    assert.ok(fs.existsSync(path.join(distDir, rel)), `Missing dist asset: ${rel}`);
  }
});

test('HMAC-SHA256 license engine issues, verifies, rejects tampered, and revokes keys', async () => {
  const { issueLicenseKey, verifyLicenseKey, revokeLicenseById } = await import('../server/license.mjs');
  const issued = issueLicenseKey({
    id: 'TEST-UNIT-01',
    client: 'Automated Test Assessor',
    tier: 'TRIAL',
    hours: 2,
    maxLiveSearches: 5,
  });

  assert.ok(issued.key.startsWith('AQAU-'));
  const ok = verifyLicenseKey(issued.key);
  assert.equal(ok.valid, true);
  assert.equal(ok.client, 'Automated Test Assessor');

  // Tampered key must fail
  const tampered = `${issued.key.slice(0, -4)}XXXX`;
  const bad = verifyLicenseKey(tampered);
  assert.equal(bad.valid, false);
  assert.equal(bad.code, 'INVALID_SIGNATURE');

  // Revoked key must fail
  assert.equal(revokeLicenseById('TEST-UNIT-01'), true);
  const rev = verifyLicenseKey(issued.key);
  assert.equal(rev.valid, false);
  assert.equal(rev.code, 'LICENSE_REVOKED');

  // Rolling 7-day weekly quota enforcement (anti-harvesting protection)
  const quotaKey = issueLicenseKey({
    id: `TEST-WEEKLY-${Date.now()}`,
    client: 'Quota Test',
    tier: 'TRIAL',
    hours: 2,
    weeklyLimit: 2,
    maxLiveSearches: 10,
  });
  const q1 = verifyLicenseKey(quotaKey.key, { consumeSearch: true, endpoint: '/api/parts/search' });
  const q2 = verifyLicenseKey(quotaKey.key, { consumeSearch: true, endpoint: '/api/parts/search' });
  const q3 = verifyLicenseKey(quotaKey.key, { consumeSearch: true, endpoint: '/api/parts/search' });
  assert.equal(q1.valid, true);
  assert.equal(q1.weeklyRemaining, 1);
  assert.equal(q2.valid, true);
  assert.equal(q2.weeklyRemaining, 0);
  assert.equal(q3.valid, false);
  assert.equal(q3.code, 'WEEKLY_QUOTA_REACHED');
});

test('eBay AU proxy normalizes Australian smash-quote prefixes (MI-, TY-, MZ-) cleanly', async () => {
  const { normalizeOemQuery } = await import('../server/ebay-au-proxy.mjs');
  assert.equal(normalizeOemQuery('MI-6410F220'), '6410F220');
  assert.equal(normalizeOemQuery('TY-521190K992'), '521190K992');
  assert.equal(normalizeOemQuery('MZ-KB8A50221CBB'), 'KB8A50221CBB');
  assert.equal(normalizeOemQuery('2019 Outlander rear bumper'), '2019 Outlander rear bumper');
});
