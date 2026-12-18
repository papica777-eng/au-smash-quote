import { getAssessorLearningProfile, searchLocalCatalog, searchPrivateWorkshopParts } from './db.mjs';
import { analyzeImageOnServerNeural } from './neural-vision.mjs';
import { adjudicateVisionConsensusM78 } from './millennium-vision-firewall.mjs';
import { computeSymmetrySsim, verifyAnomalyCropWithVlm } from './surface-integrity-oracle.mjs';

const VALID_PANEL_CODES = new Set([
  'FR-BUMP',
  'FR-BONNET',
  'FR-GUARD',
  'FR-HEADL',
  'FR-GRILLE',
  'FR-RADSUP',
  'RR-BUMP',
  'RR-TAILGATE',
  'RR-QTR-REP',
  'RR-TAILLAMP',
  'SD-FDOOR-REP',
  'SD-RDOOR-REP',
  'SD-MIRROR',
  'SD-SILL',
  'GL-WIND',
]);

const DEFAULT_PANEL_KEYWORDS = {
  'FR-BUMP': 'front bumper',
  'FR-BONNET': 'bonnet',
  'FR-GUARD': 'front guard',
  'FR-HEADL': 'headlight',
  'FR-GRILLE': 'grille',
  'FR-RADSUP': 'radiator support',
  'RR-BUMP': 'rear bumper',
  'RR-TAILGATE': 'tailgate',
  'RR-QTR-REP': 'quarter panel',
  'RR-TAILLAMP': 'tail light',
  'SD-FDOOR-REP': 'front door',
  'SD-RDOOR-REP': 'rear door',
  'SD-MIRROR': 'door mirror',
  'SD-SILL': 'rocker panel',
  'GL-WIND': 'windscreen',
};

const KEYWORD_SYNONYMS = {
  'front bumper': ['front bumper', 'bumper bar'],
  bonnet: ['bonnet', 'hood'],
  'front guard': ['front guard', 'guard', 'fender'],
  headlight: ['headlight', 'headlamp'],
  grille: ['grille', 'grill'],
  'radiator support': ['radiator support', 'core support', 'front panel'],
  'rear bumper': ['rear bumper', 'rear bar'],
  tailgate: ['tailgate', 'bootlid', 'boot lid', 'trunk'],
  'quarter panel': ['quarter panel', 'rear guard'],
  'tail light': ['tail light', 'tail lamp', 'taillight'],
  'front door': ['front door', 'door shell'],
  'rear door': ['rear door', 'door shell'],
  'door mirror': ['door mirror', 'wing mirror', 'side mirror'],
  'rocker panel': ['rocker panel', 'sill panel', 'side sill'],
  windscreen: ['windscreen', 'windshield'],
};

const ACCESSORY_NOISE_RE =
  /\b(protector|protectors|cover|covers|decal|decals|sticker|emblem|badge|weather\s*shield|weathershield|stalk\s*switch|rocker\s*switch|switch|bulb|socket|clip\s*x?\d*|clips|retainer|eyebrow|eyelid|tint|tinted|flares|flare|overlay|trim\s*tape|lip|splitter|spoiler|diffuser|fog\s*light|indicator|liner|mudflap|strut|hinge|latch|handle|fastener|rivet|kit|bull\s*bar|bullbar|nudge\s*bar|brush\s*bar|bash\s*plate|sump\s*guard|stone\s*guard|bonnet\s*guard|headlight\s*guard|hood\s*guard|bonnet\s*scoop|scoop|cladding|moulding|mould|garnish|arch\s*trim|wheel\s*arch|camera|reverse\s*camera|weatherstrip)\b/i;

