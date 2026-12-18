#!/usr/bin/env node
/**
 * AutoQuote AU — Time-Limited License Key Generator & Manager
 *
 * Examples:
 *   node server/keygen.mjs --client="Melbourne Assessor Demo" --hours=48 --tier=TRIAL --max-searches=150
 *   node server/keygen.mjs --client="DigitalWorld AU Admin" --hours=8760 --tier=ADMIN --max-searches=0
 *   node server/keygen.mjs --list
 *   node server/keygen.mjs --revoke=TRIAL-A1B2C3
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { issueLicenseKey, listLicenses, revokeLicenseById } from './license.mjs';
import { getPlanSpec } from './plans.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');

if (fs.existsSync(ENV_PATH)) {
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const eq = t.indexOf('=');
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}

const args = process.argv.slice(2);
const opts = {
  client: 'Melbourne Assessor Preview',
  tier: 'TRIAL',
  hours: null,
  weeklyLimit: null,
  maxSearches: null,
  resellerCode: '',
  id: '',
  domain: 'https://autoquoteservice.com.au',
  firstLogin: true,
  list: false,
  revoke: '',
};

for (const arg of args) {
  if (arg === '--list') opts.list = true;
  else if (arg === '--fixed-expiry') opts.firstLogin = false;
  else if (arg.startsWith('--revoke=')) opts.revoke = arg.slice(9);
  else if (arg.startsWith('--client=')) opts.client = arg.slice(9);
  else if (arg.startsWith('--tier=')) opts.tier = arg.slice(7).toUpperCase();
  else if (arg.startsWith('--hours=')) opts.hours = Number(arg.slice(8));
  else if (arg.startsWith('--weekly-limit=')) opts.weeklyLimit = Number(arg.slice(15));
  else if (arg.startsWith('--max-searches=')) opts.maxSearches = Number(arg.slice(15));
  else if (arg.startsWith('--reseller=')) opts.resellerCode = arg.slice(11).toUpperCase();
  else if (arg.startsWith('--id=')) opts.id = arg.slice(5);
  else if (arg.startsWith('--domain=')) opts.domain = arg.slice(9);
}

if (opts.list) {
  const rows = listLicenses();
  console.log('\n=== AutoQuote AU Issued Licenses ===');
  if (rows.length === 0) {
    console.log('(none issued yet)');
  } else {
    for (const r of rows) {
      const expired = Date.now() > Date.parse(r.expires_at);
      const status = r.revoked ? 'REVOKED' : expired ? 'EXPIRED' : 'ACTIVE';
      console.log(
        `${r.id.padEnd(18)} | ${status.padEnd(7)} | ${r.tier.padEnd(5)} | ${r.client} | weekly: ${r.weekly_used}/${r.weekly_limit || '∞'} | exp: ${r.expires_at}`
      );
    }
  }
  process.exit(0);
}

if (opts.revoke) {
  const ok = revokeLicenseById(opts.revoke);
  console.log(ok ? `Revoked license ${opts.revoke}` : `License ${opts.revoke} not found`);
  process.exit(ok ? 0 : 1);
}

const planSpec = getPlanSpec(opts.tier);
const resolvedHours = opts.hours !== null && Number.isFinite(opts.hours) ? opts.hours : planSpec.durationHours;
const resolvedWeekly = opts.weeklyLimit !== null && Number.isFinite(opts.weeklyLimit) ? opts.weeklyLimit : planSpec.weeklyLimit;
const resolvedMax = opts.maxSearches !== null && Number.isFinite(opts.maxSearches) ? opts.maxSearches : resolvedWeekly * 4;

const issued = issueLicenseKey({
  id: opts.id || undefined,
  client: opts.client,
  tier: planSpec.tier,
  hours: resolvedHours,
  weeklyLimit: resolvedWeekly,
  maxLiveSearches: resolvedMax,
  activateOnFirstLogin: opts.firstLogin,
  resellerCode: opts.resellerCode,
});

const melbourneExpiry = new Date(issued.expiresAt).toLocaleString('en-AU', {
  timeZone: 'Australia/Melbourne',
  dateStyle: 'medium',
  timeStyle: 'short',
});

console.log('\n============================================================');
console.log(' AUTOQUOTE AU — LICENSE KEY ISSUED');
console.log('============================================================');
console.log(`License ID:       ${issued.id}`);
console.log(`Client:           ${issued.client}`);
console.log(`Tier:             ${issued.tier}`);
console.log(`Session Window:   ${resolvedHours} hours (${issued.activateOnFirstLogin ? 'starts on FIRST LOGIN, auto-kickout at 00:00' : 'fixed expiry'})`);
console.log(`Activation Limit: ${melbourneExpiry} (Australia/Melbourne)`);
console.log(`Weekly Quota:     ${issued.weeklyLimit || 'Unlimited'} searches / 7 days (max ${planSpec.maxResultsPerQuery} results/query on ${planSpec.tier})`);
console.log('\nLICENSE KEY:');
console.log(issued.key);
console.log('\n--- Ready-to-Send WhatsApp Message ---');
const durLabel = resolvedHours >= 48 && resolvedHours % 24 === 0 ? `${resolvedHours / 24}-day` : `${resolvedHours}-hour`;
if (planSpec.tier === 'PARTNER_7D') {
  console.log(
    `Hey mate, here is your private FREE ${durLabel} Partner Pilot access to AutoQuote AU (full PRO features unlocked):\n\n` +
      `1-Click Link: ${opts.domain}/?key=${encodeURIComponent(issued.key)}\n` +
      `License Key:\n${issued.key}\n\n` +
      `Your 7-day timer starts the moment you log in (400 lookups/week · unlimited Capricorn PDF Audit, Not-At-Fault Granular R&R, QR Yard Capture & AFCA Court Pack).\n` +
      `Run real smashed cars through it and hit the "Pilot Feedback" button in the top bar anytime to tell us what to tighten up.`
  );
} else {
  console.log(
    `Hey mate, here is your private ${durLabel} preview access to AutoQuote AU:\n\n` +
      `Link: ${opts.domain}\n` +
      `License Key:\n${issued.key}\n\n` +
      `Your ${durLabel} live test timer starts the moment you log in.\n` +
      `163 Australian makes, 2,047 models, 7,380+ crash parts, live eBay Australia pricing, and 1-click A4 PDF export.`
  );
}
console.log('============================================================\n');
