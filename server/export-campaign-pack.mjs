#!/usr/bin/env node
/**
 * AutoQuote AU — Melbourne Campaign Asset Finisher
 * Upgrades raw campaign visuals & 9:16 Reels video into 1080p safe-zone captioned Meta/LinkedIn ad creatives
 * + branded Assessor PDF Audit 4:5 creative + A4/A5 Print-Ready Melbourne Flyer PDF.
 */

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function findBrowserExecutable() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chromium/Chrome/Edge browser found.');
}

async function withCdpBrowser(fn) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aq-camp-'));
  const proc = spawn(
    findBrowserExecutable(),
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${tmpDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  let ws = null;
  try {
    const wsBrowserUrl = await new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error(`Browser timeout: ${buf}`)), 8000);
      proc.stderr.on('data', (d) => {
        buf += d.toString('utf8');
        const m = buf.match(/DevTools listening on (ws:\/\/[^\r\n]+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1].trim());
        }
      });
    });

    const port = new URL(wsBrowserUrl).port;
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    let nextId = 1;
    const pending = new Map();
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
      ws.onmessage = (evt) => {
        const msg = JSON.parse(
          typeof evt.data === 'string' ? evt.data : Buffer.from(evt.data).toString('utf8')
        );
        if (msg.id && pending.has(msg.id)) {
          const { res, rej } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
        }
      };
    });

    const send = (method, params = {}) =>
      new Promise((res, rej) => {
        const id = nextId++;
        pending.set(id, { res, rej });
        ws.send(JSON.stringify({ id, method, params }));
      });

    await send('Page.enable');
    await send('Runtime.enable');
    return await fn({ send, tmpDir });
  } finally {
    try { ws?.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

async function renderTransparentOverlay({ send, tmpDir }, filename, width, height, bodyHtml) {
  const htmlFile = path.join(tmpDir, `${filename}.html`);
  const html = `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${width}px; height: ${height}px; background: transparent; overflow: hidden; font-family: 'Segoe UI', Inter, Arial, sans-serif; }
  .canvas { position: relative; width: ${width}px; height: ${height}px; }
  .top-pill {
    position: absolute; top: 190px; left: 50%; transform: translateX(-50%);
    display: inline-flex; align-items: center; gap: 10px;
    padding: 12px 26px; border-radius: 999px;
    font-size: 23px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase;
    box-shadow: 0 12px 30px rgba(0,0,0,0.48); white-space: nowrap;
  }
  .pill-red { background: rgba(15, 23, 42, 0.92); color: #fff; border: 2.5px solid #ef4444; }
  .pill-emerald { background: rgba(15, 23, 42, 0.92); color: #fff; border: 2.5px solid #10b981; }
  .pill-amber { background: rgba(15, 23, 42, 0.94); color: #f59e0b; border: 2.5px solid #f59e0b; }
  .dot { width: 13px; height: 13px; border-radius: 50%; display: inline-block; }
  .bottom-card {
    position: absolute; bottom: 325px; left: 54px; right: 54px;
    background: rgba(11, 21, 40, 0.93);
    border-top: 6px solid #f59e0b;
    border-radius: 18px;
    padding: 28px 32px;
    text-align: center;
    box-shadow: 0 22px 50px rgba(0,0,0,0.62);
  }
  .h-big {
    font-family: Impact, 'Arial Narrow', 'Segoe UI Black', sans-serif;
    font-size: 64px; line-height: 1.03; letter-spacing: 0.01em;
    color: #ffffff; text-transform: uppercase;
  }
  .sub {
    margin-top: 12px; font-size: 25px; font-weight: 700; color: #e2e8f0; line-height: 1.3;
  }
  .cta-amber {
    margin-top: 18px; background: #f59e0b; color: #0b1528;
    font-size: 29px; font-weight: 900; letter-spacing: 0.04em;
    padding: 15px 22px; border-radius: 10px; text-transform: uppercase;
  }
  .url-line {
    margin-top: 14px; font-size: 23px; font-weight: 700; color: #cbd5e1;
  }
</style>
</head>
<body><div class="canvas">${bodyHtml}</div></body>
</html>`;
  fs.writeFileSync(htmlFile, html, 'utf8');

  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 0, g: 0, b: 0, a: 0 },
  });
  await send('Page.navigate', { url: `file:///${htmlFile.replace(/\\/g, '/')}` });
  await new Promise((r) => setTimeout(r, 180));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const outPng = path.join(tmpDir, `${filename}.png`);
  fs.writeFileSync(outPng, Buffer.from(shot.data, 'base64'));
  return outPng;
}

