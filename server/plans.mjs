/**
 * Canonical AutoQuote AU SaaS Plan & Permission Matrix (AUD)
 */

export const SAAS_PLANS = {
  TRIAL: {
    tier: 'TRIAL',
    label: '2-Hour Preview Trial',
    priceAudCents: 0,
    durationHours: 2,
    weeklyLimit: 25,
    maxResultsPerQuery: 12,
    burstPerMinute: 10,
    maxSeats: 1,
    features: [
      '2-hour active preview from first login',
      '25 part lookups (7-day rolling cap)',
      'Max 12 results per lookup',
      'Full Quote Builder + 1:1 A4 PDF Export',
      'Live eBay Australia Pricing & VIN Validator',
    ],
  },
  STARTER: {
    tier: 'STARTER',
    label: 'Solo Assessor (Starter)',
    priceAudCents: 14900, // A$149.00 / month
    durationHours: 720, // 30 days
    weeklyLimit: 150,
    maxResultsPerQuery: 25,
    burstPerMinute: 20,
    maxSeats: 1,
    features: [
      '150 part lookups per week (rolling 7 days)',
      'Full 163 AU makes · 2,047 models · 7,348+ crash parts',
      'Live eBay Australia API + Market Benchmarks',
      'White-Label A4 PDF Export with your ABN & Branding',
      'Dealer CSV / JSON Pricebook Importer',
    ],
  },
  PRO: {
    tier: 'PRO',
    label: 'High-Volume Assessor (Pro)',
    priceAudCents: 24900, // A$249.00 / month
    durationHours: 720,
    weeklyLimit: 400,
    maxResultsPerQuery: 40,
    burstPerMinute: 35,
    maxSeats: 2,
    features: [
      '400 part lookups per week (rolling 7 days)',
      '1-Click Bulk Quote Parts Audit (Verify Parts on eBay AU)',
      'Custom B2B REST API Supplier Connectors',
      'Priority Live Australian OEM Pricing',
      'Up to 2 Assessor Devices',
    ],
  },
  TEAM: {
    tier: 'TEAM',
    label: 'Workshop & Assessing Team',
    priceAudCents: 44900, // A$449.00 / month
    durationHours: 720,
    weeklyLimit: 1000,
    maxResultsPerQuery: 50,
    burstPerMinute: 50,
    maxSeats: 5,
    features: [
      '1,000 part lookups per week (rolling 7 days)',
      'Up to 5 Team Assessors / Estimators',
      'White-Label Workshop Portal + Priority Support',
      'All B2B Supplier API & CSV Slots Unlocked',
      'Partner / Reseller Onboarding Support',
    ],
  },
  ADMIN: {
    tier: 'ADMIN',
    label: 'Superadmin / Platform Owner',
    priceAudCents: 0,
    durationHours: 8760,
    weeklyLimit: 0, // Unlimited
    maxResultsPerQuery: 60,
    burstPerMinute: 9999,
    maxSeats: 999,
    features: [
      'Unlimited Australian Master DB & Live eBay AU Lookups',
      'Full Manager / Admin Console (Users, Keys, Plans, Revoke)',
      'Reseller / Distributor Commission Tracking',
    ],
  },
};

export const RESELLER_COMMISSION_RATE = 0.25; // 25% recurring commission for authorised AU partners

export function getPlanSpec(tier) {
  const up = String(tier || 'TRIAL').toUpperCase();
  return SAAS_PLANS[up] || SAAS_PLANS.TRIAL;
}

export function listPublicPaidPlans() {
  return [SAAS_PLANS.STARTER, SAAS_PLANS.PRO, SAAS_PLANS.TEAM];
}
