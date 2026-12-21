#!/usr/bin/env node
/**
 * AutoQuote AU — Automated Akash Console API Deployer
 *
 * Submits `akash-deploy.yaml` with runtime secrets injected from `.env` (never stored in git)
 * to https://console-api.akash.network/v1/deployments, waits for provider bids, and accepts
 * the lowest-priced verified bid to launch AutoQuote AU 24/7 on Akash Network.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const SDL_TEMPLATE_PATH = path.join(ROOT, 'akash-deploy.yaml');
const AKASH_API = 'https://console-api.akash.network/v1';

function loadEnv() {
  if (!fs.existsSync(ENV_PATH)) {
    // In CI (GitHub Actions), secrets are injected directly via process.env
    return;
  }
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const eq = t.indexOf('=');
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function akashReq(endpoint, { method = 'GET', body } = {}) {
  const apiKey = process.env.AKASH_CONSOLE_API_KEY;
  if (!apiKey) throw new Error('Missing AKASH_CONSOLE_API_KEY in .env');

  const resp = await fetch(`${AKASH_API}${endpoint}`, {
    method,
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await resp.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!resp.ok) {
    throw new Error(`Akash API ${method} ${endpoint} -> HTTP ${resp.status}: ${text.slice(0, 400)}`);
  }
  return json;
}

async function main() {
  loadEnv();
  const required = [
    'AKASH_CONSOLE_API_KEY',
    'EBAY_PRD_APP_ID',
    'EBAY_PRD_CERT_ID',
    'LICENSE_SIGNING_SECRET',
    'CF_TUNNEL_TOKEN',
  ];
  for (const k of required) {
    if (!process.env[k]) throw new Error(`Missing required env var: ${k}`);
  }

  let sdl = fs.readFileSync(SDL_TEMPLATE_PATH, 'utf8');
  for (const k of [
    'EBAY_PRD_APP_ID',
    'EBAY_PRD_CERT_ID',
    'LICENSE_SIGNING_SECRET',
    'CF_TUNNEL_TOKEN',
    'STRIPE_SECRET_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'ADMIN_EMAIL',
    'ADMIN_PASSWORD',
    'GEMINI_API_KEY',
    'GEMINI_MODEL',
  ]) {
    sdl = sdl.replaceAll(`\${${k}}`, process.env[k] || '');
  }

  const updateArg = process.argv.find((a) => a.startsWith('--update-dseq='));
  const updateDseq = updateArg ? updateArg.slice('--update-dseq='.length).trim() : '';

  if (updateDseq) {
    const revArg = process.argv.find((a) => a.startsWith('--rev='));
    let deployRev = revArg ? revArg.slice('--rev='.length).trim() : '';
    if (!deployRev) {
      try {
        deployRev = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
      } catch {
        deployRev = String(Date.now());
      }
    }
    const revLine = `      - "DEPLOY_REV=${deployRev}"`;
    const marker = '      - "NODE_ENV=production"';
    if (!sdl.includes(marker)) {
      throw new Error('Could not locate NODE_ENV marker in akash-deploy.yaml env block.');
    }
    sdl = sdl.replace(marker, `${marker}\n${revLine}`);

    console.log(`[Akash Update] Updating existing deployment dseq=${updateDseq} (rev=${deployRev}, preserving /data)...`);
    let updated;
    const submitUpdate = async (targetSdl) => {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          return await akashReq(`/deployments/${encodeURIComponent(updateDseq)}`, {
            method: 'PUT',
            body: {
              data: {
                sdl: targetSdl,
              },
            },
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('provider_manifest_version_stale') && attempt < 3) {
            console.log(`[Akash Update] Provider syncing on-chain hash (attempt ${attempt}/3) — retrying same rev=${deployRev} in 35s...`);
            await sleep(35_000);
            continue;
          }
          throw err;
        }
      }
    };
    try {
      updated = await submitUpdate(sdl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('deployment_resources_changed')) throw err;

      console.log('[Akash Update] Retrying with exact on-chain placement signedBy & pricing...');
      const depInfo = await akashReq(`/deployments/${encodeURIComponent(updateDseq)}`);
      const owner = depInfo?.data?.deployment?.id?.owner;
      if (!owner) throw err;

      const chainResp = await fetch(
        `https://api.akashnet.net/akash/deployment/v1beta4/deployments/info?id.owner=${encodeURIComponent(owner)}&id.dseq=${encodeURIComponent(updateDseq)}`
      );
      if (!chainResp.ok) throw err;
      const chainJson = await chainResp.json();
      const groupSpec = chainJson?.groups?.[0]?.group_spec;
      const anyOf = groupSpec?.requirements?.signed_by?.any_of || [];
      const priceObj = groupSpec?.resources?.[0]?.price;
      const denom = priceObj?.denom || 'uact';
      const amount = Math.round(Number(priceObj?.amount || 3833));

      const signedBlock = anyOf.length
        ? `      signedBy:\n        anyOf:\n${anyOf.map((a) => `          - "${a}"`).join('\n')}\n`
        : '';
      const newPlacement = `  placement:\n    dcloud:\n${signedBlock}      pricing:\n        autoquote-au:\n          denom: ${denom}\n          amount: ${amount}`;
      const placementRe = /  placement:\r?\n    dcloud:\r?\n      pricing:\r?\n        autoquote-au:\r?\n          denom: [^\r\n]+\r?\n          amount: [^\r\n]+/;
      if (!placementRe.test(sdl)) {
        throw new Error('Could not locate placement.dcloud block in akash-deploy.yaml.');
      }
      sdl = sdl.replace(placementRe, newPlacement);

      updated = await akashReq(`/deployments/${encodeURIComponent(updateDseq)}`, {
        method: 'PUT',
        body: {
          data: {
            sdl,
          },
        },
      });
    }
    const statusSummary = {
      dseq: updateDseq,
      state: updated?.data?.deployment?.state || updated?.data?.state || 'submitted',
      hasData: Boolean(updated?.data),
    };
    console.log('[Akash Update] Result:', JSON.stringify(statusSummary));
    return;
  }

  console.log('[Akash Deploy] Submitting AutoQuote AU SDL to Akash Console API...');
  const created = await akashReq('/deployments', {
    method: 'POST',
    body: {
      data: {
        sdl,
        deposit: 5,
      },
    },
  });

  const dseq = created?.data?.dseq || created?.dseq;
  const manifest = created?.data?.manifest;
  console.log('[Akash Deploy] Deployment created! dseq:', dseq);
  if (!dseq) {
    console.log('Full response:', JSON.stringify(created, null, 2));
    process.exit(1);
  }

  // Poll for provider bids (up to 60 seconds)
  let bids = [];
  for (let i = 0; i < 12; i++) {
    await sleep(5000);
    const bidRes = await akashReq(`/bids?dseq=${encodeURIComponent(String(dseq))}`);
    const rawList = Array.isArray(bidRes?.data)
      ? bidRes.data
      : Array.isArray(bidRes?.data?.bids)
        ? bidRes.data.bids
        : [];
    bids = rawList.filter((b) => (b?.bid?.state || b?.state) === 'open');
    console.log(`[Akash Deploy] Poll ${i + 1}/12: ${bids.length} open bids`);
    if (bids.length > 0) break;
  }

  if (bids.length === 0) {
    throw new Error(`No open bids received for dseq=${dseq} within 60s. Check Akash Console.`);
  }

  // Pick lowest price bid
  bids.sort((a, b) => {
    const pa = Number(a?.bid?.price?.amount ?? a?.price?.amount ?? 999999999);
    const pb = Number(b?.bid?.price?.amount ?? b?.price?.amount ?? 999999999);
    return pa - pb;
  });

  const chosen = bids[0];
  const bidId = chosen?.bid?.id || chosen?.id || {};
  const provider = bidId.provider || chosen?.provider;
  const gseq = Number(bidId.gseq || 1);
  const oseq = Number(bidId.oseq || 1);
  console.log(`[Akash Deploy] Accepting lowest bid from provider ${provider} (price: ${chosen?.bid?.price?.amount || chosen?.price?.amount})`);

  const leaseRes = await akashReq('/leases', {
    method: 'POST',
    body: {
      manifest,
      leases: [
        {
          dseq: String(dseq),
          gseq,
          oseq,
          provider,
        },
      ],
    },
  });

  console.log('[Akash Deploy] LEASE CREATED ON AKASH NETWORK!');
  console.log(JSON.stringify({ dseq, provider, lease: leaseRes?.data || leaseRes }, null, 2));
}

main().catch((err) => {
  console.error('[Akash Deploy ERROR]', err.message);
  process.exit(1);
});