async function renderBrandedAd03({ send, tmpDir }, srcJpgPath, outJpgPath) {
  const b64 = fs.readFileSync(srcJpgPath).toString('base64');
  const htmlFile = path.join(tmpDir, 'ad03-branded.html');
  const html = `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1080px; height: 1350px; overflow: hidden; font-family: 'Segoe UI', Inter, Arial, sans-serif; background: #0b1528; }
  .photo {
    position: relative; width: 1080px; height: 895px; overflow: hidden;
    background: url('data:image/jpeg;base64,${b64}') center 38% / cover no-repeat;
  }
  .hud-card {
    position: absolute; top: 300px; left: 95px; width: 430px;
    transform: rotate(-11deg);
    background: rgba(255, 255, 255, 0.96);
    border: 2px solid #cbd5e1; border-top: 6px solid #dc2626;
    border-radius: 10px; padding: 16px 18px;
    box-shadow: 0 18px 36px rgba(15, 23, 42, 0.28);
  }
  .hud-kicker { font-size: 13px; font-weight: 900; color: #dc2626; letter-spacing: 0.05em; text-transform: uppercase; }
  .hud-title { font-size: 19px; font-weight: 800; color: #0f172a; margin-top: 3px; }
  .hud-row { display: flex; justify-content: space-between; font-size: 15px; padding: 5px 0; border-bottom: 1px solid #e2e8f0; color: #334155; font-weight: 600; }
  .hud-row strong { color: #0f172a; font-weight: 800; }
  .hud-green { color: #047857 !important; font-weight: 800 !important; }
  .hud-alert {
    margin-top: 8px; background: #fef2f2; border: 1.5px solid #fca5a5; color: #b91c1c;
    font-size: 13.5px; font-weight: 800; padding: 6px 9px; border-radius: 6px;
  }
  .banner {
    width: 1080px; height: 455px; background: #0b1528;
    border-top: 14px solid #f59e0b;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 26px 52px; text-align: center;
  }
  .headline {
    font-family: Impact, 'Arial Narrow', 'Segoe UI Black', sans-serif;
    font-size: 74px; line-height: 1.02; color: #fff; text-transform: uppercase; letter-spacing: 0.01em;
  }
  .subline {
    margin-top: 14px; font-size: 24px; font-weight: 700; color: #e2e8f0; letter-spacing: 0.03em; text-transform: uppercase;
  }
  .cta {
    margin-top: 22px; background: #f59e0b; color: #0b1528;
    font-size: 27px; font-weight: 900; letter-spacing: 0.05em;
    padding: 14px 44px; border-radius: 6px; text-transform: uppercase;
  }
  .brand {
    margin-top: 20px; font-size: 23px; font-weight: 600; color: #f8fafc;
  }
</style>
</head>
<body>
  <div class="photo">
    <div class="hud-card">
      <div class="hud-kicker">Capricorn / Pentana PDF Audit · 1.4s</div>
      <div class="hud-title">OEM Dealer Quote #300468A</div>
      <div class="hud-row"><span>Dealer List RRP (Ex-GST)</span><strong>A$3,458.62</strong></div>
      <div class="hud-row"><span>Capricorn Trade Net</span><strong>A$3,150.44</strong></div>
      <div class="hud-row"><span>Trade Margin Split</span><strong class="hud-green">A$308.18 (8.9%)</strong></div>
      <div class="hud-alert">⚠ FLAGGED: 7/10 B.O. · EX CHINA NO ETA (A$4,275 Hire Risk)</div>
    </div>
  </div>
  <div class="banner">
    <div class="headline">1-CLICK CAPRICORN PDF AUDIT</div>
    <div class="subline">LIST RRP VS TRADE NET • NO-ETA BACKORDER &amp; 65% WRITE-OFF CHECK</div>
    <div class="cta">FREE 2-HOUR TRIAL • NO CARD</div>
    <div class="brand">AutoQuote AU • digitalworldau.com/autoquote-au</div>
  </div>
</body>
</html>`;
  fs.writeFileSync(htmlFile, html, 'utf8');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1080,
    height: 1350,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 11, g: 21, b: 40, a: 1 },
  });
  await send('Page.navigate', { url: `file:///${htmlFile.replace(/\\/g, '/')}` });
  await new Promise((r) => setTimeout(r, 250));
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 94 });
  fs.writeFileSync(outJpgPath, Buffer.from(shot.data, 'base64'));
}

