/**
 * Australian State Rego Portal Helpers, PPSR Written-Off Check,
 * and ISO-3779 VIN WMI + Model Year (10th char) Auto-Decoder.
 */

export type AuStateCode = 'VIC' | 'NSW' | 'QLD' | 'WA' | 'SA' | 'TAS' | 'ACT' | 'NT';

export interface AuStateRegoPortal {
  state: AuStateCode;
  name: string;
  agency: string;
  checkUrl: string;
}

export const AU_STATE_REGO_PORTALS: AuStateRegoPortal[] = [
  {
    state: 'VIC',
    name: 'Victoria',
    agency: 'VicRoads Free Rego Check',
    checkUrl: 'https://www.vicroads.vic.gov.au/registration/buy-sell-or-transfer-a-vehicle/check-vehicle-registration/vehicle-registration-enquiry',
  },
  {
    state: 'NSW',
    name: 'New South Wales',
    agency: 'Service NSW Free Rego Check',
    checkUrl: 'https://check-registration.service.nsw.gov.au/frc',
  },
  {
    state: 'QLD',
    name: 'Queensland',
    agency: 'TMR QLD Rego Check',
    checkUrl: 'https://www.service.transport.qld.gov.au/checkrego/public/Welcome.xhtml',
  },
  {
    state: 'WA',
    name: 'Western Australia',
    agency: 'WA DoT Rego Check',
    checkUrl: 'https://online.transport.wa.gov.au/webExternal/registration/',
  },
  {
    state: 'SA',
    name: 'South Australia',
    agency: 'SA EzyReg Check',
    checkUrl: 'https://account.ezyreg.sa.gov.au/account/check-registration.htm',
  },
  {
    state: 'TAS',
    name: 'Tasmania',
    agency: 'Transport Tasmania Check',
    checkUrl: 'https://www.transport.tas.gov.au/MRSWebInterface/public/regoLookup/registrationLookup.jsf',
  },
  {
    state: 'ACT',
    name: 'Australian Capital Territory',
    agency: 'Access Canberra Rego Check',
    checkUrl: 'https://rego.act.gov.au/regosoawicket/public/reg/FindRegistrationPage',
  },
  {
    state: 'NT',
    name: 'Northern Territory',
    agency: 'MVR NT Rego Check',
    checkUrl: 'https://nt.gov.au/driving/rego/rego-check',
  },
];

export const AU_PPSR_URL = 'https://www.ppsr.gov.au/searching/do-used-car-or-vehicle-search';

const WMI_PREFIX_MAP: Array<[string, string, string]> = [
  ['JMF', 'Mitsubishi', 'Japan'],
  ['JMB', 'Mitsubishi', 'Japan'],
  ['MMB', 'Mitsubishi', 'Thailand'],
  ['MMA', 'Mitsubishi', 'Thailand'],
  ['JTD', 'Toyota', 'Japan'],
  ['JTE', 'Toyota', 'Japan'],
  ['JTM', 'Toyota', 'Japan'],
  ['MR0', 'Toyota', 'Thailand'],
  ['6T1', 'Toyota', 'Australia'],
  ['JM0', 'Mazda', 'Japan'],
  ['MM0', 'Mazda', 'Thailand'],
  ['MPB', 'Ford', 'Thailand'],
  ['MNA', 'Ford', 'Thailand'],
  ['6FP', 'Ford', 'Australia'],
  ['KMH', 'Hyundai', 'South Korea'],
  ['KMF', 'Hyundai', 'South Korea'],
  ['TMA', 'Hyundai', 'Czech Republic'],
  ['KNA', 'Kia', 'South Korea'],
  ['KNM', 'Kia', 'South Korea'],
  ['JF1', 'Subaru', 'Japan'],
  ['JF2', 'Subaru', 'Japan'],
  ['JN1', 'Nissan', 'Japan'],
  ['MNT', 'Nissan', 'Thailand'],
  ['JHM', 'Honda', 'Japan'],
  ['MRH', 'Honda', 'Thailand'],
  ['JS2', 'Suzuki', 'Japan'],
  ['MP1', 'Isuzu', 'Thailand'],
  ['6G1', 'Holden', 'Australia'],
  ['KL1', 'Holden / Daewoo', 'South Korea'],
  ['WVW', 'Volkswagen', 'Germany'],
  ['WV1', 'Volkswagen Commercial', 'Germany'],
  ['WBA', 'BMW', 'Germany'],
  ['WBS', 'BMW M', 'Germany'],
  ['WDB', 'Mercedes-Benz', 'Germany'],
  ['WDD', 'Mercedes-Benz', 'Germany'],
  ['W1K', 'Mercedes-Benz', 'Germany'],
  ['WAU', 'Audi', 'Germany'],
  ['LSJ', 'MG Motor', 'China'],
  ['LGW', 'GWM / Haval', 'China'],
  ['LGX', 'BYD', 'China'],
  ['L6T', 'Geely', 'China'],
  ['LVV', 'Chery', 'China'],
  ['LRW', 'Tesla', 'China'],
  ['5YJ', 'Tesla', 'USA'],
  ['LSF', 'LDV', 'China'],
];