const PANEL_MATCH_RULES = {
  'FR-BUMP': { req: /\bbumper\b/i, forbid: /\b(tail\s*lamp|tail\s*light|rear|step\s*bumper|tow\s*bar|tow\s*ball|rear\s*bumper|fog\s*light|sensor|grille|front\s*guard|bumper\s*guard|bull\s*bar|bullbar|nudge\s*bar)\b/i, minPrice: 120 },
  'FR-BONNET': { req: /\b(bonnet|hood)\b/i, forbid: /\b(protector|badge|decal|strut|hinge|scoop|guard)\b/i, minPrice: 150 },
  'FR-GUARD': { req: /\b(guard|fender)\b/i, forbid: /\b(liner|flare|mudflap|rear|quarter|bonnet|hood|scoop|bull\s*bar|bullbar|nudge\s*bar|brush\s*bar|bumper\s*bar|stone\s*guard|bonnet\s*guard|headlight\s*guard|sump\s*guard|bash\s*plate|grille\s*guard|weather\s*shield|weathershield|cladding|moulding|mould)\b/i, minPrice: 100 },
  'FR-HEADL': { req: /\b(head\s*lamp|headlight)\b/i, forbid: /\b(protector|cover|switch|stalk|bulb|washer|tail)\b/i, minPrice: 120 },
  'FR-GRILLE': { req: /\bgrill/i, forbid: /\b(badge|emblem|lower\s*lip)\b/i, minPrice: 70 },
  'FR-RADSUP': { req: /\b(radiator\s*support|core\s*support|rad\s*support)\b/i, forbid: /\b(hose|cap|fan|bonnet|hood|bumper)\b/i, minPrice: 100 },
  'RR-BUMP': { req: /\b(rear\s*bumper|rear\s*bar|r\/bar)\b/i, forbid: /\b(tail\s*lamp|tail\s*light|taillight|tailgate|front\s*bumper|sensor|camera|reflector)\b/i, minPrice: 120 },
  'RR-TAILGATE': { req: /\b(tailgate|boot\s*lid|bootlid)\b/i, forbid: /\b(strut|handle|latch|switch|garnish|spoiler)\b/i, minPrice: 150 },
  'RR-QTR-REP': { req: /\b(quarter\s*panel|rear\s*guard)\b/i, forbid: /\b(glass|mould|flare|liner)\b/i, minPrice: 150 },
  'RR-TAILLAMP': { req: /\b(tail\s*lamp|tail\s*light|taillight)\b/i, forbid: /\b(bulb|socket|tint|cover|headlight)\b/i, minPrice: 70 },
  'SD-FDOOR-REP': { req: /\b(front\s*door|door\s*shell)\b/i, forbid: /\b(mirror|tailgate|sill|handle|switch|speaker|trim|seal|cladding)\b/i, minPrice: 150 },
  'SD-RDOOR-REP': { req: /\b(rear\s*door|door\s*shell)\b/i, forbid: /\b(mirror|tailgate|boot|sill|handle|switch|speaker|trim|seal|cladding)\b/i, minPrice: 150 },
  'SD-MIRROR': { req: /\bmirror\b/i, forbid: /\b(indicator|cover|cap|glass\s*only|switch)\b/i, minPrice: 80 },
  'SD-SILL': { req: /\b(sill|rocker)\b/i, forbid: /\b(protector|sticker|scuff\s*plate)\b/i, minPrice: 80 },
  'GL-WIND': { req: /\b(windscreen|windshield)\b/i, forbid: /\b(wiper|washer|sunshade|trim|camera|sensor|mirror)\b/i, minPrice: 150 },
};

const SYNTHETIC_TAG_RE = /^[A-Z]{2,3}-(?:[A-Z0-9-]+-)?(?:FRONT|REAR|DOOR|TAIL|HEAD|BONNET|GRILLE|PARKING|REVERSE|GUARD|MIRROR|RADIATOR|ROCKER|WINDSCREEN)/;

export function isSyntheticPartTag(partNo) {
  const up = String(partNo || '').trim().toUpperCase();
  return SYNTHETIC_TAG_RE.test(up) || /^(SDRIVE|XDRIVE)\d+[A-Z]*$/.test(up);
}

/**
 * Extracts real OEM/MPN part numbers from eBay AU listing titles while ignoring
 * vehicle year ranges (e.g. 2018-2022), engine/chassis codes (TGN128, KUN136, NZE164),
 * and model generation tags (MY22, PX3, W205).
 */
