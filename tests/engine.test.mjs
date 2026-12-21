import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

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

  // .soul Insurer Write-Off & Market Variance Wasm kernel
  assert.equal(ex.eval_writeoff_ratio_bps(1858872n, 2500000n), 7435);
  assert.equal(ex.eval_insurer_writeoff_status(1858872n, 2500000n, 6500), 2);
  assert.equal(ex.eval_insurer_writeoff_status(1858872n, 4000000n, 6500), 0);
  assert.equal(ex.eval_price_variance_bps(125000n, 100000n), 2500);

  // ATO Modulus-89 ABN validator
  assert.equal(callStringFn(ex, 'validate_abn_ato_mod89', '45 652 310 793'), 1);
  assert.equal(callStringFn(ex, 'validate_abn_ato_mod89', '45 652 310 794'), 0);

  // Bare-metal Scharr 3x3 Damage Pixel Analyzer via Wasm
  const w = 16;
  const h = 16;
  const inPtr = ex.alloc(w * h * 4);
  const outPtr = ex.alloc(w * h * 4);
  try {
    const view = new Uint8Array(ex.memory.buffer, inPtr, w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = ((x * 3 + y * 5) % 4) < 2 ? 240 : 20;
        view[i] = v; view[i + 1] = v; view[i + 2] = v; view[i + 3] = 255;
      }
    }
    const packed = ex.analyze_damage_pixels_scharr(inPtr, w, h, outPtr);
    const tier = Number((packed >> 32n) & 0xFFn);
    assert.ok(tier >= 1, 'Wasm Scharr pixel analyzer must detect crumpled pattern');
  } finally {
    ex.dealloc(inPtr, w * h * 4);
    ex.dealloc(outPtr, w * h * 4);
  }
});