async function renderFinishedCarouselSlide2({ send, tmpDir }, srcJpgPath, outJpgPath) {
  const b64 = fs.readFileSync(srcJpgPath).toString('base64');
  const htmlFile = path.join(tmpDir, 'ig-slide2.html');
  const html = `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1024px; height: 1024px; overflow: hidden; font-family: 'Segoe UI', Inter, Arial, sans-serif; background: #0b1528; }
  .frame {
    position: relative; width: 1024px; height: 1024px;
    background: url('data:image/jpeg;base64,${b64}') center center / 100% 100% no-repeat;
  }
  .hud-pill {
    position: absolute; top: 34px; right: 34px;
    background: rgba(11, 21, 40, 0.9);
    border: 2px solid #10b981; border-radius: 999px;
    padding: 8px 18px; color: #f8fafc;
    font-size: 15px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase;
    box-shadow: 0 10px 24px rgba(0,0,0,0.35);
  }
  .footer-bar {
    position: absolute; left: 0; right: 0; bottom: 0; height: 118px;
    background: #0b1528;
    border-top: 10px solid #f59e0b;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    text-align: center; padding: 0 28px;
  }
  .h1 {
    font-family: Impact, 'Arial Narrow', 'Segoe UI Black', sans-serif;
    font-size: 42px; line-height: 1.04; color: #ffffff; letter-spacing: 0.015em; text-transform: uppercase;
  }
  .sub {
    margin-top: 5px; font-size: 16.5px; font-weight: 800; color: #f59e0b; letter-spacing: 0.05em; text-transform: uppercase;
  }
</style>
</head>
<body>
  <div class="frame">
    <div class="hud-pill">3-ZONE AI YARD TRIAGE · 88 SEC</div>
    <div class="footer-bar">
      <div class="h1">SNAP 1 YARD PHOTO → FIRST DRAFT</div>
      <div class="sub">163 AU MAKES • LIVE WRECKER FEED • XERO &amp; MYOB AU CSV</div>
    </div>
  </div>
</body>
</html>`;
  fs.writeFileSync(htmlFile, html, 'utf8');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1024,
    height: 1024,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await send('Page.navigate', { url: `file:///${htmlFile.replace(/\\/g, '/')}` });
  await new Promise((r) => setTimeout(r, 250));
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
  fs.writeFileSync(outJpgPath, Buffer.from(shot.data, 'base64'));
}

async function renderPrintFlyerPdf({ send, tmpDir }, flyerJpgPath, outPdfPath) {
  const b64 = fs.readFileSync(flyerJpgPath).toString('base64');
  const htmlFile = path.join(tmpDir, 'flyer-print.html');
  const html = `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: 210mm 280mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 210mm; height: 280mm; margin: 0; background: #0b1528; overflow: hidden; }
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
</head>
<body><img src="data:image/jpeg;base64,${b64}" alt="AutoQuote AU Melbourne Workshop Flyer" /></body>
</html>`;
  fs.writeFileSync(htmlFile, html, 'utf8');
  await send('Page.navigate', { url: `file:///${htmlFile.replace(/\\/g, '/')}` });
  await new Promise((r) => setTimeout(r, 250));
  const pdf = await send('Page.printToPDF', {
    printBackground: true,
    preferCSSPageSize: true,
    marginTop: 0,
    marginBottom: 0,
    marginLeft: 0,
    marginRight: 0,
  });
  fs.writeFileSync(outPdfPath, Buffer.from(pdf.data, 'base64'));
}

