#!/usr/bin/env bun
/**
 * AutoQuote AU — Zero-Dependency Fast Headless Chrome CDP UI & A4 Screenshot Capture
 *
 * Replaces bloated Playwright CLI launches with native Bun/Node WebSocket + Chrome DevTools Protocol:
 *   - Captures `docs/screenshots/a4-estimate-merkle.png` from `SAMPLE_GENERATED_ESTIMATE.html`
 *   - Spawns temporary `server/ebay-au-proxy.mjs`, mints & revokes a single-use ADMIN key cleanly,
 *     injects `COCKPIT_SHOWCASE_ESTIMATE.json` via `Page.addScriptToEvaluateOnNewDocument`,
 *     captures `docs/screenshots/ai-vision-cockpit-3zone.png`, and cleans up all temp resources.
 *
 * Usage: bun server/cdp-capture.mjs   (or `npm run capture:ui`)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CORPUS_DIR = path.join(ROOT, 'tests', 'benchmark_corpus');
const SCREENSHOT_DIR = path.join(ROOT, 'docs', 'screenshots');
const SAMPLE_HTML = path.join(CORPUS_DIR, 'SAMPLE_GENERATED_ESTIMATE.html');
const SHOWCASE_JSON = path.join(CORPUS_DIR, 'COCKPIT_SHOWCASE_ESTIMATE.json');

const CAPTURE_PORT = 4323;

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Neither Chrome nor Edge executable found on disk.');
}

async function waitForHttpOk(url, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // Retry shortly
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
    });
    this.ws.onmessage = (evt) => {
      const msg = JSON.parse(typeof evt.data === 'string' ? evt.data : Buffer.from(evt.data).toString('utf8'));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`CDP ${msg.error.message || JSON.stringify(msg.error)}`));
        else resolve(msg.result);
      }
    };
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore close race
    }
  }
}

async function launchChromeWithCdp(userDataDir) {
  const browserPath = findBrowserExecutable();
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];

  const proc = spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsBrowserUrl = await new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => reject(new Error(`Chrome CDP startup timeout: ${stderrBuf}`)), 8000);
    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\r\n]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1].trim());
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited prematurely with code ${code}: ${stderrBuf}`));
    });
  });

  const u = new URL(wsBrowserUrl);
  const baseHttp = `http://127.0.0.1:${u.port}`;
  const pagesRes = await fetch(`${baseHttp}/json/list`);
  const targets = await pagesRes.json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error('No inspectable CDP page target found.');
  }
  return { proc, cdp: new CdpClient(pageTarget.webSocketDebuggerUrl) };
}

async function capturePagePng(cdp, { url, width, heightHint, waitExpr, initScript, outPath }) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: heightHint,
    deviceScaleFactor: 1,
    mobile: false,
  });

  let scriptId = null;
  if (initScript) {
    const added = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
    scriptId = added?.identifier || null;
  }

  await cdp.send('Page.navigate', { url });

  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const evalRes = await cdp.send('Runtime.evaluate', {
      expression: `Boolean(document.readyState === 'complete' && (${waitExpr || 'true'}))`,
      returnByValue: true,
    });
    if (evalRes?.result?.value === true) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  await cdp.send('Runtime.evaluate', {
    expression: '(document.fonts && document.fonts.ready) ? document.fonts.ready.then(() => true) : true',
    awaitPromise: true,
    returnByValue: true,
  });
  await new Promise((r) => setTimeout(r, 250));

  const sizeRes = await cdp.send('Runtime.evaluate', {
    expression: 'Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)',
    returnByValue: true,
  });
  const fullHeight = Math.max(heightHint, Math.min(8000, Number(sizeRes?.result?.value || heightHint)));

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: fullHeight,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await new Promise((r) => setTimeout(r, 120));

  const shot = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
  });
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));

  if (scriptId) {
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId });
  }
}

async function main() {
  const t0 = performance.now();
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'aq-cdp-'));

  let serverProc = null;
  let chrome = null;
  let tempLicenseId = '';

  try {
    chrome = await launchChromeWithCdp(tmpProfile);

    // 1. Capture standalone A4 estimate HTML immediately
    if (fs.existsSync(SAMPLE_HTML)) {
      const a4Path = path.join(SCREENSHOT_DIR, 'a4-estimate-merkle.png');
      const fileUrl = `file:///${SAMPLE_HTML.replace(/\\/g, '/')}`;
      await capturePagePng(chrome.cdp, {
        url: fileUrl,
        width: 1100,
        heightHint: 1400,
        waitExpr: "document.querySelector('.sheet') !== null",
        outPath: a4Path,
      });
      console.log(`[CDP] Captured ${a4Path} (${fs.statSync(a4Path).size} bytes)`);
    }

    // 2. Capture live Astro+Svelte 5 3-zone AI Vision Cockpit if showcase JSON is present
    if (fs.existsSync(SHOWCASE_JSON)) {
      const keyOut = execFileSync(
        'node',
        ['server/keygen.mjs', '--client=CDP Capture Showcase', '--tier=ADMIN', '--hours=1', '--weekly-limit=0', '--max-searches=0'],
        { cwd: ROOT, encoding: 'utf8' }
      );
      const idMatch = keyOut.match(/License ID:\s+([A-Z0-9-]+)/);
      const keyMatch = keyOut.match(/(AQAU-[A-Za-z0-9._-]+)/);
      if (!keyMatch) throw new Error('Failed to issue temporary ADMIN key for CDP capture.');
      tempLicenseId = idMatch ? idMatch[1] : '';
      const tempKey = keyMatch[1];

      serverProc = spawn('node', ['server/ebay-au-proxy.mjs'], {
        cwd: ROOT,
        env: { ...process.env, PORT: String(CAPTURE_PORT) },
        stdio: 'ignore',
      });
      await waitForHttpOk(`http://127.0.0.1:${CAPTURE_PORT}/api/health`, 8000);

      const estRaw = fs.readFileSync(SHOWCASE_JSON, 'utf8');
      const initScript = `
        try {
          window.localStorage.setItem('au_smash_quote_license_key_v1', ${JSON.stringify(tempKey)});
          window.localStorage.setItem('au_smash_quote_device_id_v1', 'WEB-BUN-CDP-CAPTURE');
          window.localStorage.setItem('au_smash_quote_estimates_v1', ${JSON.stringify(estRaw)});
        } catch (e) { console.error(e); }
      `;

      const uiPath = path.join(SCREENSHOT_DIR, 'ai-vision-cockpit-3zone.png');
      await capturePagePng(chrome.cdp, {
        url: `http://127.0.0.1:${CAPTURE_PORT}/?tab=photos`,
        width: 1440,
        heightHint: 1100,
        waitExpr: "document.querySelector('.vision-photo-grid') !== null",
        initScript,
        outPath: uiPath,
      });
      console.log(`[CDP] Captured ${uiPath} (${fs.statSync(uiPath).size} bytes)`);
    }

    const ms = Math.round(performance.now() - t0);
    console.log(`[CDP] All screenshots captured cleanly in ${ms} ms (zero Playwright!).`);
  } finally {
    if (tempLicenseId) {
      try {
        execFileSync('node', ['server/keygen.mjs', `--revoke=${tempLicenseId}`], { cwd: ROOT, stdio: 'ignore' });
      } catch {
        // Best-effort revoke
      }
    }
    if (chrome) {
      chrome.cdp.close();
      try {
        chrome.proc.kill();
      } catch {
        // Ignore
      }
    }
    if (serverProc) {
      try {
        serverProc.kill();
      } catch {
        // Ignore
      }
    }
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup
    }
  }
}

main().catch((err) => {
  console.error('[CDP Capture Error]', err);
  process.exit(1);
});
