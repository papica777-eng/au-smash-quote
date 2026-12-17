#!/usr/bin/env bun
/**
 * Full Production Visual & Functional Verification for AQ-88 Need for Speed 100dvh Concrete Showroom:
 *   1. Starts real server/ebay-au-proxy.mjs on PORT 4323 and verifies /models/aq88_ute_rhd_pbr.glb
 *   2. Captures full-bleed 100dvh desktop showroom (Guard active, Bumper inspect click, Door hover, X-Ray mode)
 *   3. Bakes clean 0ms SSR WebP poster into public/media/aq88-nfs-garage-poster.webp if --bake-poster passed
 *   4. Captures mobile 390x844 DPR 2 and verifies scrollWidth === 390, single Trial CTA, touch-action: pan-y, 0 errors
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const bakePoster = args.includes('--bake-poster');
const outArg = args.find((a) => !a.startsWith('--'));
const OUT_DIR = outArg || path.join(ROOT, 'docs', 'screenshots');
const PORT = 4323;
const CDP_PORT = 9341;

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

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aq88-nfs-'));
const srv = spawn('node', ['server/ebay-au-proxy.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
let chrome;
let cdp;

try {
  await waitForHttp(`http://127.0.0.1:${PORT}/api/health`);

  const glbResp = await fetch(`http://127.0.0.1:${PORT}/models/aq88_ute_rhd_pbr.glb`);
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
      '--window-size=1440,900',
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
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await Bun.sleep(1000);

  const deadline = Date.now() + 20000;
  let state = { ready: false };
  while (Date.now() < deadline) {
    const evalRes = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const bay = document.querySelector('.nfs-bay');
        const poster = document.querySelector('.nfs-poster');
        const hudTitle = document.querySelector('.hover-hud__title')?.textContent?.trim() || '';
        const posterOp = poster ? getComputedStyle(poster).opacity : '1';
        const trialBtns = [...document.querySelectorAll('.nav-trial-desktop, .mobile-trial-btn')]
          .filter(el => getComputedStyle(el).display !== 'none').length;
        const poly = document.querySelector('.hud-svg polyline');
        return {
          ready: !!bay?.classList.contains('is-3d-ready'),
          hudTitle,
          hasLeader: !!poly,
          posterOp,
          visibleHeaderTrialBtns: trialBtns,
          desktopScrollW: document.documentElement.scrollWidth,
        };
      })()`,
      returnByValue: true,
    });
    state = evalRes.result?.value || { ready: false };
    if (state.ready && Number(state.posterOp) === 0 && state.hasLeader) break;
    await Bun.sleep(350);
  }
  await Bun.sleep(600);
  console.log('[STATE nfs_desktop]', JSON.stringify(state));

  // Optional: bake pure 3D WebGL canvas dataURL into public/media/aq88-nfs-garage-poster.webp
  if (bakePoster) {
    const canvasShot = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        // Capture the raw WebGL frame via Page screenshot crop of .nfs-bay without HUD overlays
        const overlays = document.querySelectorAll('.hover-hud, .draft-card--desktop, .hud-svg, .turntable-hint, .ob-header');
        overlays.forEach(el => el.style.visibility = 'hidden');
        const r = document.querySelector('.nfs-bay').getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      })()`,
      returnByValue: true,
    });
    await Bun.sleep(120);
    const clip = canvasShot.result.value;
    const rawWebp = await cdp.send('Page.captureScreenshot', {
      format: 'webp',
      quality: 84,
      clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 },
    });
    const posterDest = path.join(ROOT, 'public', 'media', 'aq88-nfs-garage-poster.webp');
    fs.writeFileSync(posterDest, Buffer.from(rawWebp.data, 'base64'));
    console.log('[BAKED_POSTER]', posterDest, fs.statSync(posterDest).size);
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelectorAll('.hover-hud, .draft-card--desktop, .hud-svg, .turntable-hint, .ob-header').forEach(el => el.style.visibility = '');`,
    });
    await Bun.sleep(150);
  }

  // Hover Front Guard row cleanly so screenshot 1 shows R/H FRONT GUARD laser scan + leader line + right card
  await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const rows = document.querySelectorAll('.draft-card--desktop .draft-row');
      if (rows[1]) rows[1].dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      return rows.length;
    })()`,
    returnByValue: true,
  });
  await Bun.sleep(750);

  const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const p1 = path.join(OUT_DIR, 'nfs_aq88_hero_guard.png');
  fs.writeFileSync(p1, Buffer.from(shot1.data, 'base64'));
  console.log('[SAVED]', p1);

  // Click Front Bumper row -> inspect zoom + crimson laser scan
  await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const rows = document.querySelectorAll('.draft-card--desktop .draft-row');
      if (rows[1]) rows[1].dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
      if (rows[0]) rows[0].click();
      return true;
    })()`,
    returnByValue: true,
  });
  await Bun.sleep(950);
  const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const p2 = path.join(OUT_DIR, 'nfs_aq88_focus_bumper.png');
  fs.writeFileSync(p2, Buffer.from(shot2.data, 'base64'));
  console.log('[SAVED]', p2);

  // Reset & toggle X-Ray mode
  await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const tools = [...document.querySelectorAll('.draft-card--desktop .mini-tool')];
      const rst = tools.find(b => b.textContent.trim() === '↺');
      if (rst) rst.click();
      const xr = tools.find(b => b.textContent.trim() === 'X-Ray');
      if (xr) xr.click();
      return true;
    })()`,
    returnByValue: true,
  });
  await Bun.sleep(850);
  const shot3 = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const p3 = path.join(OUT_DIR, 'nfs_aq88_xray.png');
  fs.writeFileSync(p3, Buffer.from(shot3.data, 'base64'));
  console.log('[SAVED]', p3);

  // Mobile 390x844 DPR 2 touch-safe check
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  const mobDeadline = Date.now() + 18000;
  let mobState = { ready: false };
  while (Date.now() < mobDeadline) {
    const res = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const bay = document.querySelector('.nfs-bay');
        const m = document.querySelector('.webgl-mount');
        const trialBtns = [...document.querySelectorAll('.nav-trial-desktop, .mobile-trial-btn')]
          .filter(el => getComputedStyle(el).display !== 'none').length;
        return {
          ready: !!bay?.classList.contains('is-3d-ready'),
          mobileScrollW: document.documentElement.scrollWidth,
          visibleHeaderTrialBtns: trialBtns,
          touchAction: m ? getComputedStyle(m).touchAction : '',
        };
      })()`,
      returnByValue: true,
    });
    mobState = res.result.value;
    if (mobState.ready) break;
    await Bun.sleep(350);
  }
  await Bun.sleep(600);
  console.log('[STATE mobile]', JSON.stringify(mobState));
  const shotMob = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const pMob = path.join(OUT_DIR, 'nfs_aq88_mobile_390.png');
  fs.writeFileSync(pMob, Buffer.from(shotMob.data, 'base64'));
  console.log('[SAVED]', pMob);

  console.log('[ERRORS]', JSON.stringify(cdp.errors));
} finally {
  cdp?.close();
  try { chrome?.kill('SIGKILL'); } catch {}
  try { srv?.kill('SIGKILL'); } catch {}
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