export function extractRealOemFromTitle(title) {
  const up = String(title || '').toUpperCase();
  const ignoreRe = /^(MY\d{2}|PX\d|MK\d|SERIES|GEN\d|19\d{2}|20\d{2}|TGN\d+|KUN\d+|GGN\d+|NZE\d+|ZRE\d+|GSU\d+|W\d{3}|G\d{2}|F\d{2}|E\d{2}|SDRIVE\d+[A-Z]*|XDRIVE\d+[A-Z]*|M\d{2,3}[A-Z]*|12V|24V|LED|HID|OEM|4WD|AWD|SUV|UTE)$/;

  // 1. Hyphenated OEM codes (e.g. 52119-0K992, 8651A-253WB, KB8A-50-221, 5K0-807-217)
  const hyphenMatches = up.match(/\b[A-Z0-9]{2,6}-[A-Z0-9]{2,6}(?:-[A-Z0-9]{2,5})?\b/g) || [];
  for (const cand of hyphenMatches) {
    if (/^(19|20)\d{2}-(19|20)\d{2}$/.test(cand)) continue;
    if (/^\d{2}-\d{2}$/.test(cand)) continue;
    if (!/\d/.test(cand)) continue;
    const compact = cand.replace(/-/g, '');
    if (compact.length >= 7 && compact.length <= 15 && !ignoreRe.test(compact)) {
      return cand;
    }
  }

  // 2. Compact alphanumeric OEM codes (e.g. 6410F220, 8651A253WB, MZ574707EX, 5271142140B1, 9018906065)
  const tokens = up.match(/\b[A-Z0-9]{7,15}\b/g) || [];
  for (const tok of tokens) {
    if (ignoreRe.test(tok)) continue;
    if (!/\d/.test(tok)) continue;
    // Skip pure 7-8 digit dates or 4-digit years
    if (/^\d{7}$/.test(tok)) continue;
    // Require either >=9 digits (Toyota/Hyundai 10-digit OEM like 5271142140) or mixed letters+digits >=7 chars
    const hasLetter = /[A-Z]/.test(tok);
    if ((hasLetter && tok.length >= 7) || (!hasLetter && tok.length >= 9)) {
      return tok;
    }
  }

  return '';
}

const BRAND_TOKEN_GROUPS = [
  ['toyota', 'lexus'],
  ['nissan', 'infiniti'],
  ['ford'],
  ['holden', 'hsv'],
  ['mazda'],
  ['mitsubishi'],
  ['hyundai'],
  ['kia'],
  ['volkswagen', 'vw'],
  ['bmw', 'mini'],
  ['mercedes', 'mercedesbenz', 'benz'],
  ['audi'],
  ['honda'],
  ['subaru'],
  ['suzuki'],
  ['isuzu'],
  ['tesla'],
  ['mg'],
  ['geely'],
  ['gwm', 'haval'],
  ['byd'],
  ['chery'],
  ['ldv'],
  ['jeep'],
  ['porsche'],
  ['volvo'],
  ['peugeot'],
  ['renault'],
  ['landrover', 'rangerover'],
];

function hasForeignMakeInTitle(title, targetMake) {
  if (!targetMake) return false;
  const normMake = String(targetMake || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!normMake) return false;
  const upTitle = String(title || '').toLowerCase();
  for (const grp of BRAND_TOKEN_GROUPS) {
    const isTargetGroup = grp.some((g) => normMake === g || normMake.includes(g) || g.includes(normMake));
    if (isTargetGroup) continue;
    for (const token of grp) {
      if (token.length <= 2) {
        const shortRe = new RegExp(`\\b${token}\\b`, 'i');
        if (shortRe.test(upTitle)) return true;
      } else {
        const re = new RegExp(`\\b${token.replace(/([a-z])([a-z]+)/, '$1$2')}\\b`, 'i');
        if (re.test(upTitle)) return true;
      }
    }
  }
  return false;
}