test('Astro production build outputs clean dist/ with instant SSR Landing SEO & Wasm binary', () => {
  const indexHtmlPath = path.join(distDir, 'index.html');
  assert.ok(fs.existsSync(indexHtmlPath), 'dist/index.html must exist after npm run build');
  const html = fs.readFileSync(indexHtmlPath, 'utf8');

  assert.match(html, /AutoQuote AU/);
  assert.match(html, /Stop Quoting at 9 PM/);
  assert.match(html, /Capricorn/);
  assert.match(html, /GTM-KHPCXK3R/);
  assert.match(html, /SoftwareApplication/);
  assert.doesNotMatch(html, /Verifying cryptographic license/, 'SSR landing must render full marketing HTML instead of a blocking license spinner');
  assert.doesNotMatch(html, /LYLE B JONES/, 'Pre-auth SSR HTML must not leak estimate owner PII');
  assert.doesNotMatch(html, /\b(TODO|FIXME)\b|lorem ipsum/i);

  for (const rel of ['wasm/smash_quote_engine.wasm', 'wasm/aeterna_zig_damage_cv.wasm', 'favicon.svg']) {
    assert.ok(fs.existsSync(path.join(distDir, rel)), `Missing dist asset: ${rel}`);
  }

  for (const slug of [
    'smash-repair-quoting-software-australia',
    'capricorn-pdf-quote-auditor',
    'motor-assessor-software-australia',
    'ibodyshop-estimage-companion',
    'smash-repair-software-melbourne',
  ]) {
    const seoHtmlPath = path.join(distDir, slug, 'index.html');
    assert.ok(fs.existsSync(seoHtmlPath), `Missing static SEO landing page: ${slug}/index.html`);
    const seoHtml = fs.readFileSync(seoHtmlPath, 'utf8');
    assert.match(seoHtml, new RegExp(`rel="canonical" href="https://autoquoteservice\\.com\\.au/${slug}/"`));
    assert.match(seoHtml, /FAQPage/);
    assert.match(seoHtml, /BreadcrumbList/);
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

  // First-login timer activation works for paid monthly tiers too (e.g. PRO 720h = 30 days)
  const { getMasterDb } = await import('../server/db.mjs');
  const proFirstLogin = issueLicenseKey({
    id: `TEST-PRO-FIRST-${Date.now()}`,
    client: 'First Login PRO Client',
    tier: 'PRO',
    hours: 720,
    weeklyLimit: 400,
    activateOnFirstLogin: true,
  });
  try {
    const db = getMasterDb();
    const beforeRow = db.prepare(`SELECT activated_at, duration_seconds FROM licenses WHERE id = ?`).get(proFirstLogin.id);
    assert.equal(beforeRow.activated_at, '', 'Key must remain unactivated before first login');
    assert.equal(beforeRow.duration_seconds, 720 * 3600);

    const firstUse = verifyLicenseKey(proFirstLogin.key, { deviceId: 'HWID-PC-1' });
    assert.equal(firstUse.valid, true);
    assert.ok(firstUse.remainingSeconds > 29 * 86400 && firstUse.remainingSeconds <= 30 * 86400);

    // PRO allows 2 PCs -> 2nd PC passes, 3rd PC blocked by HWID seat lock!
    const secondPc = verifyLicenseKey(proFirstLogin.key, { deviceId: 'HWID-PC-2' });
    assert.equal(secondPc.valid, true);
    const thirdPc = verifyLicenseKey(proFirstLogin.key, { deviceId: 'HWID-PC-3' });
    assert.equal(thirdPc.valid, false);
    assert.equal(thirdPc.code, 'DEVICE_LIMIT_REACHED');

    const { resetLicenseDevices, consumeLicenseFeature } = await import('../server/license.mjs');
    assert.equal(resetLicenseDevices(proFirstLogin.id), 2);
    const afterReset = verifyLicenseKey(proFirstLogin.key, { deviceId: 'HWID-PC-3' });
    assert.equal(afterReset.valid, true);

    // Tier feature gating: TRIAL gets 1 free taste of pdfAuditor, 2nd attempt requires PRO
    const trialTaste1 = consumeLicenseFeature(quotaKey.id, 'TRIAL', 'pdfAuditor');
    assert.equal(trialTaste1.allowed, true);
    assert.equal(trialTaste1.wasFreeTaste, true);
    assert.equal(trialTaste1.remaining, 0);
    const trialTaste2 = consumeLicenseFeature(quotaKey.id, 'TRIAL', 'pdfAuditor');
    assert.equal(trialTaste2.allowed, false);
    assert.equal(trialTaste2.code, 'FEATURE_UPGRADE_REQUIRED');
    assert.equal(trialTaste2.requiredTier, 'PRO');
    // Locked on TRIAL: restApiConnectors -> 0 allowed
    const trialRest = consumeLicenseFeature(quotaKey.id, 'TRIAL', 'restApiConnectors');
    assert.equal(trialRest.allowed, false);
    // Unlimited on PRO: pdfAuditor always allowed
    const proAudit = consumeLicenseFeature(proFirstLogin.id, 'PRO', 'pdfAuditor');
    assert.equal(proAudit.allowed, true);
    assert.equal(proAudit.unlimited, true);

    const afterRow = db.prepare(`SELECT activated_at FROM licenses WHERE id = ?`).get(proFirstLogin.id);
    assert.ok(afterRow.activated_at.length > 10, 'First login must stamp activated_at');
  } finally {
    const db = getMasterDb();
    db.prepare(`DELETE FROM license_feature_usage WHERE license_id IN (?, ?)`).run(proFirstLogin.id, quotaKey.id);
    db.prepare(`DELETE FROM license_devices WHERE license_id = ?`).run(proFirstLogin.id);
    db.prepare(`DELETE FROM licenses WHERE id = ?`).run(proFirstLogin.id);
  }
});

test('eBay AU proxy normalizes Australian smash-quote prefixes (MI-, TY-, MZ-) cleanly', async () => {
  const { normalizeOemQuery } = await import('../server/ebay-au-proxy.mjs');
  assert.equal(normalizeOemQuery('MI-6410F220'), '6410F220');
  assert.equal(normalizeOemQuery('TY-521190K992'), '521190K992');
  assert.equal(normalizeOemQuery('MZ-KB8A50221CBB'), 'KB8A50221CBB');
  assert.equal(normalizeOemQuery('2019 Outlander rear bumper'), '2019 Outlander rear bumper');
});

test('SaaS Auth, RBAC Admin Updates, and Stripe AUD Fulfillment with 25% Partner Commission', async () => {
  const { getMasterDb } = await import('../server/db.mjs');
  const { registerAccount, loginWithEmailPassword, resolveSessionUser, updateUserAdmin } = await import('../server/auth.mjs');
  const { updateLicenseAdmin, verifyLicenseKey } = await import('../server/license.mjs');
  const { fulfillPaidCheckoutRecord, listPaymentsAndCommissions } = await import('../server/stripe.mjs');

  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const email = `test.assessor.${unique}@digitalworldau.test`;
  const partnerCode = `PARTNER_${unique.toUpperCase()}`;
  const fakeStripeSessionId = `cs_test_${unique}`;
  let createdUserId = '';
  let createdLicIds = [];

  try {
    // 1. Register new assessor -> auto-issues 2h TRIAL + session token
    const reg = registerAccount({
      email,
      password: 'SecurePassword2026!',
      fullName: 'Test Melbourne Assessor',
      companyName: 'Melbourne Crash Assessments',
      abn: '12 345 678 901',
      phone: '+61 400 000 000',
      resellerCode: partnerCode,
    });
    assert.equal(reg.ok, true);
    assert.ok(reg.sessionToken.startsWith('aqses_'));
    assert.ok(reg.licenseKey.startsWith('AQAU-'));
    assert.equal(reg.license.tier, 'TRIAL');
    assert.equal(reg.license.weeklyLimit, 25);
    createdUserId = reg.user.id;
    createdLicIds.push(reg.license.id);

    // 2. Duplicate registration rejected
    const dup = registerAccount({ email, password: 'SecurePassword2026!', fullName: 'Dup User' });
    assert.equal(dup.ok, false);

    // 3. Login verification & session resolution
    const badLogin = loginWithEmailPassword({ email, password: 'WrongPassword!' });
    assert.equal(badLogin.ok, false);
    const okLogin = loginWithEmailPassword({ email, password: 'SecurePassword2026!' });
    assert.equal(okLogin.ok, true);
    const resolved = resolveSessionUser(okLogin.sessionToken);
    assert.equal(resolved.email, email);

    // 4. Superadmin promotes user to RESELLER with own partner code
    const promoted = updateUserAdmin(createdUserId, { role: 'RESELLER', ownResellerCode: 'JUSTIN_TEST' });
    assert.equal(promoted.role, 'RESELLER');
    assert.equal(promoted.ownResellerCode, 'JUSTIN_TEST');

    // 5. Superadmin adjusts license tier, weekly limit, and extends +720h
    const upgraded = updateLicenseAdmin(reg.license.id, {
      tier: 'PRO',
      weeklyLimit: 400,
      extendHours: 720,
    });
    assert.equal(upgraded.tier, 'PRO');
    assert.equal(upgraded.weekly_limit, 400);
    const verifiedPro = verifyLicenseKey(reg.licenseKey);
    assert.equal(verifiedPro.valid, true);
    assert.equal(verifiedPro.tier, 'PRO');
    assert.equal(verifiedPro.weeklyLimit, 400);
    assert.ok(verifiedPro.remainingSeconds > 25 * 86400, 'Extended license should have >25 days remaining');

    // 6. Stripe AUD Checkout fulfillment (idempotent) + 25% partner commission
    const fulfilled1 = fulfillPaidCheckoutRecord({
      id: fakeStripeSessionId,
      amount_total: 44900,
      customer_email: email,
      metadata: {
        plan_tier: 'PRO',
        user_id: createdUserId,
        client_name: 'Melbourne Crash Assessments',
        reseller_code: partnerCode,
      },
    });
    assert.equal(fulfilled1.alreadyFulfilled, false);
    assert.equal(fulfilled1.tier, 'PRO');
    assert.ok(fulfilled1.licenseKey.startsWith('AQAU-'));
    createdLicIds.push(fulfilled1.licenseId);

    const fulfilled2 = fulfillPaidCheckoutRecord({ id: fakeStripeSessionId, metadata: {} });
    assert.equal(fulfilled2.alreadyFulfilled, true);
    assert.equal(fulfilled2.licenseKey, fulfilled1.licenseKey);

    const commReport = listPaymentsAndCommissions(partnerCode);
    assert.equal(commReport.totalPaidAudCents, 44900);
    assert.equal(commReport.totalCommissionAudCents, Math.round(44900 * 0.25));

    // 7. Stacking a 2nd 30-day key + Stripe renewal accumulates total days (30 + 30 + 30 = ~90 days)
    const { issueLicenseKey, redeemTopUpKeyIntoActiveLicense } = await import('../server/license.mjs');
    const topUpKey = issueLicenseKey({
      id: `TEST-TOPUP-${unique}`,
      client: 'TopUp Voucher',
      tier: 'TEAM',
      hours: 720,
      activateOnFirstLogin: true,
    });
    createdLicIds.push(topUpKey.id);

    const stackedKey = redeemTopUpKeyIntoActiveLicense(fulfilled1.licenseId, topUpKey.key);
    assert.equal(stackedKey.ok, true);
    assert.equal(stackedKey.tier, 'TEAM', 'Stacking higher tier must promote active license to TEAM');
    assert.ok(stackedKey.remainingDays >= 59 && stackedKey.remainingDays <= 61, `Expected ~60 days, got ${stackedKey.remainingDays}`);

    // Double-redeem of the same top-up key must be rejected
    const doubleRedeem = redeemTopUpKeyIntoActiveLicense(fulfilled1.licenseId, topUpKey.key);
    assert.equal(doubleRedeem.ok, false);

    // Stripe renewal on existing_license_id stacks another +30 days -> ~90 days!
    const renewalStripeId = `cs_test_renew_${unique}`;
    const renewed = fulfillPaidCheckoutRecord({
      id: renewalStripeId,
      amount_total: 44900,
      customer_email: email,
      metadata: {
        plan_tier: 'PRO',
        existing_license_id: fulfilled1.licenseId,
      },
    });
    assert.equal(renewed.stacked, true);
    assert.equal(renewed.licenseId, fulfilled1.licenseId);
    assert.equal(renewed.tier, 'TEAM', 'Renewal must never downgrade existing TEAM tier');
    assert.ok(renewed.remainingDays >= 89 && renewed.remainingDays <= 91, `Expected ~90 days, got ${renewed.remainingDays}`);
    const dbCleanup = getMasterDb();
    dbCleanup.prepare(`DELETE FROM payments WHERE stripe_session_id = ?`).run(renewalStripeId);
    dbCleanup.prepare(`DELETE FROM license_credit_log WHERE license_id = ?`).run(fulfilled1.licenseId);
  } finally {
    const db = getMasterDb();
    if (createdUserId) {
      db.prepare(`DELETE FROM user_sessions WHERE user_id = ?`).run(createdUserId);
      db.prepare(`DELETE FROM users WHERE id = ?`).run(createdUserId);
    }
    db.prepare(`DELETE FROM payments WHERE stripe_session_id = ?`).run(fakeStripeSessionId);
    for (const lid of createdLicIds) {
      db.prepare(`DELETE FROM license_search_log WHERE license_id = ?`).run(lid);
      db.prepare(`DELETE FROM licenses WHERE id = ?`).run(lid);
    }
  }
});

test('1-Click Australian PDF Quote Parser extracts real Estimate #107 PDF cleanly', async () => {
  const samplePdfPath = 'C:\\Users\\papic\\Desktop\\MITSUBISHI OUTLANDER QUOTE.pdf';
  if (!fs.existsSync(samplePdfPath)) return; // Skip cleanly on CI/Akash without Desktop file
  const { parseAustralianQuotePdf } = await import('../server/pdf-parser.mjs');
  const bytes = new Uint8Array(fs.readFileSync(samplePdfPath));
  const parsed = await parseAustralianQuotePdf(bytes);

  assert.equal(parsed.totalPages, 2);
  assert.equal(parsed.header.estimateNo, '107');
  assert.equal(parsed.header.vin, 'JMFXTGF8WKZ010280');
  assert.equal(parsed.header.regNo, 'BCC298');
  assert.equal(parsed.summary.partsCount, 12);
  assert.equal(parsed.summary.partsQuotedTotalCents, 768884);
  assert.equal(parsed.summary.quotedGrandTotalCents, 1858872);

  const sensors = parsed.parts.find((p) => p.partNo === 'MI-8651A253WB');
  assert.ok(sensors, 'Must extract MI-8651A253WB parking sensors');
  assert.equal(sensors.qty, 2);
  assert.equal(sensors.unitPriceCents, 49992);
});

test('Polyglot Vision Pipeline: Zig 0.15 Wasm 3D-CV -> Rust/Mojo Bayesian Tensor -> Gleam 1.16 BFT Consensus -> Server OEM Matcher', async () => {
  // 1. Load compiled Zig 0.15 Wasm 3D Differential Geometry binary
  const zigWasmPath = path.join(root, 'public', 'wasm', 'aeterna_zig_damage_cv.wasm');
  assert.ok(fs.existsSync(zigWasmPath), 'Compiled aeterna_zig_damage_cv.wasm must exist');
  const zigBytes = fs.readFileSync(zigWasmPath);
  const { instance: zigInst } = await WebAssembly.instantiate(zigBytes);
  const zig = zigInst.exports;

  const w = 96;
  const h = 64;
  const inPtr = zig.get_input_rgba_ptr();
  const outPtr = zig.get_overlay_rgba_ptr();
  const regPtr = zig.get_regions_ptr();
  const sumPtr = zig.get_summary_ptr();
  const rgba = new Uint8Array(zig.memory.buffer, inPtr, w * h * 4);

  // 1a. Smooth glossy undamaged car panel -> 0 regions, low severity
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      rgba[idx] = 28 + Math.floor(x / 3);
      rgba[idx + 1] = 85 + Math.floor(y / 3);
      rgba[idx + 2] = 175;
      rgba[idx + 3] = 255;
    }
  }
  const smoothRegs = zig.analyze_damage_frame(w, h, 0);
  const smoothSeverity = new Uint32Array(zig.memory.buffer, sumPtr, 16)[0];
  assert.equal(smoothRegs, 0, 'Undamaged glossy panel must produce 0 damage bounding boxes');
  assert.ok(smoothSeverity < 1800, `Smooth severity expected < 1800 bps, got ${smoothSeverity}`);

  // 1b. Heavy localized Rear Bumper + Tailgate crush cavity + bare-metal scrape
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (x >= 24 && x <= 72 && y >= 26 && y <= 56) {
        const jag = (x * 5 + y * 7) % 4;
        const v = jag === 0 ? 240 : jag === 1 ? 16 : jag === 2 ? 150 : 32;
        rgba[idx] = v;
        rgba[idx + 1] = v;
        rgba[idx + 2] = v;
        rgba[idx + 3] = 255;
      }
    }
  }
  const crushRegs = zig.analyze_damage_frame(w, h, 0);
  const crushSummary = new Uint32Array(new Uint32Array(zig.memory.buffer, sumPtr, 20));
  assert.ok(crushRegs >= 1, 'Crumpled collision frame must localize >= 1 damage bounding box');
  assert.ok(crushSummary[0] > smoothSeverity * 2, `Crumpled severity (${crushSummary[0]}) must far exceed smooth baseline (${smoothSeverity})`);
  assert.equal(crushSummary[19], 0x3f, '.soul v5.0 optical anti-hallucination directives must be active (0x3F)');

  // 1c. Real spare-tyre photo regression (b60a3faf1f013b7933fc289bc9ec63a2_33.jpg)
  const spareTyrePhoto = path.join(root, 'tests', 'benchmark_corpus', 'crashed_images', 'b60a3faf1f013b7933fc289bc9ec63a2_33.jpg');
  if (fs.existsSync(spareTyrePhoto)) {
    const rw = 320;
    const rh = 160;
    const rawRgba = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', spareTyrePhoto, '-vf', `scale=${rw}:${rh}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-frames:v', '1', 'pipe:1'],
      { maxBuffer: 8 * 1024 * 1024 }
    );
    new Uint8Array(zig.memory.buffer, inPtr, rw * rh * 4).set(new Uint8Array(rawRgba));
    const spareRegs = zig.analyze_damage_frame(rw, rh, 0);
    const spareSummary = new Uint32Array(new Uint32Array(zig.memory.buffer, sumPtr, 20));
    const spareBoxes = new Uint32Array(new Uint32Array(zig.memory.buffer, regPtr, Math.min(8, spareRegs) * 12));
    assert.ok(spareSummary[18] >= 1, `SOUL-VIS-02 must detect and exclude the spare tyre (got wheels=${spareSummary[18]})`);
    assert.ok(spareRegs >= 1, 'SOUL-VIS-03 must localize real damage on fender/bumper above wheel');
    let hitFender = false;
    for (let bi = 0; bi < Math.min(8, spareRegs); bi++) {
      const b = bi * 12;
      const bx0 = spareBoxes[b + 0];
      const by0 = spareBoxes[b + 1];
      const bx1 = spareBoxes[b + 2];
      const by1 = spareBoxes[b + 3];
      const cx = (bx0 + bx1) / 2;
      const cy = (by0 + by1) / 2;
      assert.ok(
        !(cx >= 340 && cx <= 550 && cy >= 560 && cy <= 880 && (bx1 - bx0) < 350),
        `Bounding box #${bi + 1} (${bx0},${by0})-(${bx1},${by1}) must not lock onto the spare tyre hub!`
      );
      if (by0 < 580 && by1 < 780) hitFender = true;
    }
    assert.ok(hitFender, 'At least one damage box must lock onto the crushed front fender/bumper corner (y < 580)');
    // Re-run crush frame to restore zig memory for downstream steps
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (x >= 24 && x <= 72 && y >= 26 && y <= 56) {
          const jag = (x * 5 + y * 7) % 4;
          const v = jag === 0 ? 240 : jag === 1 ? 16 : jag === 2 ? 150 : 32;
          rgba[idx] = v;
          rgba[idx + 1] = v;
          rgba[idx + 2] = v;
          rgba[idx + 3] = 255;
        } else {
          rgba[idx] = 28 + Math.floor(x / 3);
          rgba[idx + 1] = 85 + Math.floor(y / 3);
          rgba[idx + 2] = 175;
          rgba[idx + 3] = 255;
        }
      }
    }
    zig.analyze_damage_frame(w, h, 0);
  }

  // Verify 3D Tangent-Space Normal Map (mode 1) and HBAO Cavity Map (mode 2)
  assert.equal(zig.render_forensic_overlay(1), 1);
  const normOverlay = new Uint8Array(zig.memory.buffer, outPtr, w * h * 4);
  assert.ok(normOverlay[3] >= 200, '3D Normal Map overlay alpha must be populated');
  assert.equal(zig.render_forensic_overlay(2), 1);

  const zigRegionsCopy = new Uint32Array(
    new Uint32Array(zig.memory.buffer, regPtr, Math.min(8, crushRegs) * 12)
  );

  // 2. Pipe Zig localized bounding boxes directly into Rust/Wasm Mojo Bayesian Panel Tensor (Zone 1 = Rear)
  const rust = await loadWasm();
  const inRegBytes = zigRegionsCopy.byteLength;
  const outPanelBytes = 15 * 4 * 4;
  const rInPtr = rust.alloc(inRegBytes);
  const rOutPtr = rust.alloc(outPanelBytes);
  let rearBumperProbBps = 0;
  let adasRequired = 0;
  try {
    new Uint32Array(rust.memory.buffer, rInPtr, zigRegionsCopy.length).set(zigRegionsCopy);
    const packed = rust.eval_bayesian_panel_tensor(rInPtr, crushRegs, 1, rOutPtr);
    const activePanels = Number((packed >> 16n) & 0xFFn);
    adasRequired = Number((packed >> 40n) & 0xFFn);
    const outView = new Uint32Array(rust.memory.buffer, rOutPtr, 15 * 4);
    rearBumperProbBps = outView[6 * 4 + 1]; // Panel 6 = RR-BUMP
    assert.ok(activePanels >= 1, 'Mojo/Rust Bayesian tensor must activate >= 1 rear panel');
    assert.ok(rearBumperProbBps >= 4000, `RR-BUMP posterior expected >= 4000 bps, got ${rearBumperProbBps}`);
    assert.equal(adasRequired, 1, 'Rear bumper impact must flag rear sensor / ADAS calibration');
  } finally {
    rust.dealloc(rInPtr, inRegBytes);
    rust.dealloc(rOutPtr, outPanelBytes);
  }

  // 3. Arbitrate through real compiled Gleam 1.16 ES Module (BFT 66.7% Quorum + Merkle Evidence Chain)
  const gleam = await import('../src/lib/gleam/autoquote_vision_consensus/autoquote_vision_consensus.mjs');
  const { toList } = await import('../src/lib/gleam/prelude.mjs');

  const bft = gleam.arbitrate_bft_damage_consensus(
    6400,
    crushSummary[0],
    rearBumperProbBps,
    8200,
    true
  );
  assert.equal(bft.quorum_reached, true, 'Gleam 4-engine BFT quorum must converge');
  assert.equal(bft.active_voters, 4);
  assert.ok(bft.consensus_bps >= 5000);

  const rootA = gleam.compute_evidence_merkle_root(
    toList([`ZIG:${crushSummary[0]}`, `RR-BUMP:${rearBumperProbBps}`, 'ADAS:1'])
  );
  const rootB = gleam.compute_evidence_merkle_root(
    toList([`ZIG:${crushSummary[0]}`, `RR-BUMP:${rearBumperProbBps}`, 'ADAS:1'])
  );
  const rootTampered = gleam.compute_evidence_merkle_root(
    toList([`ZIG:${crushSummary[0]}`, `RR-BUMP:100`, 'ADAS:0'])
  );
  assert.equal(rootA.length, 16);
  assert.equal(rootA, rootB, 'Gleam Merkle root must be deterministic');
  assert.notEqual(rootA, rootTampered, 'Gleam Merkle root must detect evidence tampering');

  // 4. Server Vision Engine + AU Master SQLite OEM Parts Matching + Make-Fallback Flagging
  const { analyzeDamagePayloadOnServer } = await import('../server/vision-engine.mjs');
  const srv = await analyzeDamagePayloadOnServer({
    make: 'Mitsubishi',
    model: 'Outlander',
    year: '2019',
    zone: 'Rear',
    panelCodes: ['RR-BUMP', 'RR-TAILGATE', 'RR-TAILLAMP'],
  });
  assert.equal(srv.ok, true);
  assert.ok(srv.matchedCount >= 1, 'AU Master SQLite DB must match real OEM parts for detected panels');
  const outlanderMatch = srv.panelParts['RR-BUMP'] ?? Object.values(srv.panelParts)[0];
  assert.equal(outlanderMatch.make, 'Mitsubishi');
  assert.equal(outlanderMatch.matchFlag, 'EXACT_MODEL');

  // Sibling-model fallback for same make must set ESTIMATED_SIMILAR_MAKE_PART flag
  const qashqai = await analyzeDamagePayloadOnServer({
    make: 'Nissan',
    model: 'Qashqai',
    year: '2019',
    zone: 'Front',
    panelCodes: ['FR-BUMP'],
  });
  assert.equal(qashqai.ok, true);
  const qashqaiBump = qashqai.panelParts['FR-BUMP'];
  assert.ok(qashqaiBump, 'Nissan Qashqai FR-BUMP should fall back to same-make Nissan catalog');
  assert.equal(qashqaiBump.make, 'Nissan', 'Fallback must never cross manufacturer brands');
  assert.equal(qashqaiBump.matchFlag, 'ESTIMATED_SIMILAR_MAKE_PART');
  assert.equal(qashqaiBump.isEstimatedSimilarMake, true);

  // Reject bull-bar accessories on FR-GUARD and foreign-make spam titles (e.g. BMW X5 on VW Amarok)
  const amarok = await analyzeDamagePayloadOnServer({
    make: 'Volkswagen',
    model: 'Amarok',
    year: '2020',
    zone: 'Front',
    panelCodes: ['FR-GUARD', 'FR-GRILLE', 'FR-BUMP'],
  });
  assert.equal(amarok.ok, true);
  for (const [code, part] of Object.entries(amarok.panelParts)) {
    assert.ok(!/\b(bmw|mercedes|audi|suzuki|toyota|nissan)\b/i.test(part.description), `Foreign brand leaked into ${code}: ${part.description}`);
    if (code === 'FR-GUARD') {
      assert.ok(!/\b(bull\s*bar|cladding|moulding|mould)\b/i.test(part.description), `Accessory/cladding leaked into FR-GUARD: ${part.description}`);
    }
    if (code === 'FR-BUMP') {
      assert.ok(!/2012-2016/.test(part.description), `Mismatched 2012-2016 bumper leaked into 2020 Amarok: ${part.description}`);
    }
  }

  // Reject camera on GL-WIND and bonnet on FR-RADSUP
  const carnival = await analyzeDamagePayloadOnServer({
    make: 'Kia',
    model: 'Carnival',
    year: '2021',
    zone: 'Front',
    panelCodes: ['GL-WIND', 'FR-RADSUP'],
  });
  assert.equal(carnival.ok, true);
  if (carnival.panelParts['GL-WIND']) {
    assert.ok(!/camera/i.test(carnival.panelParts['GL-WIND'].description), 'Camera leaked into GL-WIND');
  }
  if (carnival.panelParts['FR-RADSUP']) {
    assert.ok(!/bonnet|hood/i.test(carnival.panelParts['FR-RADSUP'].description), 'Bonnet leaked into FR-RADSUP');
  }
});

