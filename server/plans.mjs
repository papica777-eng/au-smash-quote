/**
 * Canonical AutoQuote AU SaaS Plan & Feature Entitlement Matrix (AUD)
 *
 * Entitlement values:
 *   -1 = Unlimited
 *    0 = Locked on this tier (Upgrade required)
 *    1 = 1 Free Preview Taste (to demonstrate ROI and convert to PRO/TEAM)
 */

export const SAAS_PLANS = {
  TRIAL: {
    tier: 'TRIAL',
    label: '14-Day Free Trial',
    priceAudCents: 0,
    durationHours: 336,
    weeklyLimit: 25,
    maxResultsPerQuery: 12,
    burstPerMinute: 10,
    maxSeats: 1,
    entitlements: {
      pdfAuditor: 1,
      bulkAudit: 1,
      insurerRules: 1,
      xeroTaxInvoice: 1,
      restApiConnectors: 0,
    },
    features: [
      '14-day free preview from first login (no credit card required)',
      '25 part lookups (7-day rolling cap · max 12 results/query)',
      '1 FREE taste of Capricorn PDF Auditor & 6-Insurer Write-Off Pre-Audit',
      '1 FREE taste of Bulk eBay AU Audit & ATO / Xero & MYOB AU CSV',
      'Full Not-At-Fault Granular Quote Builder, QR Yard Capture & Cloud Sync',
    ],
  },
  PARTNER_7D: {
    tier: 'PARTNER_7D',
    label: 'Free 7-Day Partner Pilot',
    priceAudCents: 0,
    durationHours: 168,
    weeklyLimit: 400,
    maxResultsPerQuery: 40,
    burstPerMinute: 35,
    maxSeats: 2,
    entitlements: {
      pdfAuditor: -1,
      bulkAudit: -1,
      insurerRules: -1,
      xeroTaxInvoice: -1,
      restApiConnectors: 1,
    },
    features: [
      '7-day FREE Partner Pilot (168h from first login · no credit card · 2 PCs)',
      'Full PRO access: 400 lookups/week · max 40 results/query',
      'UNLIMITED Capricorn & Pentana PDF Auditor + Live OEM/MPN Extractor',
      'UNLIMITED Not-At-Fault Granular R&R, 6-Insurer WOVR & AFCA Court Pack',
      'Built-in Partner Feedback form to report missing features & live results',
    ],
  },
  STARTER: {
    tier: 'STARTER',
    label: 'Solo Assessor (Starter)',
    priceAudCents: 29900, // A$299.00 / 30 days
    durationHours: 720,
    weeklyLimit: 150,
    maxResultsPerQuery: 25,
    burstPerMinute: 20,
    maxSeats: 1,
    entitlements: {
      pdfAuditor: 1,        // 1 free taste -> converts to PRO
      bulkAudit: 1,         // 1 free taste -> converts to PRO
      insurerRules: 1,      // 1 free taste -> converts to PRO
      xeroTaxInvoice: -1,   // Unlimited
      restApiConnectors: 0, // Locked -> PRO / TEAM
    },
    features: [
      '150 part lookups per week (rolling 7 days · 1 bound PC)',
      'Full 163 AU makes · 2,047 models · 7,348+ crash parts',
      'Live eBay Australia API + Market Benchmarks + 50 NTAR/LTAR & EV Labour Times',
      'Unlimited White-Label A4 Estimate, ATO Tax Invoice, Xero AU & MYOB AU CSV',
      'Dealer / PartsCheck CSV Importer + 1 FREE Capricorn PDF Auditor taste',
    ],
  },
  PRO: {
    tier: 'PRO',
    label: 'High-Volume Assessor (Pro)',
    priceAudCents: 44900, // A$449.00 / 30 days
    durationHours: 720,
    weeklyLimit: 400,
    maxResultsPerQuery: 40,
    burstPerMinute: 35,
    maxSeats: 2,
    entitlements: {
      pdfAuditor: -1,
      bulkAudit: -1,
      insurerRules: -1,
      xeroTaxInvoice: -1,
      restApiConnectors: 1,
    },
    features: [
      '400 part lookups per week (rolling 7 days · 2 bound PCs)',
      'UNLIMITED 1-Click Capricorn & Pentana PDF Auditor (List-vs-Net + NO ETA flags)',
      'UNLIMITED 6-Insurer Write-Off, Salvage Break-Even & Austroads WOVR Engine',
      'UNLIMITED 1-Click Bulk eBay AU Audit + Xero AU, MYOB AU & DMS CSV',
      'Custom B2B Supplier REST API & Dealer CSV Pricebook Connectors',
    ],
  },
  TEAM: {
    tier: 'TEAM',
    label: 'Workshop & Assessing Team',
    priceAudCents: 79900, // A$799.00 / 30 days
    durationHours: 720,
    weeklyLimit: 1000,
    maxResultsPerQuery: 50,
    burstPerMinute: 50,
    maxSeats: 5,
    entitlements: {
      pdfAuditor: -1,
      bulkAudit: -1,
      insurerRules: -1,
      xeroTaxInvoice: -1,
      restApiConnectors: -1,
    },
    features: [
      '1,000 part lookups per week (rolling 7 days · up to 5 bound PCs)',
      'UNLIMITED Capricorn PDF Auditor, 6-Insurer WOVR Engine & Bulk AU Audit',
      'UNLIMITED White-Label ATO Tax Invoices + Xero AU, MYOB AU & DMS CSV',
      'UNLIMITED Custom B2B Supplier REST API & CSV Slots',
      'Priority Melbourne Support & Partner Onboarding',
    ],
  },
  ADMIN: {
    tier: 'ADMIN',
    label: 'Superadmin / Platform Owner',
    priceAudCents: 0,
    durationHours: 8760,
    weeklyLimit: 0,
    maxResultsPerQuery: 60,
    burstPerMinute: 9999,
    maxSeats: 999,
    entitlements: {
      pdfAuditor: -1,
      bulkAudit: -1,
      insurerRules: -1,
      xeroTaxInvoice: -1,
      restApiConnectors: -1,
    },
    features: [
      'Unlimited Australian Master DB & Live eBay AU Lookups',
      'Full Manager Console (Users, Keys, Plans, HWID Reset, Revoke)',
      'Reseller / Distributor 25% Commission Tracking',
    ],
  },
};

export const RESELLER_COMMISSION_RATE = 0.25;

export const PUBLIC_DEMO_PARTNER_CODES = new Set([
  'MELBOURNE',
  'YOURCODE',
  'EXAMPLE',
  'DEMO',
  'SAMPLE',
  'PARTNER',
  'DIRECT',
]);

export function normalizePartnerAttributionCode(rawCode, db = null) {
  const clean = String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!clean) return '';
  if (PUBLIC_DEMO_PARTNER_CODES.has(clean)) {
    if (db) {
      try {
        const row = db
          .prepare(
            `SELECT id FROM users WHERE status = 'active' AND role IN ('RESELLER', 'SUPERADMIN') AND upper(own_reseller_code) = ?`
          )
          .get(clean);
        if (row) return clean;
      } catch {
        // ignore schema bootstrap race
      }
    }
    return '';
  }
  return clean;
}

export function getPlanSpec(tier) {
  const up = String(tier || 'TRIAL').toUpperCase();
  return SAAS_PLANS[up] || SAAS_PLANS.TRIAL;
}

export function listPublicPaidPlans() {
  return [SAAS_PLANS.STARTER, SAAS_PLANS.PRO, SAAS_PLANS.TEAM];
}