async function main() {
  const packDir = 'C:\\Users\\papic\\Desktop\\AutoQuote_AU_Melbourne_Ads';
  fs.mkdirSync(packDir, { recursive: true });

  const dlFlyer = 'C:\\Users\\papic\\Downloads\\Gemini_Generated_Image_093d9d996f849363.jpeg';
  const dlVideo = 'C:\\Users\\papic\\Downloads\\gemini_generated_video_e536fa11.mp4';
  const dlIg1 = 'C:\\Users\\papic\\Downloads\\Gemini_Generated_Image_7b44ba9f44f5ffc3.jpeg';
  const dlIg2 = 'C:\\Users\\papic\\Downloads\\Gemini_Generated_Image_7b44ba9f44f5ffc3 (1).jpeg';
  const dlIg3 = 'C:\\Users\\papic\\Downloads\\Gemini_Generated_Image_7b44ba9f44f5ffc3 (2).jpeg';

  const flyerOut = path.join(packDir, '05_Melbourne_Workshop_Print_Flyer_3x4.jpg');
  const flyerPdfOut = path.join(packDir, '05B_Melbourne_Workshop_Print_Flyer_PRINT_READY.pdf');
  const rawVidOut = path.join(packDir, '06_Promo_Reel_Raw_9x16.mp4');
  const capVidOut = path.join(packDir, '07_Promo_Reel_1080p_WITH_CAPTIONS_9x16.mp4');
  const ad03Raw = path.join(packDir, '03_Assessor_Desk_PDF_Audit_4x5.jpg');
  const ad03Branded = path.join(packDir, '03B_Assessor_Desk_PDF_Audit_BRANDED_4x5.jpg');
  const ig1Out = path.join(packDir, '08_IG_Carousel_Slide1_9PM_1x1.jpg');
  const ig2Out = path.join(packDir, '09_IG_Carousel_Slide2_Yard_Photo_1x1.jpg');
  const ig3Out = path.join(packDir, '10_IG_Carousel_Slide3_PDF_Audit_CTA_1x1.jpg');

  if (fs.existsSync(dlFlyer)) fs.copyFileSync(dlFlyer, flyerOut);
  if (fs.existsSync(dlVideo)) fs.copyFileSync(dlVideo, rawVidOut);
  if (fs.existsSync(dlIg1)) fs.copyFileSync(dlIg1, ig1Out);
  if (fs.existsSync(dlIg3)) fs.copyFileSync(dlIg3, ig3Out);

  await withCdpBrowser(async (ctx) => {
    if (fs.existsSync(dlIg2)) {
      await renderFinishedCarouselSlide2(ctx, dlIg2, ig2Out);
      console.log(`[Campaign Pack] Generated ${ig2Out}`);
    }
    if (fs.existsSync(ad03Raw)) {
      await renderBrandedAd03(ctx, ad03Raw, ad03Branded);
      console.log(`[Campaign Pack] Generated ${ad03Branded}`);
    }

    if (fs.existsSync(flyerOut)) {
      await renderPrintFlyerPdf(ctx, flyerOut, flyerPdfOut);
      console.log(`[Campaign Pack] Generated ${flyerPdfOut}`);
    }

    if (fs.existsSync(rawVidOut) && !fs.existsSync(capVidOut)) {
      const ov1 = await renderTransparentOverlay(
        ctx,
        'ov1',
        1080,
        1920,
        `<div class="top-pill pill-red"><span class="dot" style="background:#ef4444;"></span>9:15 PM · MELBOURNE PANEL SHOP</div>
         <div class="bottom-card">
           <div class="h-big">STILL QUOTING AT 9 PM?</div>
           <div class="sub">Chasing wreckers &amp; checking Capricorn PDFs by hand</div>
         </div>`
      );

      const ov2 = await renderTransparentOverlay(
        ctx,
        'ov2',
        1080,
        1920,
        `<div class="top-pill pill-emerald"><span class="dot" style="background:#10b981;"></span>7:45 AM · AUTOQUOTE AU</div>
         <div class="bottom-card">
           <div class="h-big">1 YARD PHOTO → 88-SEC DRAFT</div>
           <div class="sub">163 AU Makes · Live Wrecker Feed · 1-Click Capricorn PDF Audit</div>
         </div>`
      );

      const ov3 = await renderTransparentOverlay(
        ctx,
        'ov3',
        1080,
        1920,
        `<div class="top-pill pill-amber">WORKS ALONGSIDE iBODYSHOP &amp; ESTIMAGE</div>
         <div class="bottom-card">
           <div class="h-big">AUTOQUOTE AU</div>
           <div class="sub">10% GST · Xero &amp; MYOB AU CSV · 6 AU Insurer Write-Off Rules</div>
           <div class="cta-amber">FREE 2-HOUR TRIAL • NO CARD</div>
           <div class="url-line">digitalworldau.com/autoquote-au · +61 423 269 586</div>
         </div>`
      );

      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-i',
          rawVidOut,
          '-i',
          ov1,
          '-i',
          ov2,
          '-i',
          ov3,
          '-filter_complex',
          '[0:v]scale=1080:1920:flags=lanczos[base];' +
            '[base][1:v]overlay=0:0:enable=\'between(t,0.15,4.85)\'[v1];' +
            '[v1][2:v]overlay=0:0:enable=\'between(t,5.15,10.85)\'[v2];' +
            '[v2][3:v]overlay=0:0:enable=\'gte(t,11.05)\'[vout]',
          '-map',
          '[vout]',
          '-map',
          '0:a',
          '-c:v',
          'libx264',
          '-preset',
          'medium',
          '-crf',
          '19',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          capVidOut,
        ],
        { stdio: 'inherit' }
      );
      console.log(`[Campaign Pack] Generated 1080x1920 captioned Reel -> ${capVidOut}`);
    }
  });
}

main().catch((err) => {
  console.error('[Campaign Pack Error]', err);
  process.exit(1);
});
