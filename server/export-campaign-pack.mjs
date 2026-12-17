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

async function renderSotirSalesBiblePdf({ send, tmpDir }, outPdfPath) {
  const htmlFile = path.join(tmpDir, 'sotir-sales-bible.html');
  const html = `<!DOCTYPE html>
<html lang="bg">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: A4; margin: 11mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #0f172a; margin: 0; font-size: 9.4px; line-height: 1.42; }
  .cover-bar {
    background: #0b1528; color: #fff; border-bottom: 5px solid #f59e0b;
    border-radius: 8px; padding: 13px 16px; margin-bottom: 10px;
    display: flex; justify-content: space-between; align-items: center;
  }
  .cover-bar h1 { margin: 0; font-size: 16px; letter-spacing: 0.01em; color: #fff; }
  .cover-bar .sub { color: #cbd5e1; font-size: 9.2px; margin-top: 3px; }
  .cover-bar .right { text-align: right; font-size: 8.8px; color: #fde68a; font-weight: 700; line-height: 1.45; }
  .golden-rule {
    background: #fffbeb; border: 1.5px solid #f59e0b; border-left: 5px solid #d97706;
    border-radius: 6px; padding: 8px 11px; margin-bottom: 10px; font-size: 9.3px;
  }
  h2 {
    margin: 11px 0 5px; font-size: 11.2px; text-transform: uppercase; letter-spacing: 0.03em;
    color: #0b1528; border-bottom: 2px solid #f59e0b; padding-bottom: 3px;
    page-break-after: avoid;
  }
  .pitch-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-bottom: 8px; }
  .p-card { background: #f8fafc; border: 1px solid #cbd5e1; border-top: 3px solid #0b1528; border-radius: 6px; padding: 7px 9px; }
  .p-card strong { display: block; color: #b91c1c; font-size: 9.2px; margin-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; font-size: 8.6px; margin-bottom: 8px; }
  th { background: #0b1528; color: #fff; text-align: left; padding: 5px 6px; font-size: 8.1px; text-transform: uppercase; }
  td { padding: 4.5px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
  .pro-row td { background: #ecfdf5 !important; font-weight: 600; }
  .badge { display: inline-block; padding: 1px 5px; border-radius: 4px; font-size: 7.5px; font-weight: 800; background: #f59e0b; color: #0b1528; }
  .facts-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin-bottom: 8px; }
  .fact { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 5px; padding: 6px 8px; font-size: 8.6px; }
  .fact b { color: #0b1528; }
  .page-break { page-break-before: always; }
  .script-box {
    border: 1.2px solid #cbd5e1; border-left: 4px solid #0b1528; border-radius: 6px;
    background: #ffffff; padding: 8px 10px; margin-bottom: 8px; page-break-inside: avoid;
  }
  .script-box.hot { border-left-color: #b91c1c; background: #fef2f2; }
  .script-box.sms { border-left-color: #059669; background: #ecfdf5; }
  .script-head { font-weight: 800; font-size: 9.6px; color: #0b1528; margin-bottom: 4px; display: flex; justify-content: space-between; }
  .script-en { font-style: italic; color: #1e293b; font-size: 9px; line-height: 1.45; }
  .script-note { font-size: 8.2px; color: #475569; margin-bottom: 4px; font-weight: 600; }
  .obj-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
  .obj { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6.5px 8.5px; background: #f8fafc; page-break-inside: avoid; }
  .obj .q { font-weight: 800; color: #b91c1c; font-size: 8.7px; margin-bottom: 3px; }
  .obj .a { font-size: 8.4px; color: #0f172a; line-height: 1.38; }
  .schedule-bar {
    background: #0b1528; color: #f8fafc; border-radius: 6px; padding: 8px 11px; margin-top: 8px;
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; font-size: 8.4px;
  }
  .schedule-bar strong { color: #f59e0b; display: block; font-size: 9px; margin-bottom: 2px; }
  .foot { margin-top: 8px; font-size: 7.8px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 4px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="cover-bar">
    <div>
      <h1>AUTOQUOTE AU — ТЪРГОВСКА БИБЛИЯ ЗА СОТИР (МЕЛБЪРН)</h1>
      <div class="sub">Какво предлагаме · Защо нямаме аналог в Австралия · Цени (AUD) · Телефонни скриптове &amp; Възражения</div>
    </div>
    <div class="right">
      <div>autoquote.digitalworldau.com</div>
      <div>digitalworldau.com/autoquote-au</div>
      <div>Melbourne Desk: +61 423 269 586</div>
    </div>
  </div>

  <div class="golden-rule">
    <strong>ЗЛАТНОТО ПРАВИЛО НА СОТИР:</strong> На първото обаждане <u>НЕ продаваш абонамент с карта по телефона</u>. Целта ти за 60–90 секунди е една: да им запалиш интереса и да им пратиш по SMS/WhatsApp линка за <strong>безплатния 2-часов тест БЕЗ кредитна карта</strong> (таймерът стои на пауза докато не влязат за пръв път!).
  </div>

  <h2>1. Какво предлагаме с 3 изречения (научи го наизуст)</h2>
  <div class="pitch-3">
    <div class="p-card">
      <strong>1. Работи ДО iBodyshop &amp; EstImage</strong>
      НЕ ги караме да си сменят стария застрахователен софтуер. AutoQuote AU стои до него и чисти 80% от бавната вечерна хамалогия.
    </div>
    <div class="p-card">
      <strong>2. 88-сек оферта от снимка в двора</strong>
      Снимат колата с телефона → готова NTAR/LTAR чернова (50 AU операции + EV), живи цени от морги/eBay AU (163 марки) и 1-клик Xero/MYOB CSV.
    </div>
    <div class="p-card">
      <strong>3. 1.4-сек Capricorn / Pentana PDF одит</strong>
      Пускат дилърски PDF → разделя List RRP от Trade Net маржа и хваща <strong>EX CHINA NO ETA</strong> капани с рент-а-кар (A$4,275 риск) ПРЕДИ разглобяване!
    </div>
  </div>

  <h2>2. Защо НЯМАМЕ АНАЛОГ на австралийския пазар (7-те уникални коза)</h2>
  <table>
    <thead>
      <tr>
        <th style="width:24px;">#</th>
        <th style="width:28%;">Какво има AutoQuote AU</th>
        <th style="width:32%;">Старите (iBodyshop / EstImage / AudaNet / PartsCheck)</th>
        <th>Реалната полза за клиента (AUD)</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><strong>1</strong></td><td><strong>1-Клик Capricorn / Pentana PDF Одит (1.4 сек)</strong></td><td>Ръчно ровене и преписване в Excel по 30–60 мин на кола.</td><td>Вади мигновено <strong>Dealer List RRP vs Trade Net</strong> марж (напр. A$3,458.62 vs A$3,150.44 = A$308.18 / 8.9%).</td></tr>
      <tr><td><strong>2</strong></td><td><strong>Детектор за EX CHINA NO ETA + Рент-а-кар риск</strong></td><td><strong>НИКОЙ в Австралия го няма!</strong> Разбират чак след като разглобят колата.</td><td>Алармира за части без ETA + NOT RETURN и смята <strong>45 дни рент-а-кар риск (A$4,275 @ A$95/ден)</strong> преди разглобяване.</td></tr>
      <tr><td><strong>3</strong></td><td><strong>88-сек AI визия (91.7% recall · 0.0% отблясъци)</strong></td><td>Ръчно цъкане на панели; евтините AI се бъркат от мокра боя и коли на заден фон.</td><td>3 зони (Зелено/Жълто/Червено) + подсещания зад бронята. <strong>Оценителят винаги запазва пълния контрол.</strong></td></tr>
      <tr><td><strong>4</strong></td><td><strong>6 AU застрахователя + Salvage + WOVR</strong></td><td>Смятане на калкулатор; риск да разглобят тотална щета.</td><td>IAG/NRMA (65%), Suncorp (68%), Allianz (65%), QBE (65%), RACQ/RAA (67%), Youi (70%) + Pickles/Manheim Salvage + WOVR.</td></tr>
      <tr><td><strong>5</strong></td><td><strong>AS 5732:2022 EV стандарт + 50 AU нормовремена</strong></td><td>Масово изпускат EV операции за BYD, Geely, MG, Tesla и губят пари.</td><td>По VIN хваща EV коли и предупреждава за HV LOTO, &lt;60°C камера и ADAS радар + 1-клик 2K боя (A$52/ч).</td></tr>
      <tr><td><strong>6</strong></td><td><strong>163 AU марки / 2,047 модела + Живо AU Wrecker API</strong></td><td>Звънене по 5 морги и 10 отворени таба в браузъра.</td><td>Живо eBay AU &amp; локална база + импорт на собствени Dealer / PartsCheck CSV &amp; REST ценоразписи.</td></tr>
      <tr><td><strong>7</strong></td><td><strong>Xero + MYOB + DMS CSV · MVIRI A4 · БЕЗ договор</strong></td><td>12–24 мес. договори, такси за инсталация, ръчно преписване в счетоводството.</td><td><strong>30-дневни планове без обвързване</strong>, 10% GST ATO фактура, SHA-256 защита и <strong>1-клик Windows Desktop икона</strong>.</td></tr>
    </tbody>
  </table>

  <h2>3. Всичко, което клиентът трябва да знае (Цени в AUD &amp; Гаранции)</h2>
  <table>
    <thead>
      <tr>
        <th style="width:19%;">План</th>
        <th style="width:15%;">Цена (AUD)</th>
        <th style="width:24%;">За кого е</th>
        <th>Какво получава клиентът</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><strong>2-Hour Trial</strong></td><td><strong>A$0 (без карта)</strong></td><td>Всеки за проба вечер</td><td>Таймерът НЕ тече до 1-ви вход! 25 търсения + 1 тест на PDF одитора, 6 застрахователя и Xero/MYOB + готов 1-клик Geely #300468A пример.</td></tr>
      <tr><td><strong>STARTER</strong></td><td><strong>A$299 / 30 дни</strong></td><td>Малки частни / кеш сервизи</td><td>1 компютър · 150 търсения/седм. · 163 марки · 50 AU операции · Неограничени A4 оферти, ATO Tax Invoices (10% GST), Xero &amp; MYOB CSV.</td></tr>
      <tr class="pro-row"><td><strong>PRO <span class="badge">ХИТ №1</span></strong></td><td><strong>A$449 / 30 дни</strong></td><td>Оценители &amp; активни сервизи</td><td>2 компютъра · 400 търсения/седм. · <strong>НЕОГРАНИЧЕН</strong> Capricorn/Pentana PDF одит, 6 застрахователя + Salvage/WOVR, Bulk eBay AU, Xero/MYOB/DMS CSV + REST конектор.</td></tr>
      <tr><td><strong>TEAM</strong></td><td><strong>A$799 / 30 дни</strong></td><td>Големи сервизи / автопаркове</td><td>До 5 компютъра · 1,000 търсения/седм. · Всичко неограничено + приоритетна настройка и поддръжка от Мелбърн.</td></tr>
    </tbody>
  </table>

  <div class="facts-grid">
    <div class="fact"><b>• Нулево обвързване:</b> 30-дневни планове през Stripe (AUD, 10% GST). Без 12-месечни договори и без скрити такси.</div>
    <div class="fact"><b>• Изплаща се от 1-вата кола:</b> 1 хванат надценен детайл (A$600+) или спестен NO-ETA рент-а-кар (A$4,275) плаща PRO за 1 година.</div>
    <div class="fact"><b>• Web + 1-клик Windows Desktop:</b> Никакви IT инсталации — влизат през Chrome/Edge и с 1 клик бутонът „Desktop App“ го закача на десктопа.</div>
    <div class="fact"><b>• 100% поверителност (AU Privacy):</b> Офертите, снимките и маржовете на сервиза НИКОГА не се споделят с конкуренти или застрахователи.</div>
  </div>

  <div class="page-break"></div>

  <h2>4. Готови телефонни скриптове за Сотир (чети ги естествено на австралийски английски)</h2>

  <div class="script-box">
    <div class="script-head"><span>СКРИПТ А — Студено обаждане към Smash Repair сервиз (собственик / оценител)</span><span>60–90 сек</span></div>
    <div class="script-note">Тон: спокоен, колегиален („mate“), без агресивно продаване. Отваряне → Удар → Линк за 2-часовия безплатен тест.</div>
    <div class="script-en">
      <strong>[Отваряне]:</strong> "G'day mate, Sotir here from Digital World AU in Melbourne — am I speaking with the owner or estimator at [Shop Name]? Look, I won't keep you — I know you're flat out on the floor. Quick question: are you guys still stuck quoting private jobs at 9 PM or manually checking Capricorn dealer PDFs line-by-line?"<br/>
      <strong>[Удар — нямаме аналог]:</strong> "We built a Melbourne tool called <strong>AutoQuote AU</strong> that sits right alongside iBodyshop and EstImage — doesn't replace them. Two things no other Aussie software does: First, snap one yard photo and get an 88-second NTAR/LTAR first draft with live AU wrecker prices across 163 makes, 50 labour ops including EV safety, and 1-click Xero or MYOB AU CSV. Second, drop any Capricorn or Pentana dealer PDF in and in 1.4 seconds it splits Dealer List RRP vs your Capricorn Trade Net margin and flags any 'EX CHINA / NO ETA' backorders that could trap you in a $4,000 hire-car nightmare before you strip the car."<br/>
      <strong>[Затваряне към Trial]:</strong> "I'm not asking you to buy anything on the phone, mate. We've got a free 2-Hour Trial — no credit card, and the timer stays paused until you log in at your desk tonight. Mind if I text or email you the link right now so you can drop one real Capricorn PDF or yard photo in and see for yourself?"
    </div>
  </div>

  <div class="script-box">
    <div class="script-head"><span>СКРИПТ Б — Обаждане към Независим Автооценител (VSRI, Autohaus, Prestige, OA)</span><span>Цел: PRO A$449/м</span></div>
    <div class="script-en">
      "G'day [Name], Sotir calling from Digital World AU in Melbourne. We built <strong>AutoQuote AU</strong> with input from veteran Melbourne motor assessors specifically to kill the manual slog of auditing dealer and repairer PDFs. Drop any Capricorn or Pentana PDF in and in 1.4 seconds it splits List RRP vs Trade Net margin line-by-line, flags EX CHINA / NO ETA backorders with 45-day credit-hire demurrage risk, benchmarks parts against live AU wrecker pricing, and runs all 6 AU insurer write-off thresholds plus Pickles/Manheim salvage break-even and Austroads WOVR checks. We even pre-loaded a real Melbourne Geely EX5 Capricorn sample inside Step 2 so you can test it in 30 seconds — free 2-hour trial, no card. Can I text you the link so you can have a quick squiz?"
    </div>
  </div>

  <div class="script-box hot">
    <div class="script-head"><span>СКРИПТ В — „Правилото на 15-те минути“ (веднага щом видиш имейл [AQ-TRIAL-...])</span><span>3× по-високи продажби!</span></div>
    <div class="script-en">
      "G'day [Name], Sotir from AutoQuote AU here in Melbourne — saw you just kicked off your 2-hour trial! Just a quick courtesy call to make sure everything opened smoothly. Have you tried dropping one of your own Capricorn PDFs into Step 2 yet, or clicking the 1-click Geely sample? If you've got 2 minutes right now, I'll show you the List-vs-Net toggle and the Xero/MYOB export so you get full value out of your trial."
    </div>
  </div>

  <div class="script-box sms">
    <div class="script-head"><span>СКРИПТ Г — SMS / WhatsApp веднага след разговора (пращай до 60 сек след затваряне!)</span><span>Копирай и прати</span></div>
    <div class="script-en">
      G'day [Name], Sotir here from Digital World AU (Melbourne) — great chatting just now! Here's your free 2-Hour AutoQuote AU trial (no card — timer pauses until you sign in): https://digitalworldau.com/autoquote-au/ — Quick tip: click "Step 2 -&gt; Load Geely Capricorn #300468A Sample" (or drop in one of your own dealer PDFs) to see the List-vs-Net margin &amp; NO-ETA hire-car check in 1.4 seconds. Sing out anytime on +61 423 269 586!
    </div>
  </div>

  <h2>5. Броня срещу 8-те най-чести възражения (готови отговори за Сотир)</h2>
  <div class="obj-grid">
    <div class="obj">
      <div class="q">1. „Вече ползваме iBodyshop / EstImage / AudaNet.“</div>
      <div class="a">"Perfect — don't touch them! AutoQuote AU sits right alongside iBodyshop &amp; EstImage as a fast pre-audit &amp; private/fleet desk. It catches 65% write-offs &amp; NO-ETA backorders BEFORE you strip the car and exports clean DMS, Xero &amp; MYOB CSVs."</div>
    </div>
    <div class="obj">
      <div class="q">2. „AI не вижда скритите щети зад бронята!“</div>
      <div class="a">"100% agree, mate — no software has X-ray vision. It strips glare &amp; parked cars to draft visible panels in 88 sec, then automatically adds behind-the-bumper strip-down &amp; AS 5732 EV prompts. Your estimator always signs off."</div>
    </div>
    <div class="obj">
      <div class="q">3. „A$299 / A$449 на месец е още един разход.“</div>
      <div class="a">"Catching ONE overquoted part or ONE 'EX CHINA NO ETA' rim that traps a hire car for 45 days saves A$600 to A$4,275 on a single job. One car pays for the whole year — and zero lock-in contract, 30 days at a time."</div>
    </div>
    <div class="obj">
      <div class="q">4. „Прати ми имейл / сега съм зает.“</div>
      <div class="a">"No dramas at all, mate — I'll send a 3-line email with a real 1-page Melbourne Capricorn audit PDF attached so you can glance at it with your coffee tonight. What's the best email for the estimator desk?"</div>
    </div>
    <div class="obj">
      <div class="q">5. „Имаме си PartsCheck и дилъри по Capricorn.“</div>
      <div class="a">"Awesome — AutoQuote AU works straight off your Capricorn dealer PDFs and PartsCheck CSV pricebooks. Instead of eyeballing 20 lines for 'EX CHINA NO ETA' or 'NOT RETURN', it audits the whole sheet in 1.4 seconds."</div>
    </div>
    <div class="obj">
      <div class="q">6. „Сложно ли е за инсталиране на компютрите?“</div>
      <div class="a">"Zero IT headache — runs straight in Chrome or Edge on any Windows PC, and there's a 1-click 'Desktop App' button inside that pins it straight to your Windows desktop."</div>
    </div>
    <div class="obj">
      <div class="q">7. „Споделяте ли нашите оферти със застрахователи?“</div>
      <div class="a">"Never. Full Australian Privacy Principles compliance — your quotes, photos and margins belong 100% to your workshop and are never shared with insurers or other shops."</div>
    </div>
    <div class="obj">
      <div class="q">8. „Оценителят ни е на 60+ г. и не обича сложни неща.“</div>
      <div class="a">"We refined the Capricorn PDF audit flow with feedback from a 66-year-old Melbourne assessor with 30 years' experience. Big clean buttons: Upload PDF → Instant Audit → Export CSV or Print A4."</div>
    </div>
  </div>

  <div class="schedule-bar">
    <div><strong>СУТРЕШЕН ПРОЗОРЕЦ (07:15–08:30)</strong>Най-лесно се хваща собственикът преди лудницата. Звъни по 10–12 номера от CSV списъка (38 контакта).</div>
    <div><strong>СЛЕДОБЕДЕН ПРОЗОРЕЦ (16:00–17:30)</strong>Точно когато сядат да пишат оферти и мисълта „пак до 21:00 ч.“ ги удря най-силно!</div>
    <div><strong>ЛИЧНО ПОСЕЩЕНИЕ (ФЛАЕР 05B)</strong>В Pakenham, Berwick, Dandenong &amp; Moorabbin оставяш печатния флаер на рецепцията и пращаш Скрипт Г от паркинга.</div>
  </div>

  <div class="foot">
    <span>Digital World AU · AutoQuote AU Internal Sales Playbook (Melbourne, Victoria)</span>
    <span>Свързани файлове: MELBOURNE_38_TARGET_LEADS.csv · 05B_Melbourne_Workshop_Print_Flyer_PRINT_READY.pdf</span>
  </div>
</body>
</html>`;
  fs.writeFileSync(htmlFile, html, 'utf8');
  await send('Page.navigate', { url: `file:///${htmlFile.replace(/\\/g, '/')}` });
  await new Promise((r) => setTimeout(r, 250));
  const pdf = await send('Page.printToPDF', {
    printBackground: true,
    preferCSSPageSize: true,
    paperWidth: 8.27,
    paperHeight: 11.69,
    marginTop: 0,
    marginBottom: 0,
    marginLeft: 0,
    marginRight: 0,
  });
  fs.writeFileSync(outPdfPath, Buffer.from(pdf.data, 'base64'));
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
  const sotirBiblePdf = path.join(packDir, 'SOTIR_SALES_BIBLE_AUTOQUOTE_AU.pdf');

  if (fs.existsSync(dlFlyer)) fs.copyFileSync(dlFlyer, flyerOut);
  if (fs.existsSync(dlVideo)) fs.copyFileSync(dlVideo, rawVidOut);
  if (fs.existsSync(dlIg1)) fs.copyFileSync(dlIg1, ig1Out);
  if (fs.existsSync(dlIg3)) fs.copyFileSync(dlIg3, ig3Out);

  await withCdpBrowser(async (ctx) => {
    await renderSotirSalesBiblePdf(ctx, sotirBiblePdf);
    console.log(`[Campaign Pack] Generated ${sotirBiblePdf}`);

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