// Standard ISO-3779 10th-character Model Year map (2010–2030 cycle)
const VIN_YEAR_MAP: Record<string, number> = {
  A: 2010, B: 2011, C: 2012, D: 2013, E: 2014,
  F: 2015, G: 2016, H: 2017, J: 2018, K: 2019,
  L: 2020, M: 2021, N: 2022, P: 2023, R: 2024,
  S: 2025, T: 2026, V: 2027, W: 2028, X: 2029,
  Y: 2030,
  '1': 2001, '2': 2002, '3': 2003, '4': 2004, '5': 2005,
  '6': 2006, '7': 2007, '8': 2008, '9': 2009,
};

const AU_VDS_MODEL_MAP: Array<[string, string]> = [
  ['LVVDB21B', 'Tiggo 4 Pro'],
  ['LVVDB11B', 'Tiggo 7 Pro'],
  ['LVVDA21B', 'Omoda 5'],
  ['MPBUMFF', 'Ranger'],
  ['MNAUMFF', 'Ranger'],
  ['MR0KA3', 'Hilux'],
  ['JMFXTGF', 'Outlander'],
  ['MMBJLKL', 'Triton'],
  ['JM0KF', 'CX-5'],
  ['MPATFS', 'D-Max'],
];

export interface DecodedVinDetails {
  cleanVin: string;
  validLength: boolean;
  make: string;
  model: string;
  country: string;
  modelYear: number | null;
  summary: string;
}

export function decodeVinDetails(rawVin: string): DecodedVinDetails {
  const cleanVin = String(rawVin || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const validLength = cleanVin.length === 17 && !/[IOQ]/.test(cleanVin);
  if (cleanVin.length < 3) {
    return { cleanVin, validLength: false, make: '', model: '', country: '', modelYear: null, summary: '' };
  }

  const wmi = cleanVin.slice(0, 3);
  const found = WMI_PREFIX_MAP.find(([prefix]) => prefix === wmi);
  const vdsMatch = AU_VDS_MODEL_MAP.find(([prefix]) => cleanVin.startsWith(prefix));
  const make = found ? found[1] : '';
  const model = vdsMatch ? vdsMatch[1] : '';
  const country = found ? found[2] : '';
  const modelYear = cleanVin.length >= 10 ? (VIN_YEAR_MAP[cleanVin[9]] ?? null) : null;

  const bits = [modelYear ? `MY${String(modelYear).slice(-2)} (${modelYear})` : '', make, model, country]
    .filter(Boolean);

  return {
    cleanVin,
    validLength,
    make,
    model,
    country,
    modelYear,
    summary: bits.join(' · '),
  };
}

export function getStatePortal(state: AuStateCode): AuStateRegoPortal {
  return AU_STATE_REGO_PORTALS.find((p) => p.state === state) || AU_STATE_REGO_PORTALS[0];
}