function scoreTitleYearMatch(title, targetYear) {
  const yr = Number.parseInt(String(targetYear || ''), 10);
  if (!Number.isFinite(yr) || yr < 1990 || yr > 2035) return { delta: 0, yearMismatch: false };
  const s = String(title || '');
  // Match ranges like 2012-2016, 06/2013 - 2020, 2015-onwards, 21-current, 2018 on
  const rangeRe = /\b(?:(?:0?\d|1[0-2])\/)?((?:19|20)\d{2})\s*(?:-|–|to)\s*(?:(?:0?\d|1[0-2])\/)?((?:19|20)\d{2}|onwards|current|on|present)\b/i;
  const m = s.match(rangeRe);
  if (m) {
    const startY = Number.parseInt(m[1], 10);
    const endRaw = m[2].toLowerCase();
    const endY = /^(onwards|current|on|present)$/.test(endRaw) ? 2028 : Number.parseInt(endRaw, 10);
    if (yr >= startY && yr <= endY) return { delta: 500, yearMismatch: false };
    const dist = yr < startY ? startY - yr : yr - endY;
    if (dist >= 3) return { delta: -1400, yearMismatch: true };
    return { delta: -500, yearMismatch: false };
  }
  const singleYearRe = /\b((?:19|20)\d{2})\b/g;
  const years = [...s.matchAll(singleYearRe)].map((x) => Number.parseInt(x[1], 10));
  if (years.length > 0) {
    if (years.includes(yr)) return { delta: 350, yearMismatch: false };
    const minDist = Math.min(...years.map((y) => Math.abs(y - yr)));
    if (minDist >= 4) return { delta: -1100, yearMismatch: true };
  }
  return { delta: 0, yearMismatch: false };
}

