export interface SeoFaqItem {
  q: string;
  a: string;
}

export interface SeoHighlight {
  kicker: string;
  title: string;
  body: string;
}

export interface SeoComparisonRow {
  feature: string;
  legacy: string;
  autoquote: string;
}

export interface AuSeoPageSpec {
  slug: string;
  shortLabel: string;
  title: string;
  description: string;
  keywords: string;
  eyebrow: string;
  h1: string;
  lead: string;
  stats: Array<{ value: string; label: string }>;
  highlights: SeoHighlight[];
  comparisonHeading: string;
  comparisonRows: SeoComparisonRow[];
  suburbsOrCoverageHeading: string;
  suburbsOrCoverageBody: string;
  tags: string[];
  faqs: SeoFaqItem[];
}

export const AU_SEO_PAGES: AuSeoPageSpec[] = [
  {
    slug: 'smash-repair-quoting-software-australia',
    shortLabel: 'Smash Repair Quoting AU',
    title: 'Smash Repair Quoting Software Australia | 88-Sec Drafts & 10% GST | AutoQuote AU',
    description:
      'Built for Australian panel beaters and smash repair workshops: snap 1 yard photo for an 88-second NTAR/LTAR first draft across 163 AU makes, audit Capricorn/Pentana PDFs in 1.4s, and export to ATO Tax Invoice, Xero AU, MYOB AU & DMS CSV.',
    keywords:
      'smash repair quoting software Australia, panel beater quoting software, collision estimating software Australia, bodyshop quoting software AUD, NTAR LTAR labour times Australia, Xero MYOB smash repair CSV',
    eyebrow: 'Australian Smash Repair Estimating Software · Web + Windows Desktop',
    h1: 'Smash Repair Quoting Software Built for Australian Panel Shops — Stop Quoting at 9 PM.',
    lead: 'AutoQuote AU (Auto Quote Service) clears the repetitive 80% of private, fleet, and insurance-aligned estimating across Australia. Snap one yard photo for an 88-second NTAR/LTAR-aligned first draft, pull live AU wrecker & eBay AU prices across 163 makes, and export directly to ATO Tax Invoice (10% GST), Xero Australia, MYOB Australia, or DMS CSV.',
    stats: [
      { value: '88 sec', label: 'Photo-to-First-Draft Estimate' },
      { value: '163 Makes', label: '2,047 AU Models & Live Wrecker Feed' },
      { value: '50 AU Ops', label: 'NTAR/LTAR & AS 5732:2022 EV Times' },
      { value: 'A$0 Trial', label: 'Free 2-Hour Trial (No Credit Card)' },
    ],
    highlights: [
      {
        kicker: '01 · 3-Zone Yard Photo Triage',
        title: '91.7% Blind Crash Recall & 0.0% Glare False Positives',
        body: 'Isolates the damaged primary vehicle from parked workshop cars and wet clearcoat reflections, drafts outer panels in Green/Yellow/Red confidence zones, and adds behind-the-bumper strip-down checklists while your estimator retains 100% sign-off control.',
      },
      {
        kicker: '02 · 50 AU Labour Ops + 1-Click 2K Paint',
        title: 'NTAR/LTAR Panel, Paint, ADAS & AS 5732:2022 EV Matrix',
        body: 'Includes standard Australian R&R, structural repair, 2K refinish (with 1-click A$52/paint-hr materials calculation), BSM radar & 360° camera calibrations, and mandatory AS 5732:2022 EV High-Voltage Battery De-Power / LOTO and <60°C booth monitoring.',
      },
      {
        kicker: '03 · Zero Re-Keying Accounting & MVIRI PDFs',
        title: 'ATO Tax Invoice (10% GST), Xero AU, MYOB AU & DMS CSV',
        body: 'Exact integer-cent AUD arithmetic powered by a Rust/WebAssembly kernel eliminates rounding errors. Print white-label A4 estimates and ATO Tax Invoices with an MTAA MVIRI Code of Conduct sign-off block and SHA-256 tamper-proof audit stamp.',
      },
    ],
    comparisonHeading: 'Why Australian Panel Shops Add AutoQuote AU Alongside Legacy Systems',
    comparisonRows: [
      {
        feature: 'First-Draft Speed',
        legacy: '45–90 minutes of manual panel entry & phone calls after hours',
        autoquote: '88-second first draft from a yard photo + behind-the-bumper strip-down prompts',
      },
      {
        feature: 'Dealer PDF Auditing',
        legacy: 'Manual Excel checking; misses overseas NO-ETA backorders',
        autoquote: '1.4-sec Capricorn/Pentana PDF parser splits List RRP vs Trade Net & flags EX CHINA NO ETA',
      },
      {
        feature: 'EV & Chinese Brands (BYD, Geely, MG, Chery)',
        legacy: 'Outdated OEM lists; easy to omit AS 5732 HV battery isolation',
        autoquote: 'ISO-3779 VIN decoder flags EVs automatically and adds AS 5732:2022 safety lines in 1 click',
      },
      {
        feature: 'Accounting & Contracts',
        legacy: 'Manual re-keying into Xero/MYOB; 12–24 month lock-in contracts',
        autoquote: '1-click Xero AU, MYOB AU & DMS CSV · transparent 30-day AUD plans from A$299',
      },
    ],
    suburbsOrCoverageHeading: 'Built for Workshops Across Every Australian State & Territory',
    suburbsOrCoverageBody:
      'AutoQuote AU supports Victorian (VIC), New South Wales (NSW), Queensland (QLD), Western Australian (WA), South Australian (SA), Tasmanian (TAS), ACT, and NT registration formats, PPSR links, state motoring club write-off rules (RACV, NRMA, RACQ, RAA, RACWA), and 10% Australian GST out of the box.',
    tags: [
      'Melbourne VIC',
      'Sydney NSW',
      'Brisbane QLD',
      'Perth WA',
      'Adelaide SA',
      '10% GST ATO Tax Invoice',
      'Xero AU CSV',
      'MYOB AU CSV',
      'AS 5732:2022 EV',
    ],
    faqs: [
      {
        q: 'How quickly can an Australian panel shop start quoting with AutoQuote AU?',
        a: 'In under 60 seconds. Start the free 2-Hour Preview Trial (no credit card required), run straight in Chrome or Edge on any Windows PC, and optionally click the 1-click Desktop App button inside the workbench to pin it to your Windows taskbar.',
      },
      {
        q: 'Does AutoQuote AU support Australian 10% GST, Xero, and MYOB?',
        a: 'Yes. Every quote calculates exact integer-cent AUD totals with 10% GST, prints white-label ATO Tax Invoices with MTAA MVIRI Code sign-off blocks, and exports 1-click CSV files formatted for Xero Australia, MYOB Business/AccountRight, and Universal DMS.',
      },
      {
        q: 'Can we edit the default A$110/hr labour rate and parts markups?',
        a: 'Yes — your estimator stays in full control. Every labour rate, hour allowance, parts markup, 2K paint material rate, and sublet item can be customised per workshop or per quote.',
      },
    ],
  },
  {
    slug: 'capricorn-pdf-quote-auditor',
    shortLabel: 'Capricorn PDF Auditor',
    title: 'Capricorn & Pentana PDF Quote Auditor Australia | List vs Net & NO-ETA | AutoQuote AU',
    description:
      'Audit Australian Capricorn and Pentana DMS dealer PDF quotes in 1.4 seconds. Automatically split Dealer List RRP vs Capricorn Trade Net margins, catch EX CHINA NO ETA backorders & 45-day credit-hire demurrage traps, and export Assessor Variance CSV.',
    keywords:
      'Capricorn PDF quote auditor, Pentana DMS dealer quote parser, dealer list vs trade net margin Australia, EX CHINA NO ETA backorder calculator, credit hire demurrage smash repair Australia, automotive parts quote audit',
    eyebrow: '1.4-Second Australian OEM Dealer & Repairer PDF Audit Engine',
    h1: 'Audit Capricorn & Pentana Dealer PDFs in 1 Click — Catch Margin Splits & EX CHINA NO ETA Traps.',
    lead: 'Australian OEM dealer quotes from Pentana DMS and Capricorn Preferred Suppliers hide critical profitability and cycle-time traps across multi-page PDFs. AutoQuote AU extracts every OEM part number in 1.4 seconds, splits Dealer List RRP vs Capricorn Trade Net margins, and alerts you to EX CHINA NO ETA backorders before you strip the vehicle.',
    stats: [
      { value: '1.4 sec', label: 'Full Multi-Page PDF Extraction' },
      { value: 'List vs Net', label: 'Instant Capricorn Trade Margin Split' },
      { value: 'A$4,275+', label: '45d Hire-Car Demurrage Risk Flag' },
      { value: '1-Click', label: 'Pre-Loaded Geely #300468A Demo' },
    ],
    highlights: [
      {
        kicker: '01 · Exact Dealer List RRP vs Capricorn Trade Net Toggle',
        title: 'Switch Between Insurer Billing Basis & Workshop Buy Cost',
        body: 'In Australian collision repair, shops purchase at Capricorn Trade Net (e.g. A$3,150.44 ex-GST) and bill insurers at Dealer List RRP (A$3,458.62 ex-GST). AutoQuote AU separates both columns automatically across page breaks and shows exact line-by-line trade margin (A$308.18 / 8.9%).',
      },
      {
        kicker: '02 · Overseas Backorder & Credit-Hire Demurrage Guard',
        title: 'Flag EX CHINA NO ETA & SPECIAL ORDER NOT RETURN Lines',
        body: 'Ordering non-returnable special-order panels while waiting 45+ days on a single EX CHINA NO ETA alloy rim can lock a bay and trigger A$4,275+ (@ A$95/day) in credit-hire car demurrage. AutoQuote AU flags every backordered line and calculates hire-car exposure instantly.',
      },
      {
        kicker: '03 · Live AU Market Benchmarking & Variance CSV',
        title: 'Benchmark OEM Lines Against Live AU Wrecker & eBay AU Prices',
        body: 'Normalises Australian dealer part prefixes (GE-, GW-, MI-, TY-, MZ-, HY-) automatically, checks live AU market pricing across 163 makes, and exports a clean Assessor Variance CSV or SHA-256 stamped A4 Audit Proof PDF.',
      },
    ],
    comparisonHeading: 'Manual Spreadsheet PDF Checking vs AutoQuote AU 1-Click PDF Auditor',
    comparisonRows: [
      {
        feature: 'Multi-Page Pentana / Capricorn PDF Parsing',
        legacy: '30–60 minutes re-keying OEM codes and checking page-break notes',
        autoquote: '1.4-second deterministic extraction preserving page-break warehouse ETA notes',
      },
      {
        feature: 'List RRP vs Trade Net Margin Audit',
        legacy: 'Easy to accidentally bill Trade Net instead of List RRP (losing 8–12% margin)',
        autoquote: 'Dedicated Dealer List RRP & Trade Margin columns with 1-click basis toggle',
      },
      {
        feature: 'EX CHINA / NO ETA Demurrage Risk',
        legacy: 'Missed until vehicle is stripped and sitting on a hoist for 6 weeks',
        autoquote: 'Automatic red alert banner + configurable credit-hire days × daily rate risk total',
      },
      {
        feature: 'EV & ADAS Trigger Detection',
        legacy: 'Manual VIN lookup required to check if EV battery isolation applies',
        autoquote: 'Instant ISO-3779 VIN decode flags EVs & radar/ultrasonic sensor lines automatically',
      },
    ],
    suburbsOrCoverageHeading: 'Test It in 30 Seconds on a Real Melbourne Geely EX5 Capricorn Quote',
    suburbsOrCoverageBody:
      'Every Free 2-Hour Trial includes a 1-click sample loader inside Step 2 (Geely Berwick Capricorn Dealer Quote #300468A, 10 OEM lines, 7 backorders) plus 1 free upload of your own real Capricorn or Pentana PDF so you can verify exact cent-level accuracy immediately.',
    tags: [
      'Capricorn Preferred Supplier',
      'Pentana DMS PDF',
      'Dealer List RRP vs Net',
      'EX CHINA NO ETA',
      'Credit-Hire Demurrage',
      'Assessor Variance CSV',
      'Geely / BYD / MG / Chery VIN',
    ],
    faqs: [
      {
        q: 'Which Australian dealer and repairer PDF formats does AutoQuote AU parse?',
        a: 'AutoQuote AU parses Pentana DMS dealer parts quotes (Capricorn Preferred Supplier sheets across Geely, Toyota, Ford, Mazda, Hyundai, Kia, BYD, MG, Mitsubishi, Volkswagen and more) as well as standard Australian repairer estimate PDFs with R&R, Repair, Paint, and Parts tables.',
      },
      {
        q: 'Can I test the PDF Auditor without uploading a confidential client file first?',
        a: 'Yes — open Step 2 inside the Free 2-Hour Trial and click "Load Geely Capricorn #300468A Sample" to inspect a real 10-line Australian dealer quote audit in one click without using your trial quota.',
      },
      {
        q: 'Are uploaded workshop or assessor PDFs kept confidential?',
        a: 'Yes. Files are processed strictly for your session under Australian Privacy Principles (APPs) and are never shared with insurers, competitors, or third-party databases.',
      },
    ],
  },
  {
    slug: 'motor-assessor-software-australia',
    shortLabel: 'Motor Assessor Software',
    title: 'Independent Motor Assessor Software Australia | 6 Insurers, Salvage & WOVR | AutoQuote AU',
    description:
      'Purpose-built for Australian independent motor vehicle assessors & loss adjusters: 6 AU insurer write-off profiles (IAG/NRMA, Suncorp, Allianz, QBE, RACQ, Youi), Pickles/Manheim salvage break-even, Austroads WOVR checks & 1.4-sec Capricorn PDF audits.',
    keywords:
      'independent motor assessor software Australia, vehicle loss assessor software Melbourne, IAG NRMA Suncorp write off calculator, Pickles Manheim salvage break-even, Austroads WOVR statutory write off check, MVIRI Code assessor report',
    eyebrow: 'Engineered for Independent Australian Motor Assessors & Loss Adjusters',
    h1: 'Independent Motor Assessor Software for Australia — 6 Insurer Profiles, Salvage Break-Even & WOVR.',
    lead: 'Designed around 30 years of real Australian motor assessing economics. Benchmark repairer & Capricorn dealer PDFs in 1.4 seconds, test economic write-offs against all 6 major Australian insurance groups, factor in Pickles/Manheim salvage plus 45-day credit-hire demurrage, and print tamper-evident MVIRI Code A4 audit reports.',
    stats: [
      { value: '6 Insurers', label: 'IAG, Suncorp, Allianz, QBE, Clubs, Youi' },
      { value: 'Salvage %', label: 'Pickles/Manheim Break-Even Engine' },
      { value: 'WOVR + EV', label: 'Austroads SWO & AS 5732:2022 Checks' },
      { value: 'SHA-256', label: 'Tamper-Proof A4 Assessor Stamp' },
    ],
    highlights: [
      {
        kicker: '01 · All 6 Major Australian Insurance Groups Built In',
        title: 'Deterministic Write-Off Thresholds Before Strip-Down',
        body: 'Switch instantly between IAG/NRMA/RACV/CGU (65%), Suncorp/AAMI/GIO/Apia (68%), Allianz Australia (65%), QBE/Elders (65%), RACQ/RAA/RACWA State Clubs (67%), and Youi/Budget Direct/Fleet (70%).',
      },
      {
        kicker: '02 · True Total-Loss Economics (Salvage + Hire Car + 10% Supplement)',
        title: 'Catch Uneconomic Repairs Early',
        body: 'Calculates true repair break-even (PAV minus expected Pickles/Manheim salvage value) against quoted repair cost plus credit-hire car exposure and hidden 10% strip-down supplement risk.',
      },
      {
        kicker: '03 · Austroads WOVR & AS 5732:2022 Compliance Flags',
        title: 'Court-Grade & Insurer-Ready A4 Documentation',
        body: 'Flags 3+ structural impact zones or HV battery floor intrusion for Austroads Statutory Write-Off (SWO) verification, checks missing AS 5732 EV isolation lines, and embeds a cryptographic SHA-256 audit stamp plus MTAA MVIRI Code sign-off block.',
      },
    ],
    comparisonHeading: 'Built Specifically for Independent Assessors — Not Bloated Enterprise Portals',
    comparisonRows: [
      {
        feature: 'Write-Off Economics',
        legacy: 'Manual calculator math; often overlooks hire-car demurrage & 10% supplement',
        autoquote: 'Real-time PAV vs Salvage + Credit-Hire + 10% hidden-damage break-even engine',
      },
      {
        feature: 'Dealer & Repairer PDF Audits',
        legacy: 'Line-by-line manual checking in PDF readers and spreadsheets',
        autoquote: '1.4-sec automatic line extraction, List-vs-Net margin split & live eBay AU market check',
      },
      {
        feature: 'Report Defensibility',
        legacy: 'Plain Word/PDF templates with no integrity verification',
        autoquote: 'MTAA MVIRI Code A4 Assessor Sign-Off + SHA-256 tamper-proof evidence stamp',
      },
      {
        feature: 'Licensing Flexibility',
        legacy: 'Per-claim portal fees or rigid corporate annual contracts',
        autoquote: 'Flat A$449/30d PRO plan (unlimited PDF audits, 2 PCs, zero lock-in)',
      },
    ],
    suburbsOrCoverageHeading: 'Trusted Economics for Victorian, NSW & Queensland Assessing Desks',
    suburbsOrCoverageBody:
      'Whether you assess private claims, fleet losses, prestige vehicles, or insurer disputes across Melbourne, Sydney, Brisbane, Perth, or Adelaide, AutoQuote AU PRO pays for itself on your very first audited claim.',
    tags: [
      'IAG / NRMA / RACV (65%)',
      'Suncorp / AAMI / GIO (68%)',
      'Allianz & QBE (65%)',
      'RACQ / RAA / RACWA (67%)',
      'Pickles / Manheim Salvage',
      'Austroads WOVR',
      'MTAA MVIRI Code',
    ],
    faqs: [
      {
        q: 'Which plan is recommended for an Independent Motor Assessor?',
        a: 'The PRO plan (A$449 / 30 days, 2 bound PCs) unlocks UNLIMITED 1-click Capricorn/Pentana PDF audits, UNLIMITED 6-insurer write-off & salvage break-even checks, UNLIMITED Bulk eBay AU parts audits, and 400 live parts lookups per week — with zero lock-in contract.',
      },
      {
        q: 'Does AutoQuote AU calculate Pickles/Manheim salvage and credit-hire demurrage?',
        a: 'Yes. Inside Step 2 you can adjust Pre-Accident Value (PAV), expected salvage percentage (default 22%), and hire-car exposure days (auto-flagged at 45 days when an EX CHINA / NO ETA part is detected) to see the exact net economic write-off break-even.',
      },
    ],
  },
  {
    slug: 'ibodyshop-estimage-companion',
    shortLabel: 'iBodyshop & EstImage Companion',
    title: 'iBodyshop, EstImage & AudaNet Companion Desk | Xero & MYOB AU CSV | AutoQuote AU',
    description:
      'Keep iBodyshop, IAG ORM, EstImage, AudaNet & PartsCheck. Add AutoQuote AU as your 88-second pre-audit desk for yard photos, Capricorn PDF List-vs-Net audits, 65% write-off checks & 1-click Xero AU, MYOB AU & Universal DMS CSV exports.',
    keywords:
      'iBodyshop alternative Australia, EstImage companion software, AudaNet companion Australia, PartsCheck CSV pricebook import, Xero MYOB smash repair CSV export, DMS collision quote schedule',
    eyebrow: 'Zero Rip-and-Replace · Seamless Australian Portal Companion',
    h1: 'Keep iBodyshop, EstImage & AudaNet — Add an 88-Second Pre-Audit & Private-Job Desk.',
    lead: 'Australian workshops should never be forced to abandon insurer-mandated portals. AutoQuote AU runs right alongside iBodyshop, IAG ORM, EstImage, AudaNet, and PartsCheck — handling fast yard-photo drafts, private/cash/fleet quoting, 1.4-sec Capricorn PDF audits, and 1-click Xero AU, MYOB AU & Universal DMS CSV exports.',
    stats: [
      { value: 'Zero Lock-In', label: 'Works Beside Existing Portals' },
      { value: '3 CSVs', label: 'Xero AU · MYOB AU · Universal DMS' },
      { value: 'PartsCheck', label: 'Custom CSV & REST Pricebooks' },
      { value: '30-Day', label: 'Cancel Anytime · From A$299 AUD' },
    ],
    highlights: [
      {
        kicker: '01 · Pre-Audit Before You Waste Hours in Insurer Portals',
        title: 'Catch 65% Write-Offs & NO-ETA Parts Upfront',
        body: 'Before stripping a car or keying 40 lines into EstImage or ORM, drop the yard photo or Capricorn PDF into AutoQuote AU to confirm economic repairability, check EV isolation requirements, and catch overseas backorders.',
      },
      {
        kicker: '02 · Fastest Private, Cash & Fleet Quoting Workflow',
        title: 'Turn Walk-In Quotes Into Signed Jobs in Under 2 Minutes',
        body: 'Stop losing private and cash jobs while customers wait 3 days for a quote. Generate a branded A4 estimate with live AU wrecker/OEM parts and 10% GST while they are still standing at reception.',
      },
      {
        kicker: '03 · Zero Accounting Double-Handling',
        title: '1-Click Xero Australia, MYOB Business & DMS Schedule CSV',
        body: 'Export exact tax-exclusive and 10% GST line items formatted directly for Xero Australia (GST on Income), MYOB AccountRight/Business (GST), or Universal DMS / iBodyshop schedules.',
      },
    ],
    comparisonHeading: 'How AutoQuote AU Complements Your Existing Workshop Stack',
    comparisonRows: [
      {
        feature: 'Insurer Portal Submission (ORM / EstImage / AudaNet)',
        legacy: 'Required by insurers, but slow for initial triage and private jobs',
        autoquote: 'Produces an 88-sec NTAR/LTAR pre-audit draft + Universal DMS CSV export',
      },
      {
        feature: 'PartsCheck / Dealer Pricebooks',
        legacy: 'Manual comparison across supplier PDFs and browser tabs',
        autoquote: 'Imports Dealer / PartsCheck CSV & REST feeds + 1.4-sec Capricorn PDF auditor',
      },
      {
        feature: 'Xero & MYOB Invoicing',
        legacy: 'Admin staff manually re-type quote totals into accounting software',
        autoquote: '1-click Xero AU CSV & MYOB AU Tax Invoice CSV with exact cent-level GST',
      },
      {
        feature: 'Workshop Deployment',
        legacy: 'Heavy local server installs or expensive per-seat IT rollouts',
        autoquote: 'Instant Web + 1-Click Windows Desktop App (up to 5 seats on TEAM)',
      },
    ],
    suburbsOrCoverageHeading: 'Zero Migration Risk — Test Beside Your Current Desk Today',
    suburbsOrCoverageBody:
      'There is nothing to migrate and zero downtime. Run AutoQuote AU in a side tab or pinned Windows Desktop window on your estimator PC during the free 2-Hour Trial and compare speed on your very next private quote or Capricorn PDF.',
    tags: [
      'iBodyshop Companion',
      'IAG ORM Compatible',
      'EstImage Pre-Audit',
      'AudaNet Companion',
      'PartsCheck CSV Import',
      'Xero AU CSV',
      'MYOB AU CSV',
      'Universal DMS CSV',
    ],
    faqs: [
      {
        q: 'Do we have to cancel iBodyshop or EstImage to use AutoQuote AU?',
        a: 'No. Most Victorian and NSW workshops keep their existing insurer portal and run AutoQuote AU alongside it for fast 88-second private/fleet quoting, 1.4-second Capricorn dealer PDF auditing, write-off pre-checks before strip-down, and 1-click Xero/MYOB CSV invoicing.',
      },
      {
        q: 'Can we import our own supplier CSV or REST parts pricebooks?',
        a: 'Yes. Starter, Pro, and Team include the Dealer / PartsCheck-format CSV & JSON Pricebook Importer, and Pro & Team also unlock custom B2B Supplier REST API connectors.',
      },
    ],
  },
  {
    slug: 'smash-repair-software-melbourne',
    shortLabel: 'Melbourne VIC Workshops',
    title: 'Smash Repair & Panel Beater Software Melbourne VIC | Dandenong, Pakenham, Moorabbin | AutoQuote AU',
    description:
      'Local Melbourne smash repair quoting & Capricorn PDF audit software for Victorian panel shops across Dandenong South, Pakenham, Berwick, Moorabbin, Braeside, Campbellfield, Thomastown, Sunshine & Bayswater. Free 2-Hour Trial + Melbourne Desk +61 423 269 586.',
    keywords:
      'smash repair software Melbourne, panel beater software Victoria, smash repairers Dandenong South Pakenham Berwick Moorabbin Campbellfield, RACV write off calculator, VicRoads collision repair estimating, Melbourne motor assessor software',
    eyebrow: 'Engineered in Melbourne, Victoria · Local Desk: +61 423 269 586',
    h1: 'Smash Repair & Motor Assessor Software Built for Melbourne Workshops (VIC).',
    lead: 'Engineered directly with Melbourne assessing workflows across Dandenong South, Pakenham, Berwick, Moorabbin, Braeside, Campbellfield, Thomastown, Sunshine, Bayswater, and Ringwood. Draft yard photos in 88 seconds, audit Victorian Capricorn dealer PDFs in 1.4 seconds, and stay compliant with RACV/IAG 65% write-off rules and AS 5732:2022 EV safety.',
    stats: [
      { value: 'Melbourne', label: 'Local Support (+61 423 269 586)' },
      { value: 'RACV 65%', label: 'Victorian Insurer & WOVR Rules' },
      { value: '1.4 sec', label: 'Melbourne Dealer Capricorn PDF Audit' },
      { value: '1-Click', label: 'Windows Workshop Desktop App' },
    ],
    highlights: [
      {
        kicker: '01 · Proven on Real Victorian Capricorn Dealer PDFs',
        title: 'Tested on Live Berwick & Pakenham OEM Quotes',
        body: 'Verified directly on live Melbourne dealer quotes (e.g. Geely Berwick Pentana DMS Capricorn sheets), cleanly extracting all 10 OEM lines across page breaks, Dealer List RRP vs Trade Net margin, EX MELB / EX SYDNEY 3–5 day stock notes, and EX CHINA NO ETA flags.',
      },
      {
        kicker: '02 · Victorian Insurer, RACV & EV Readiness',
        title: 'Ready for Melbourne’s Rapid EV Fleet Growth',
        body: 'Melbourne leads Australia in BYD, Geely EX5, MG4, Chery, and Tesla collision volume. AutoQuote AU decodes EV VINs automatically and inserts mandatory AS 5732:2022 HV battery de-power, <60°C bake booth monitoring, and ADAS calibration lines so your shop never works for free.',
      },
      {
        kicker: '03 · On-the-Ground Melbourne Support & 25% Partner Network',
        title: 'Real Local Help — Not an Overseas Call Centre',
        body: 'Direct Melbourne desk support on +61 423 269 586 (call or WhatsApp) for workshop onboarding, CSV pricebook setup, and multi-seat rollouts across Victoria.',
      },
    ],
    comparisonHeading: 'Why Victorian Smash Repairers Switch to AutoQuote AU for Pre-Audits & Private Jobs',
    comparisonRows: [
      {
        feature: 'Support & Onboarding',
        legacy: 'Slow offshore ticket queues and generic US/UK templates',
        autoquote: 'Local Melbourne desk (+61 423 269 586) · 100% Australian en-AU & 10% GST',
      },
      {
        feature: 'Melbourne Dealer PDFs (Capricorn / Pentana)',
        legacy: 'Manual checking of stock notes (EX MELB, EX SYDNEY, EX CHINA NO ETA)',
        autoquote: 'Instant 1.4-sec audit with List-vs-Net split & credit-hire demurrage warning',
      },
      {
        feature: 'Victorian Write-Off Checks (RACV / IAG / Suncorp)',
        legacy: 'Risk stripping uneconomic vehicles in busy bays',
        autoquote: 'Pre-strip-down 65%–70% write-off, Pickles/Manheim salvage & Austroads WOVR check',
      },
      {
        feature: 'Pricing & Lock-In',
        legacy: 'Long-term contracts & setup fees',
        autoquote: 'Free 2-Hour Trial (no card) · 30-day AUD plans from A$299',
      },
    ],
    suburbsOrCoverageHeading: 'Serving Every Major Melbourne Automotive & Panel-Beating Hub',
    suburbsOrCoverageBody:
      'Direct local onboarding and workshop support across Dandenong South, Dandenong, Pakenham, Berwick, Hallam, Narre Warren, Moorabbin, Braeside, Mordialloc, Cheltenham, Campbellfield, Thomastown, Epping, Sunshine North, Laverton North, Bayswater, Ringwood, Nunawading, Tullamarine, and Greater Melbourne.',
    tags: [
      'Dandenong South VIC 3175',
      'Pakenham VIC 3810',
      'Berwick VIC 3806',
      'Moorabbin VIC 3189',
      'Braeside VIC 3195',
      'Campbellfield VIC 3061',
      'Thomastown VIC 3074',
      'Sunshine VIC 3020',
      'Bayswater & Ringwood',
    ],
    faqs: [
      {
        q: 'Can we book a quick walkthrough with your Melbourne team?',
        a: 'Yes — call or WhatsApp our Melbourne desk directly on +61 423 269 586, or launch your Free 2-Hour Trial online right now and test it on a real yard photo or Capricorn PDF in 2 minutes.',
      },
      {
        q: 'Does AutoQuote AU work on standard Windows workshop PCs in Melbourne?',
        a: 'Yes. It runs directly in Edge or Chrome with zero IT setup and includes a 1-click "Desktop App" installer button inside the top bar to pin AutoQuote AU onto your Windows desktop and taskbar.',
      },
    ],
  },
];
