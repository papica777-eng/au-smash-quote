# AutoQuote AU — Skeleton Architecture & Data Integration Blueprint

**Path:** `C:\Users\papic\PORTFOLIO\au-smash-quote`  
**Stack:** Astro 5 (Static Zero-JS Shell) + Modular Dart Sass (`@use`) + Svelte 5 (Runes + TypeScript) + Bare-Metal Rust → WebAssembly (`wasm32-unknown-unknown`)

---

## 1. How the Application Works Today (Zero-Backend Working Skeleton)

The skeleton is modeled 1:1 on real Australian Smash Repairs Assessor estimates (pre-loaded with **Pakenham Mechanical Smash Repairs Estimate No. 107 — Mitsubishi Outlander ZL MY19, $18,588.72 AUD inc GST**):

1. **Deterministic Rust/Wasm Financial & VIN Kernel (`rust-engine/src/lib.rs` → `public/wasm/smash_quote_engine.wasm`)**
   - 100% `i64`/`u64` integer-cents math (zero floating-point drift).
   - Computes `RR`, `Repair`, `Paint`, `Total Labour`, `Parts Base`, `Parts Markup (basis points)`, `Other`, `Ex-GST`, `10% AU GST` (half-up rounded), `Grand Total`, and `Net Insurer Payable` after policy excess.
   - Validates 17-character VINs under **ISO 3779** (distinguishing AU/JP/EU format such as `JMFXTGF8WKZ010280` from North American Mod-11 check digits) and decodes WMI manufacturer/origin/model year.
   - Generates a deterministic 64-bit **FNV-1a Integrity Hash** over every quote payload for revision auditing.

2. **Interactive Workbench (`src/components/SmashQuoteApp.svelte`)**
   - **Active Estimate (`EstimateEditor.svelte`):** Full Vehicle/Owner/Insurer header, VIN decoder, inline-editable `Parts` (OEM `Part No.`, Supply Type, Supplier, `M/Up %`, `Qty`, Unit `$`, Line `$`), `RR`, `Repair`, `Paint`, `Other` tables, Hours × Rate auto-calculation, Quick Labour Templates, and 1-click Vehicle Repair Packs.
   - **OEM Parts Lookup (`PartsLookupPanel.svelte`):** Federated search across all active providers (`Seed Catalog` + `Uploaded CSV Pricebook` + `Live REST APIs`) with sub-millisecond local matching, provenance badges, and 1-click **"+ Add to Quote"**.
   - **Damage Photos (`DamagePhotosPanel.svelte`):** Client-side Canvas JPEG compression, zone tagging (`Front`, `Rear`, `LH Side`, `RH Side`, `VIN / Compliance`, `Odometer`), and assessor captions.
   - **Saved Quotes (`SavedQuotesPanel.svelte`):** Local persistence, search, clone, delete, Demo #107 restore, and JSON backup import/export.
   - **Supplier APIs & Workshop Profile (`IntegrationsPanel.svelte`):** White-label workshop header/ABN/rates, drag-and-drop CSV/TSV/JSON dealer pricebook importer, and 4 pre-wired REST API connector slots (`PartsCheck AU`, `Burson EzyParts`, `Repco Navigator Pro`, `Capricorn / OEM Dealer Proxy`).
   - **A4 Print / Save PDF (`EstimatePrintSheet.svelte` + `src/styles/_print.scss`):** Exact A4 Australian Smash Repairs Estimate layout matching Estimate No. 107 cleanly via browser Print → Save as PDF.

---

## 2. How to Plug In the Client's Real Data Later (Zero UI Rewrites)

Once the Australian client sends his ChatGPT spec and confirms which suppliers he buys from, integrate via **one of three drop-in paths** without changing any Svelte UI:

### Path A — Dealer CSV / Excel Pricebooks (Instant, 0 Code)
1. Open the **Supplier APIs & CSV** tab inside the app.
2. Upload any dealer `.csv` / `.tsv` / `.json` file containing `Part No`, `Description`, `Price AUD` (and optionally `Make`, `Model`, `Supplier`, `Supply Type`).
3. `src/lib/providers/csvPricebookProvider.ts` immediately indexes the rows and surfaces them in **OEM Parts Lookup**.

### Path B — Live Australian Supplier REST APIs (Thin Proxy Worker + Existing Adapter)
1. Deploy a lightweight backend proxy (Cloudflare Worker / Node / Rust Axum) holding the client's trade credentials for **PartsCheck**, **Burson EzyParts**, **Repco Navigator**, **Capricorn**, or OEM Dealer portals (keeps secrets off the browser and handles CORS/OAuth).
2. Return JSON matching the configurable field paths in `src/lib/providers/restApiAdapter.ts` (`itemsPath`, `partNoField`, `descriptionField`, `priceAudField`, `makeField`, `modelField`, `stockField`).
3. Enter the proxy URL + Bearer/API Key in **Supplier APIs & CSV** and click **Test Connection**.

### Path C — Custom Backend Provider (Full SaaS Upgrade)
Implement the single `PartsProvider` interface in `src/lib/types.ts`:
```ts
export interface PartsProvider {
  readonly id: string;
  readonly name: string;
  readonly kind: 'local-seed' | 'csv-pricebook' | 'rest-api';
  readonly enabled: boolean;
  searchParts(query: PartSearchQuery): Promise<PartSearchResult[]>;
  healthCheck(): Promise<ProviderHealth>;
}
```
Register it in `src/lib/providers/providerRegistry.ts` alongside `SeedCatalogProvider`, `CsvPricebookProvider`, and `RestApiPartsProvider`.

### Future Cloud / Team Upgrade Hooks
- Replace `src/lib/storage.ts` (`localStorage`) with Supabase / PostgreSQL / Cloudflare D1 while keeping the exact `Estimate` and `WorkshopProfile` interfaces.
- Add Rego → VIN lookup (VicRoads / NEVDIS / AutoGrab API) directly inside `EstimateEditor.svelte`'s header card.
- Add Xero / MYOB invoice push from the `Estimate` JSON payload.

---

## 3. Live eBay Australia (`EBAY_AU`) Production Proxy

`server/ebay-au-proxy.mjs` connects directly to the official eBay Production Buy Browse API (`EBAY_AU` marketplace, category `6030` Car & Truck Parts & Accessories, AUD currency) using OAuth2 Client Credentials stored in `.env` (git-ignored):

- Automatically strips Australian smash-quote prefixes (`MI-6410F220` → `6410F220`).
- Returns exact Australian ex-GST and inc-GST AUD prices (`1/11th` AU GST math), seller location (`suttonsparts`, `sheppartonautomotivegroup`, `snparts14`, `nextgen-auto-parts`, etc.), direct listing links, thumbnails, and Min/Median/Max market stats.
- Caches responses locally for 6 hours in `server/cache/ebay_au_cache.json`.
- Powers both **OEM Parts Lookup** and the 1-click **Verify Parts on eBay AU** audit button inside **Active Estimate**.

---

## 4. Commands

```powershell
cd C:\Users\papic\PORTFOLIO\au-smash-quote
npm run proxy       # Start Live eBay Australia Proxy on http://127.0.0.1:4323
npm run dev         # Start local workbench on http://localhost:4322
npm run wasm:test   # Rust integer-cent & VIN unit tests
npm run wasm:build  # Compile bare-metal wasm32-unknown-unknown -> public/wasm/smash_quote_engine.wasm
npm run check       # Astro + TypeScript + Svelte 5 diagnostics
npm run build       # Production static build -> dist/
npm run test        # Node.js Wasm + dist/ + proxy normalization verification suite
```
