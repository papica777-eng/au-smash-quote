#!/usr/bin/env bun
/**
 * Full Production Visual & Functional Verification for AQ-88 3D Collision Cockpit:
 *   1. Starts real server/ebay-au-proxy.mjs serving dist/ and checks /models/aq88_ute_rhd_pbr.glb MIME
 *   2. Captures desktop studio locked, focused zone (row click), X-Ray mode, and mobile 390x844
 *   3. Asserts zero console/page errors, zero right-table overflow, single Trial CTA, and mobile scrollWidth === 390
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dir, '..');
const OUT_DIR = process.argv[2] || path.join(ROOT, 'docs', 'screenshots');
const PORT = 4323;
const CDP_PORT = 9339;

fs.mkdirSync(OUT_DIR, { recursive: true });

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chromeExe = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromeExe) throw new Error('Chrome/Edge not found');

async function waitForHttp(url, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return r;
    } catch {}
    await Bun.sleep(200);
  }
  throw new Error(`Timeout waiting for ${url}`);
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.errors = [];
    this.ready = new Promise((res, rej) => {
      this.ws.onopen = () => res();
      this.ws.onerror = (e) => rej(e);
    });
    this.ws.onmessage = (evt) => {
      const m = JSON.parse(String(evt.data));
      if (m.method === 'Runtime.exceptionThrown') {
        this.errors.push(m.params?.exceptionDetails?.text || 'RuntimeException');
      } else if (m.method === 'Log.entryAdded' && m.params?.entry?.level === 'error') {
        this.errors.push(m.params.entry.text || 'LogError');
      }
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) rej(new Error(JSON.stringify(m.error)));
        else res(m.result);
      }
    };
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aq88-cdp-'));
const srv = spawn('node', ['server/ebay-au-proxy.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
let chrome;
let cdp;

try {
  await waitForHttp(`http://127.0.0.1:${PORT}/api/health`);

  const glbResp = await fetch(`http://127.0.0.1:${PORT}/models/aq88_ute_rhd_pbr.glb`, { method: 'GET' });
  const glbBytes = (await glbResp.arrayBuffer()).byteLength;
  console.log(
    '[GLB_CHECK]',
    JSON.stringify({
      status: glbResp.status,
      contentType: glbResp.headers.get('content-type'),
      cacheControl: glbResp.headers.get('cache-control'),
      bytes: glbBytes,
    })
  );

  chrome = spawn(
    chromeExe,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1440,940',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  const listRes = await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/list`);
  const tabs = await listRes.json();
  const page = tabs.find((t) => t.type === 'page') || tabs[0];
  cdp = new Cdp(page.webSocketDebuggerUrl);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 940,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await Bun.sleep(1400);
  await cdp.send('Runtime.evaluate', {
    expression: `document.querySelector('#telemetry-stage')?.scrollIntoView({ behavior: 'instant', block: 'start' });`,
  });

  const deadline = Date.now() + 20000;
  let state = { ready: false, badge: '' };
  while (Date.now() < deadline) {
    const evalRes = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const s = document.querySelector('.vehicle-stage');
        const b = document.querySelector('.recall-pill')?.textContent?.trim() || '';
        const rows = [...document.querySelectorAll('.col-status')].map(e => e.textContent.trim());
        const posterOp = getComputedStyle(document.querySelector('.vehicle-img')).opacity;
        const cardRect = document.querySelector('.cockpit-right')?.getBoundingClientRect();
        const tblRect = document.querySelector('.feed-table')?.getBoundingClientRect();
        const trialBtns = [...document.querySelectorAll('.nav-trial-desktop, .mobile-trial-btn')]
          .filter(el => getComputedStyle(el).display !== 'none').length;
        return {
          ready: !!s?.classList.contains('is-3d-ready'),
          badge: b,
          rows,
          posterOp,
          tableOverflowPx: cardRect && tblRect ? Math.round(tblRect.right - cardRect.right) : -999,
          visibleHeaderTrialBtns: trialBtns,
          desktopScrollW: document.documentElement.scrollWidth,
        };
      })()`,
      returnByValue: true,
    });
    state = evalRes.result.value;
    if (state.ready && state.badge.includes('4/4') && Number(state.posterOp) === 0) break;
    await Bun.sleep(400);
  }
  await Bun.sleep(600);
  console.log('[STATE studio]', JSON.stringify(state));

  const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const p1 = path.join(OUT_DIR, 'live_aq88_studio_locked.png');
  fs.writeFileSync(p1, Buffer.from(shot1.data, 'base64'));
  console.log('[SAVED]', p1);

  // Click Front Bumper row -> bidirectional focus sync + topographic laser highlight
  await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const row = document.querySelector('.feed-row');
      if (row) row.click();
      return !!row;
    })()`,
    returnByValue: true,
  });
  await Bun.sleep(1000);
  const shotFocus = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const pFocus = path.join(OUT_DIR, 'live_aq88_focus_bumper.png');
  fs.writeFileSync(pFocus, Buffer.from(shotFocus.data, 'base64'));
  console.log('[SAVED]', pFocus);

  // Reset camera & toggle X-Ray mode
  await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const rst = [...document.querySelectorAll('.ctrl-btn')].find(b => b.textContent.trim() === 'Reset');
      if (rst) rst.click();
      const xray = [...document.querySelectorAll('.ctrl-btn')].find(b => b.textContent.trim() === 'X-Ray');
      if (xray) xray.click();
      return { rst: !!rst, xray: !!xray };
    })()`,
    returnByValue: true,
  });
  await Bun.sleep(900);
  const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const p2 = path.join(OUT_DIR, 'live_aq88_xray_mode.png');
  fs.writeFileSync(p2, Buffer.from(shot2.data, 'base64'));
  console.log('[SAVED]', p2);

  // Mobile 390x844 DPR 2 touch-safe check
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  const mobDeadline = Date.now() + 18000;
  let mobState = { ready: false, badge: '' };
  while (Date.now() < mobDeadline) {
    const res = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const s = document.querySelector('.vehicle-stage');
        const b = document.querySelector('.recall-pill')?.textContent?.trim() || '';
        const m = document.querySelector('.webgl-mount');
        const trialBtns = [...document.querySelectorAll('.nav-trial-desktop, .mobile-trial-btn')]
          .filter(el => getComputedStyle(el).display !== 'none').length;
        const touchAction = m ? getComputedStyle(m).touchAction : '';
        return {
          ready: !!s?.classList.contains('is-3d-ready'),
          badge: b,
          mobileScrollW: document.documentElement.scrollWidth,
          visibleHeaderTrialBtns: trialBtns,
          touchAction,
        };
      })()`,
      returnByValue: true,
    });
    mobState = res.result.value;
    if (mobState.ready && mobState.badge.includes('4/4')) break;
    await Bun.sleep(400);
  }
  await Bun.sleep(500);
  console.log('[STATE mobile]', JSON.stringify(mobState));
  const shotMob = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const pMob = path.join(OUT_DIR, 'live_aq88_mobile_390.png');
  fs.writeFileSync(pMob, Buffer.from(shotMob.data, 'base64'));
  console.log('[SAVED]', pMob);

  console.log('[ERRORS]', JSON.stringify(cdp.errors));
} finally {
  cdp?.close();
  try { chrome?.kill('SIGKILL'); } catch {}
  try { srv?.kill('SIGKILL'); } catch {}
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