function makeMatches(rowMake, targetMake) {
  if (!targetMake) return true;
  const a = String(rowMake || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const b = String(targetMake || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/**
 * Matches each detected collision panel code to the best Australian part inside
 * `au_parts_master.sqlite`. Strictly locked to `make` (never substitutes a different brand!).
 */
export function matchDetectedPanelsToAuCatalog({
  make = '',
  model = '',
  year = '',
  panelCodes = [],
  partKeywords = {},
  ownerKey = '',
}) {
  const cleanMake = String(make || '').trim();
  const cleanModel = String(model || '').trim();
  const cleanYear = String(year || '').trim();
  const panelParts = {};
  const seenItemIds = new Set();

  for (const rawCode of panelCodes.slice(0, 12)) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) continue;
    const baseKw = String(partKeywords[code] || DEFAULT_PANEL_KEYWORDS[code] || '').trim();
    if (!baseKw) continue;

    const synonyms = KEYWORD_SYNONYMS[baseKw.toLowerCase()] || [baseKw];
    const rule = PANEL_MATCH_RULES[code];

    const scorePool = (rawItems) => {
      const uniq = [];
      const seenIds = new Set();
      for (const item of rawItems) {
        if (cleanMake && !makeMatches(item.make, cleanMake)) continue;
        if (!seenIds.has(item.itemId)) {
          seenIds.add(item.itemId);
          uniq.push(item);
        }
      }
      return uniq
        .filter((item) => {
          const desc = String(item.description || '');
          const partNoSpaced = String(item.partNo || '').replace(/[-_]+/g, ' ');
          const combinedForbid = `${desc} ${partNoSpaced}`;
          if (cleanMake && hasForeignMakeInTitle(desc, cleanMake)) return false;
          if (rule) {
            if (!rule.req.test(desc)) return false;
            if (rule.forbid.test(combinedForbid)) return false;
          }
          return true;
        })
        .map((item) => {
          const desc = String(item.description || '');
          const extractedOem = isSyntheticPartTag(item.partNo) ? extractRealOemFromTitle(desc) : item.partNo;
          const hasRealOem = Boolean(extractedOem && !isSyntheticPartTag(extractedOem));
          const isNoise = ACCESSORY_NOISE_RE.test(desc);
          const modelHit = cleanModel && String(item.model || '').toLowerCase().includes(cleanModel.toLowerCase());
          const yrEval = scoreTitleYearMatch(desc, cleanYear);
          const price = Number(item.priceAudExGst || 0);
          const meetsMinPrice = !rule || price >= rule.minPrice;

          let score = 0;
          if (item.isPrivateMemory) score += 2200;
          if (!isNoise) score += 1000;
          if (meetsMinPrice) score += 600;
          if (modelHit) score += 400;
          score += yrEval.delta;
          if (item.supplyType === 'OEM') score += 250;
          else if (item.supplyType === 'Aftermarket') score += 120;
          if (hasRealOem) score += 220;
          if (price >= 120 && price <= 3500) score += 80;
          score += Math.min(60, price / 50);

          return {
            item,
            resolvedPartNo: extractedOem || item.partNo,
            hasRealOem,
            meetsMinPrice,
            isNoise,
            yearMismatch: yrEval.yearMismatch,
            score,
          };
        })
        .filter((s) => !s.isNoise && s.meetsMinPrice && !s.yearMismatch);
    };

    let pool = [];
    if (ownerKey) {
      for (const kw of synonyms) {
        pool.push(...searchPrivateWorkshopParts(ownerKey, { q: kw, make: cleanMake, model: cleanModel, limit: 10 }));
      }
    }
    for (const kw of synonyms) {
      pool.push(...searchLocalCatalog({ q: kw, make: cleanMake, model: cleanModel, limit: 25 }));
    }
    let scored = scorePool(pool);
    let matchFlag = 'EXACT_MODEL';

    // Fallback to other models of the SAME make if exact model only had accessories/trim strips
    if (scored.length === 0 && cleanModel && cleanMake) {
      const makePool = [];
      for (const kw of synonyms) {
        makePool.push(...searchLocalCatalog({ q: kw, make: cleanMake, model: '', limit: 25 }));
      }
      scored = scorePool(makePool);
      if (scored.length > 0) {
        matchFlag = 'ESTIMATED_SIMILAR_MAKE_PART';
      }
    }

    if (scored.length === 0 && !cleanMake) {
      scored = scorePool(searchLocalCatalog({ q: baseKw, make: '', model: '', limit: 15 }));
      if (scored.length > 0) {
        matchFlag = 'ESTIMATED_SIMILAR_MAKE_PART';
      }
    }
    if (scored.length === 0) continue;

    scored.sort((a, b) => b.score - a.score);
    const pick = scored.find((s) => !seenItemIds.has(s.item.itemId)) || scored[0];
    if (pick) {
      seenItemIds.add(pick.item.itemId);
      const exactModelHit =
        cleanModel &&
        String(pick.item.model || '')
          .toLowerCase()
          .includes(cleanModel.toLowerCase());
      const effectiveFlag = exactModelHit || !cleanModel ? matchFlag : 'ESTIMATED_SIMILAR_MAKE_PART';
      panelParts[code] = {
        description: pick.item.description,
        partNo: pick.resolvedPartNo,
        isRealOemCode: pick.hasRealOem,
        matchFlag: effectiveFlag,
        isEstimatedSimilarMake: effectiveFlag === 'ESTIMATED_SIMILAR_MAKE_PART',
        make: pick.item.make,
        model: pick.item.model,
        supplyType: pick.item.supplyType || 'OEM',
        supplier: pick.item.supplier || 'AU Master DB',
        priceAudExGst: Number(pick.item.priceAudExGst || 0),
        itemWebUrl: pick.item.itemWebUrl || '',
      };
    }
  }

  return {
    panelParts,
    matchedCount: Object.keys(panelParts).length,
  };
}

/**
 * Optional VLM semantic boost if `GEMINI_API_KEY` is present in server runtime env.
 * Returns `null` cleanly when unconfigured so AutoQuote AU stays 100% sovereign offline.
 */
async function tryGeminiVisionBoost({ imageDataUrl, zone, make, model, year }) {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || !imageDataUrl || typeof imageDataUrl !== 'string') {
    return null;
  }

  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1];
  const base64Data = match[2];
  if (base64Data.length > 6_000_000) return null;

  const prompt = [
    'You are an Australian certified collision repair assessor (IAG / Suncorp / Allianz AU / MTAA MVIRI standards).',
    `Inspect this vehicle photo carefully (Zone hint: ${zone || 'Auto-Detect'}, Vehicle: ${year || ''} ${make || ''} ${model || ''}).`,
    'CRITICAL ACCURACY RULES:',
    '1. If the vehicle is INTACT with only sky/tree/wet reflections or normal shadows and NO real crash damage, return overallDamageBps: 0 and detectedPanels: [].',
    '2. Look closely for REAL metallic deformation even on dark/wet/glossy paint (crumpled bonnets, buckled creases, torn/crushed front & rear side doors, rocker sills, cracked bumpers, broken lamps).',
    '3. ONLY list panels that show CLEAR visible impact damage (or directly adjacent crushed structural/lamp compromise). NEVER pad light 1-panel hits with untouched bumpers/grilles/radiator supports.',
    '4. For side-door impacts, distinguish SD-FDOOR-REP (front door), SD-RDOOR-REP (rear door), SD-SILL (rocker sill), FR-GUARD (front fender), and RR-QTR-REP (rear quarter).',
    '5. Valid panel codes ONLY: FR-BUMP, FR-BONNET, FR-GUARD, FR-HEADL, FR-GRILLE, FR-RADSUP, RR-BUMP, RR-TAILGATE, RR-QTR-REP, RR-TAILLAMP, SD-FDOOR-REP, SD-RDOOR-REP, SD-MIRROR, SD-SILL, GL-WIND.',
    '6. Return strict JSON with keys:',
    '- overallDamageBps (integer 0..10000; <1500 if intact)',
    '- vehicleClassGuess ("sedan" | "suv" | "ute" | "prestige")',
    '- inferredZone ("Front" | "Rear" | "LH Side" | "RH Side")',
    '- summary (short 1-sentence assessor summary)',
    '- detectedPanels (array of { code, name, confidencePct (0..99), damageType, action ("Replace + Paint" | "Replace (No Paint)" | "Replace & Calibrate ADAS" | "Panel Repair + Paint" | "Minor Repair / Blend"), notes })',
  ].join('\n');

  const modelId = process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const reqBody = JSON.stringify({
    contents: [
      {
        role: 'user',
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: base64Data } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
    },
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 16_000);
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: reqBody,
      });

      if ((resp.status === 429 || resp.status >= 500) && attempt === 0) {
        clearTimeout(timeout);
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      if (!resp.ok) return null;
      const json = await resp.json();
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) return null;
      const cleanedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(cleanedJson);

      const panels = Array.isArray(parsed.detectedPanels)
        ? parsed.detectedPanels
            .filter((p) => p && VALID_PANEL_CODES.has(String(p.code || '').toUpperCase()))
            .map((p) => ({
              code: String(p.code).toUpperCase(),
              name: String(p.name || p.code),
              confidencePct: Math.min(99, Math.max(10, Math.round(Number(p.confidencePct || 70)))),
              damageType: String(p.damageType || 'Panel Dent'),
              action: String(p.action || 'Panel Repair + Paint'),
              notes: String(p.notes || ''),
            }))
        : [];

      const validClass = ['sedan', 'suv', 'ute', 'prestige'].includes(parsed.vehicleClassGuess)
        ? parsed.vehicleClassGuess
        : undefined;
      const validZone = ['Front', 'Rear', 'LH Side', 'RH Side'].includes(parsed.inferredZone)
        ? parsed.inferredZone
        : undefined;

      return {
        engine: `gemini-vlm:${modelId}`,
        vlmSummary: String(parsed.summary || ''),
        vlmOverallDamageBps: Math.min(10000, Math.max(0, Math.round(Number(parsed.overallDamageBps || 0)))),
        vlmVehicleClassGuess: validClass,
        vlmInferredZone: validZone,
        vlmDetectedPanels: panels,
      };
    } catch {
      if (attempt === 0) {
        clearTimeout(timeout);
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

export async function analyzeNeuralVisionOnServer(body = {}) {
  const imageDataUrl = String(body.imageDataUrl || '');
  const zone = String(body.zone || '');
  if (!imageDataUrl) {
    return { ok: false, error: 'Missing imageDataUrl' };
  }
  const res = await analyzeImageOnServerNeural(imageDataUrl, zone);
  if (!res) {
    return {
      ok: false,
      engine: 'unavailable',
      detectedPanels: [],
      error: 'Trained ONNX models not installed on server.',
    };
  }
  return res;
}

export async function analyzeDamagePayloadOnServer(body = {}, options = {}) {
  const make = String(body.make || '').trim();
  const model = String(body.model || '').trim();
  const year = String(body.year || '').trim();
  const zone = String(body.zone || '').trim();
  const partKeywords =
    body.partKeywords && typeof body.partKeywords === 'object' ? body.partKeywords : {};
  const panelCodes = Array.isArray(body.panelCodes)
    ? body.panelCodes.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)
    : [];

  const [vlm, symmetry] = await Promise.all([
    tryGeminiVisionBoost({
      imageDataUrl: body.imageDataUrl,
      zone,
      make,
      model,
      year,
    }),
    body.imageDataUrl
      ? computeSymmetrySsim(body.imageDataUrl, body.vehicleBbox || null, zone).catch(() => null)
      : Promise.resolve(null),
  ]);

  // Millennium M78 + M73 Beta->Theta Byzantine Firewall + M36 S-Matrix + Thom Cusp Arbitration (4-Voter v6.0)
  const clientPanels = Array.isArray(body.clientPanels)
    ? body.clientPanels
    : panelCodes.map((code) => ({
        code,
        confidencePct: 70,
        hasOnnx: true,
        onnxPct: 70,
        hasBayes: false,
        bayesPct: 0,
      }));

  const rawSurf = body.surfaceMetrics && typeof body.surfaceMetrics === 'object' ? body.surfaceMetrics : {};
  const surfaceIntegrity = {
    surfaceScoreBps: Number(rawSurf.surfaceScoreBps || 0),
    gaussianDentBps: Number(rawSurf.gaussianDentBps || 0),
    frangiScratchBps: Number(rawSurf.frangiScratchBps || 0),
    isophoteBendBps: Number(rawSurf.isophoteBendBps || 0),
    hotspotBox1000: Array.isArray(rawSurf.hotspotBox1000) ? rawSurf.hotspotBox1000 : null,
    symmetryApplicable: Boolean(symmetry?.applicable),
    symmetrySsim: symmetry?.symmetrySsim ?? null,
    symmetryAsymmetryBps: Number(symmetry?.asymmetryBps || 0),
    symmetryBox1000: symmetry?.anomalyBox1000 || null,
    cropZoomVlm: null,
  };

  // Targeted 2x Crop-Zoom VLM verification ONLY when Surface Integrity / Symmetry spots an anomaly missed by YOLOv8
  const onnxMissed = clientPanels.filter((p) => p && p.hasOnnx).length === 0;
  const vlmMissed = !vlm || !Array.isArray(vlm.vlmDetectedPanels) || vlm.vlmDetectedPanels.length === 0;
  const anomalyBox =
    surfaceIntegrity.surfaceScoreBps >= 3600 && surfaceIntegrity.hotspotBox1000
      ? surfaceIntegrity.hotspotBox1000
      : surfaceIntegrity.symmetryAsymmetryBps >= 4500 && surfaceIntegrity.symmetryBox1000
        ? surfaceIntegrity.symmetryBox1000
        : null;
  if (body.imageDataUrl && onnxMissed && vlmMissed && anomalyBox) {
    surfaceIntegrity.cropZoomVlm = await verifyAnomalyCropWithVlm({
      imageInput: body.imageDataUrl,
      anomalyBox1000: anomalyBox,
      surfaceMetrics: surfaceIntegrity,
      zone,
      make,
      model,
      year,
    }).catch(() => null);
  }

  const millenniumVerdict =
    vlm || Array.isArray(body.clientPanels) || surfaceIntegrity.cropZoomVlm
      ? adjudicateVisionConsensusM78({ clientPanels, vlm, zone, surfaceIntegrity })
      : null;

  const mergedCodes = millenniumVerdict
    ? millenniumVerdict.admittedPanels.map((p) => p.code)
    : Array.from(
        new Set([
          ...panelCodes,
          ...(vlm?.vlmDetectedPanels?.map((p) => p.code) || []),
        ])
      );

  const ownerKey = String(options.ownerKey || '').trim();
  let catalogResult = matchDetectedPanelsToAuCatalog({
    make,
    model,
    year,
    panelCodes: mergedCodes,
    partKeywords,
    ownerKey,
  });

  // Self-healing Live eBay AU Fallback: when local SQLite has 0 verified hits for a detected panel
  // (e.g. BYD, GWM/Haval, LDV, Audi, Lexus, Jeep, Volvo, Land Rover, or newer model years),
  // query live EBAY_AU in parallel (which auto-ingests into SQLite) and re-score with strict rules.
  const livePartsSearcher = typeof options.livePartsSearcher === 'function' ? options.livePartsSearcher : null;
  let liveEbayFallbackHits = 0;
  if (livePartsSearcher && make && mergedCodes.length > 0) {
    const missingCodes = mergedCodes.filter((code) => !catalogResult.panelParts[code]).slice(0, 6);
    if (missingCodes.length > 0) {
      await Promise.allSettled(
        missingCodes.map(async (code) => {
          const kw = String(partKeywords[code] || DEFAULT_PANEL_KEYWORDS[code] || '').trim();
          if (!kw) return;
          try {
            const first = await livePartsSearcher({ q: kw, make, model, limit: 12 });
            if ((!first?.items || first.items.length === 0) && model) {
              await livePartsSearcher({ q: kw, make, model: '', limit: 12 });
            }
          } catch {
            // Non-fatal: keep local catalog results cleanly
          }
        })
      );
      const retried = matchDetectedPanelsToAuCatalog({
        make,
        model,
        year,
        panelCodes: missingCodes,
        partKeywords,
        ownerKey,
      });
      for (const [code, hit] of Object.entries(retried.panelParts)) {
        if (!catalogResult.panelParts[code]) {
          catalogResult.panelParts[code] = hit;
          liveEbayFallbackHits++;
        }
      }
      catalogResult = {
        panelParts: catalogResult.panelParts,
        matchedCount: Object.keys(catalogResult.panelParts).length,
      };
    }
  }

  const learningProfile = ownerKey ? getAssessorLearningProfile(ownerKey) : null;

  return {
    ok: true,
    engine: millenniumVerdict
      ? `${vlm ? vlm.engine : 'aeterna-onnx'} + ${millenniumVerdict.engine}`
      : vlm
        ? vlm.engine
        : 'aeterna-sovereign-sqlite-oem-matcher',
    vlmUsed: Boolean(vlm),
    liveEbayFallbackHits,
    assessorPriors: learningProfile?.panelPriors || {},
    privatePartsCount: learningProfile?.privatePartsCount || 0,
    surfaceOracle: surfaceIntegrity,
    millenniumVerdict,
    vlmSummary: vlm?.vlmSummary,
    vlmDetectedPanels: vlm?.vlmDetectedPanels,
    vlmOverallDamageBps: vlm?.vlmOverallDamageBps,
    vlmVehicleClassGuess: vlm?.vlmVehicleClassGuess,
    vlmInferredZone: vlm?.vlmInferredZone,
    panelParts: catalogResult.panelParts,
    matchedCount: catalogResult.matchedCount,
  };
}