test('Capricorn / Pentana DMS Dealer Quote Parser & Geely Berwick OEM Catalog (#300468A)', async () => {
  const { parseAustralianQuoteLines } = await import('../server/pdf-parser.mjs');
  const { normalizeOemQuery } = await import('../server/ebay-au-proxy.mjs');
  const { seedVerifiedDealerParts, searchLocalCatalog } = await import('../server/db.mjs');

  assert.equal(normalizeOemQuery('GE-6608130371'), '6608130371');
  assert.equal(normalizeOemQuery('GW-2803100XKN01A'), '2803100XKN01A');

  const geelyQuoteLines = [
    'Geely Berwick',
    'Autosports Castle Hill Pty Ltd',
    'ABN 65 163 974 481 LMCT 11644',
    'Pakenham Mechanical & Smash Repairs',
    'Capricorn Member',
    'We are a Capricorn Preferred Supplier for all brands',
    'Inv No. 300468A',
    '03 DEC 2026',
    'VehID# - L6TE21SB1VY018358',
    '1 LOFTG GE-6608028539C15 FRONT FENDER LH 1 1 298.11 268.30 1 268.30',
    'STOCK',
    '2 LOFTBIG GE-6608512782 FRONT BUMPER UPR 1 1 0 393.72 364.19 1 364.19',
    'EX GEELY AUST SPECIAL ORDER PART',
    'NOT RETURN',
    '3 NONSTK GE-6608443643 RIM 1 1 0 610.95 565.13 1 565.13',
    'EX CHINA NO ETA',
    '4 LOFTBIG GE-6608021633 BARRIER ASSY-FRT WHEEL TRIM LH 1 1 0 155.82 140.24 1 140.24',
    'EX GEELY AUST SPECIAL ORDER PART',
    'NOT RETURN',
    '5 LOFTBIG GE-6608130371 COMBINATION HEADLAMP ASSY-LH F 1 1 0 1300.71 1170.64 1 1170.64',
    'EX GEELY AUST SPECIAL ORDER PART',
    'NOT RETURN',
    '6 LOFTBIG GE-6608021625 TRIM STRIP-FRT BUMPER LWR LH 1 1 94.37 84.93 1 84.93',
    'STOCK',
    '7 NONSTK GE-6608021645 BRACKET ASSY-FRT BUMPER MOUNTI 1 1 0 14.09 12.68 1 12.68',
    'EX SYDNEY 3-5 DAYS',
    '8 NONSTK GE-8894778050B01 SENSOR-ULTRASONIC BLACK TEXTUR 1 1 0 60.18 54.16 1 54.16',
    'EX MELB 3-5 DAYS',
    '9 MD4G53 GE-6608199592 EMBLEM-FRT 1 1 0 27.78 25.00 1 25.00',
    'EX MELB 3-5 DAYS',
    '10 P01E01 GE-6608400213 RADAR-SIDE OBSTACLE 1 1 502.89 465.17 1 465.17',
    'IN STOCK',
    '3150.44 315.04 3465.48',
    'Sub-Total GST AMT TOTAL',
  ];

  const parsed = parseAustralianQuoteLines(geelyQuoteLines, 2);
  assert.equal(parsed.documentType, 'DEALER_PARTS_QUOTE');
  assert.equal(parsed.header.shopAbn, '65 163 974 481');
  assert.equal(parsed.header.estimateNo, '300468A');
  assert.equal(parsed.header.quoteDate, '03 DEC 2026');
  assert.equal(parsed.header.vin, 'L6TE21SB1VY018358');
  assert.equal(parsed.header.capricornMember, true);
  assert.equal(parsed.parts.length, 10);
  assert.equal(parsed.summary.partsQuotedTotalCents, 315044);
  assert.equal(parsed.summary.quotedExGstCents, 315044);
  assert.equal(parsed.summary.quotedGstCents, 31504);
  assert.equal(parsed.summary.quotedGrandTotalCents, 346548);
  assert.equal(parsed.summary.partsListTotalCents, 345862);
  assert.equal(parsed.summary.tradeSavingsCents, 30818);
  assert.equal(parsed.summary.backorderCount, 7);

  const rim = parsed.parts.find((p) => p.partNo === 'GE-6608443643');
  assert.ok(rim, 'Rim line must be parsed');
  assert.equal(rim.backorderQty, 1);
  assert.match(rim.availabilityNote, /EX CHINA NO ETA/i);

  const seeded = seedVerifiedDealerParts();
  assert.equal(seeded, 21);
  const found = searchLocalCatalog({ make: 'Geely', q: 'HEADLAMP', limit: 5 });
  assert.ok(found.some((it) => it.partNo === 'GE-6608130371' && Math.round(it.priceAudExGst * 100) === 117064));
  const foundChery = searchLocalCatalog({ make: 'Chery', model: 'Tiggo 4 Pro', q: 'HEADLIGHT', limit: 5 });
  assert.ok(foundChery.some((it) => it.partNo === '605000629AA' && Math.round(it.priceAudExGst * 100) === 60989));

  // Real unpdf binary extraction layout regression: VehID# first, repeating page chrome, concatenated time+date, page-break EX SYDNEY 3-5 DAYS
  const unpdfOrderedLines = [
    'VehID# - L6TE21SB1VY018358',
    '7 NONSTK GE-6608021645 BRACKET ASSY-FRT BUMPER MOUNTI 1 1 0 14.09 12.68 1 12.68',
    'Customer',
    'Pakenham Mechanical & Smash Repairs',
    'Capricorn Member',
    '1/17 Sette Circuit',
    'PAKENHAM VIC 3810',
    'We are a Capricorn Preferred Supplier for all brands',
    '**QUOTE**',
    '300468A',
    '16:2803 DEC 2026',
    'Page 1 of 2',
    'Continued',
    'EX SYDNEY 3-5 DAYS',
    '8 NONSTK GE-8894778050B01 SENSOR-ULTRASONIC BLACK TEXTUR 1 1 0 60.18 54.16 1 54.16',
    'EX MELB 3-5 DAYS',
    '3150.44 315.04 3465.48',
    'Sub-Total GST AMT TOTAL',
  ];
  const parsedRealOrder = parseAustralianQuoteLines(unpdfOrderedLines, 2);
  assert.equal(parsedRealOrder.header.estimateNo, '300468A');
  assert.equal(parsedRealOrder.header.quoteDate, '03 DEC 2026');
  assert.equal(parsedRealOrder.header.owner, 'Pakenham Mechanical & Smash Repairs');
  assert.equal(parsedRealOrder.header.ownerAddress, '1/17 Sette Circuit, PAKENHAM VIC 3810');
  assert.match(parsedRealOrder.header.shopName, /Geely Authorized Parts Supplier/i);
  assert.equal(parsedRealOrder.parts[0].availabilityNote, 'EX SYDNEY 3-5 DAYS');
  assert.equal(parsedRealOrder.parts[1].availabilityNote, 'EX MELB 3-5 DAYS');

  const { decodeVinDetails } = await import('../src/lib/auRegoLookup.ts');
  const geelyVin = decodeVinDetails('L6TE21SB1VY018358');
  assert.equal(geelyVin.make, 'Geely');
  assert.equal(geelyVin.modelYear, 2027);

  // Verify AU Competitive Suite: 6 Insurers, Salvage/Hire-Car/WOVR/AS5732, 50 Labour Ops, MYOB & DMS CSVs
  const { DEMO_GEELY_CAPRICORN_300468A } = await import('../src/data/demoGeely300468A.ts');
  assert.equal(DEMO_GEELY_CAPRICORN_300468A.parts.length, 10);
  assert.equal(DEMO_GEELY_CAPRICORN_300468A.summary.tradeSavingsCents, 30818);
  assert.equal(DEMO_GEELY_CAPRICORN_300468A.summary.backorderCount, 7);

  const { AU_LABOUR_TIMES } = await import('../src/data/auLabourTimes.ts');
  assert.equal(AU_LABOUR_TIMES.length, 50);
  assert.ok(AU_LABOUR_TIMES.some((op) => op.code === 'EV-DEPOW' && op.category === 'EV / Hybrid (AS 5732)'));
  assert.ok(AU_LABOUR_TIMES.some((op) => op.code === 'AD-BSM'));

  const { AU_INSURER_PROFILES, evaluateInsurerCompliance } = await import('../src/data/auInsurerRules.ts');
  assert.equal(AU_INSURER_PROFILES.length, 6);
  const { createDemoEstimate107, DEFAULT_WORKSHOP_PROFILE } = await import('../src/data/demoEstimate107.ts');
  const { computeEstimateTotals, fallbackEngine } = await import('../src/lib/wasmEngine.ts');
  const evEst = createDemoEstimate107();
  evEst.header.vin = 'L6TE21SB1VY018358';
  evEst.header.vehicle = '2026 Geely EX5 EV';
  const evTotals = computeEstimateTotals(evEst, fallbackEngine);
  const verdict = evaluateInsurerCompliance(evEst, evTotals, AU_INSURER_PROFILES[0], 1800000, fallbackEngine, {
    salvageBps: 2200,
    hireCarDays: 45,
    dailyHireCents: 9500,
  });
  assert.equal(verdict.salvageEconomics.hireCarExposureCents, 427500);
  assert.ok(verdict.flags.some((f) => f.code === 'AS5732_EV_DEPOWER_MISSING'));

  const { buildMyobInvoiceCsv, buildDmsScheduleCsv } = await import('../src/lib/accountingExport.ts');
  const myobCsv = buildMyobInvoiceCsv(evEst, evTotals, DEFAULT_WORKSHOP_PROFILE);
  assert.match(myobCsv, /Co\.\/Last Name,Addr 1 - Line 1,Invoice #/);
  assert.match(myobCsv, /,GST,/);
  const dmsCsv = buildDmsScheduleCsv(evEst, evTotals);
  assert.match(dmsCsv, /EstimateNo,VIN,Rego,Vehicle,Section,PartNoOrCode/);
  assert.match(dmsCsv, /GRAND_TOTAL/);
});

test('Market-Readiness Guard: Clean AU terminology, Desktop PWA manifest & JUSTIN 25% Partner seed', async () => {
  const { SAAS_PLANS, normalizePartnerAttributionCode } = await import('../server/plans.mjs');
  const plansDump = JSON.stringify(SAAS_PLANS);
  assert.ok(!/\.soul/i.test(plansDump), 'SAAS_PLANS must not expose internal .soul jargon');
  assert.match(plansDump, /50 NTAR\/LTAR/);
  assert.match(plansDump, /MYOB AU/);

  const manifestRaw = fs.readFileSync(path.join(root, 'public', 'manifest.webmanifest'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.short_name, 'AutoQuote AU');
  assert.ok(fs.existsSync(path.join(root, 'public', 'sw.js')));

  const { ensureSeedMelbournePartners } = await import('../server/auth.mjs');
  const { getMasterDb } = await import('../server/db.mjs');
  ensureSeedMelbournePartners();
  const db = getMasterDb();
  const justin = db.prepare(`SELECT role, own_reseller_code, status FROM users WHERE own_reseller_code = 'JUSTIN'`).get();
  assert.ok(justin, 'JUSTIN partner record must exist');
  assert.equal(justin.role, 'RESELLER');
  assert.equal(justin.status, 'active');

  // Public demo partner codes must NOT eat 25% margin on direct traffic
  assert.equal(normalizePartnerAttributionCode('MELBOURNE', db), '');
  assert.equal(normalizePartnerAttributionCode('YOURCODE', db), '');
  assert.equal(normalizePartnerAttributionCode('DEMO', db), '');
  assert.equal(normalizePartnerAttributionCode('JUSTIN', db), 'JUSTIN');
});

test('Monthly CSV Pricebook Sync: upsert updates prices by Part No without duplicating SKUs', async () => {
  const { parseSupplierPricebookText, mergeCsvPricebook } = await import('../src/lib/providers/csvPricebookProvider.ts');

  const month1 = parseSupplierPricebookText(
    `Part No,Description,Make,Model,Price AUD,Supply Type\nMI-6402A397,FRONT BUMPER VALANCE,Mitsubishi,Outlander,300.00,OEM\nTY-521590K945,REAR BUMPER,Toyota,Hilux,700.00,OEM`,
    'Dec Dealer CSV'
  );
  assert.equal(month1.parts.length, 2);

  const month2 = parseSupplierPricebookText(
    `Part No,Description,Make,Model,Price AUD,Supply Type\nmi-6402a397,FRONT BUMPER LOWER VALANCE,Mitsubishi,Outlander,345.50,OEM\nMZ-KF50001,GRILLE ASSY,Mazda,CX-5,410.00,OEM`,
    'Jan Dealer CSV'
  );
  const upserted = mergeCsvPricebook(month1.parts, month2.parts, 'upsert', '2027-01-01T00:00:00.000Z');
  assert.equal(upserted.updatedCount, 1);
  assert.equal(upserted.addedCount, 1);
  assert.equal(upserted.totalCount, 3, 'Upsert must not duplicate existing Part No');

  const updatedMi = upserted.parts.find((p) => p.partNo === 'MI-6402A397');
  assert.equal(updatedMi?.unitPriceCents, 34550);
  assert.equal(updatedMi?.updatedAt, '2027-01-01T00:00:00.000Z');

  const replaced = mergeCsvPricebook(upserted.parts, month2.parts, 'replace', '2027-02-01T00:00:00.000Z');
  assert.equal(replaced.totalCount, 2, 'Replace mode must cleanly wipe old SKUs');
});

test('Strict Make Only filter catches cross-brand eBay titles while preserving brand aliases', async () => {
  const { hasForeignMakeInTitle } = await import('../server/ebay-au-proxy.mjs');
  assert.equal(hasForeignMakeInTitle('FRONT BUMPER FOR MITSUBISHI OUTLANDER / NISSAN X-TRAIL', 'Mitsubishi'), true);
  assert.equal(hasForeignMakeInTitle('OEM FRONT BUMPER MITSUBISHI OUTLANDER ZL 2019', 'Mitsubishi'), false);
  assert.equal(hasForeignMakeInTitle('GWM HAVAL JOLION HEADLAMP LH', 'GWM'), false);
  assert.equal(hasForeignMakeInTitle('FORD RANGER PX3 / MAZDA BT-50 MIRROR', 'Ford'), true);
  assert.equal(hasForeignMakeInTitle('UNIVERSAL BUMPER CLIPS 50PC', 'Toyota'), false);
});
