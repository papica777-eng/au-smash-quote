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
    priceAudCents: 29900, // A$299.00 / month
    durationHours: 720, // 30 days
    weeklyLimit: 150,
    maxResultsPerQuery: 25,
    burstPerMinute: 20,
    maxSeats: 1,
    features: [
      '150 part lookups per week (rolling 7 days)',
      '1 Hardware-Bound Windows Desktop App / Browser Seat',
      'Full 163 AU makes · 2,047 models · 7,348+ crash parts',
      'Live eBay Australia API + Market Benchmarks + AU Labour Matrix',
      'White-Label A4 Estimate / ATO Tax Invoice PDF + Xero CSV',
    ],
  },
  PRO: {
    tier: 'PRO',
    label: 'High-Volume Assessor (Pro)',
    priceAudCents: 44900, // A$449.00 / month
    durationHours: 720,
    weeklyLimit: 400,
    maxResultsPerQuery: 40,
    burstPerMinute: 35,
    maxSeats: 2,
    features: [
      '400 part lookups per week (rolling 7 days)',
      '1-Click PDF Quote Auditor (flags overquoted parts + exact AUD savings)',
      '.soul Insurer Write-Off & Compliance Engine (IAG/NRMA, Suncorp, Allianz)',
      'Custom B2B REST API & Dealer CSV Pricebook Connectors',
      'Up to 2 Hardware-Bound Assessor Computers',
    ],
  },
  TEAM: {
    tier: 'TEAM',
    label: 'Workshop & Assessing Team',
    priceAudCents: 79900, // A$799.00 / month
    durationHours: 720,
    weeklyLimit: 1000,
    maxResultsPerQuery: 50,
    burstPerMinute: 50,
    maxSeats: 5,
    features: [
      '1,000 part lookups per week (rolling 7 days)',
      'Up to 5 Hardware-Bound Team Assessors / Estimators',
      'Full PDF Quote Auditor + White-Label ATO Tax Invoice & Xero CSV',
      'All B2B Supplier API & Dealer CSV Slots Unlocked',
      'Priority Melbourne Support & Partner Onboarding',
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
