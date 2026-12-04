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
  hours: 2,
  weeklyLimit: 25,
  maxSearches: 25,
  id: '',
  domain: 'https://autoquote.digitalworldau.com',
  firstLogin: true,
  list: false,
  revoke: '',
};

for (const arg of args) {
  if (arg === '--list') opts.list = true;
  else if (arg === '--fixed-expiry') opts.firstLogin = false;
  else if (arg.startsWith('--revoke=')) opts.revoke = arg.slice(9);
  else if (arg.startsWith('--client=')) opts.client = arg.slice(9);
  else if (arg.startsWith('--tier=')) opts.tier = arg.slice(7);
  else if (arg.startsWith('--hours=')) opts.hours = Number(arg.slice(8)) || 2;
  else if (arg.startsWith('--weekly-limit=')) opts.weeklyLimit = Number(arg.slice(15));
  else if (arg.startsWith('--max-searches=')) opts.maxSearches = Number(arg.slice(15));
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

const issued = issueLicenseKey({
  id: opts.id || undefined,
  client: opts.client,
  tier: opts.tier,
  hours: opts.hours,
  weeklyLimit: opts.weeklyLimit,
  maxLiveSearches: opts.maxSearches,
  activateOnFirstLogin: opts.firstLogin,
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
console.log(`Session Window:   ${opts.hours} hours (${issued.activateOnFirstLogin ? 'starts on FIRST LOGIN, auto-kickout at 00:00' : 'fixed expiry'})`);
console.log(`Activation Limit: ${melbourneExpiry} (Australia/Melbourne)`);
console.log(`Weekly Quota:     ${issued.weeklyLimit || 'Unlimited'} searches / 7 days (max 12 results/query on TRIAL)`);
console.log('\nLICENSE KEY:');
console.log(issued.key);
console.log('\n--- Ready-to-Send WhatsApp Message ---');
console.log(
  `Hey mate, here is your private ${opts.hours}-hour preview access to AutoQuote AU:\n\n` +
    `Link: ${opts.domain}\n` +
    `License Key:\n${issued.key}\n\n` +
    `Your ${opts.hours}-hour live test timer starts the moment you log in (and automatically locks after ${opts.hours} hours).\n` +
    `Your Mitsubishi Outlander Estimate #107 is pre-loaded along with 163 Australian makes, 2,047 models, 7,348+ crash parts, live eBay Australia pricing, and 1-click A4 PDF export.`
);
console.log('============================================================\n');
