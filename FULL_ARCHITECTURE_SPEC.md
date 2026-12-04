# AutoQuote AU — Full Architecture & Technical Specification (v3.0)

**Live Production URL:** https://autoquote.digitalworldau.com  
**Repository:** https://github.com/papica777-eng/au-smash-quote  
**Operator:** DigitalWorld AU (Melbourne VIC, Australia)

> **Security Policy:** All runtime secrets (`EBAY_PRD_*`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `LICENSE_SIGNING_SECRET`, `CF_TUNNEL_TOKEN`, `ADMIN_PASSWORD`, `AKASH_CONSOLE_API_KEY`) live exclusively in local `.env` (git-ignored) and Akash runtime environment variables.

## 1. Sovereign Stack Overview
- **Web Frontend:** Astro 5 (`static`), Modular Dart Sass (`@use`), Svelte 5 Runes + TypeScript (`src/components/`, `src/lib/`, `src/data/`).
- **Deterministic Math & Compliance Kernel:** Bare-metal Rust compiled to `wasm32-unknown-unknown` (`rust-engine/src/lib.rs` -> `public/wasm/smash_quote_engine.wasm`, 23 KB, 12 exported C-ABI functions, `6/6 cargo test`).
- **Declarative Insurer Policy:** `soul/au_insurer_rules.soul` mirrored into `src/data/auInsurerRules.ts` (IAG/NRMA 65%, Suncorp/AAMI 68%, Allianz AU 65%, Youi/Private 70%).
- **API & Persistence Server:** Node 24 native ESM (`server/ebay-au-proxy.mjs`, `db.mjs`, `auth.mjs`, `license.mjs`, `plans.mjs`, `stripe.mjs`, `pdf-parser.mjs`) + native `node:sqlite` (WAL mode, 5.89 MB pre-harvested seed with 163 AU makes, 2,047 models, 7,348+ crash parts) + `unpdf` PDF extractor.
- **Native Windows Desktop Client & Installer:** Hardened Rust + WebView2 (`desktop-win/app` -> `AutoQuoteAU.exe`, 682 KB; `desktop-win/installer` -> `AutoQuoteAU-Installer.exe`, 922 KB) built with `LTO=fat`, `opt-level="z"`, `strip="symbols"`, `panic="abort"`, Win32 anti-debug watchdog, XOR-obfuscated origin, HWID device fingerprint (`X-AutoQuote-Device`), and Windows DPAPI encrypted local key vault.
- **Cloud Hosting & Edge TLS:** Akash Network (`akash-deploy.yaml`, `node:24-slim` self-bootstrapping from `main`) + Cloudflare Named Tunnel (`autoquote-au` -> `https://autoquote.digitalworldau.com`).

## 2. SQLite Schema (`server/db.mjs`)
- **Catalog:** `vehicle_makes`, `vehicle_models`, `oem_parts_catalog`
- **Licensing & Anti-Abuse:** `licenses`, `license_search_log` (rolling 7-day quota + 1-min burst cap), `license_devices` (HWID seat locking), `license_feature_usage` (server-enforced 1-free-taste gating), `license_credit_log` (stacked days ledger)
- **SaaS & Billing:** `users` (`scryptSync` password hashes + `USER` / `RESELLER` / `SUPERADMIN` RBAC), `user_sessions` (SHA-256 14d tokens), `payments` (Stripe AUD records + 25% reseller commission tracking)

## 3. SaaS Tiers, Feature Entitlements & Day Stacking (`server/plans.mjs`)
- **TRIAL (Free, 2h from 1st login):** 25/wk, max 12 results/query, 1 PC, **1 free preview taste** each of PDF Quote Auditor, Bulk eBay AU Audit, `.soul` Insurer Rules, and ATO Tax Invoice / Xero CSV.
- **STARTER (A$299 / 30 days):** 150/wk, max 25 results/query, 1 bound PC, unlimited ATO Tax Invoice & Xero CSV, 1 free taste of PRO PDF Auditor & Bulk Audit.
- **PRO (A$449 / 30 days):** 400/wk, max 40 results/query, 2 bound PCs, unlimited PDF Quote Auditor, `.soul` Insurer Engine, Bulk Audit, and 1 B2B REST API connector.
- **TEAM (A$799 / 30 days):** 1,000/wk, max 50 results/query, 5 bound PCs, unlimited everything & unlimited B2B REST API connectors.
- **Key & Renewal Day Stacking:** Renewing via Stripe or redeeming a 2nd `AQAU-...` key in `POST /api/license/stack` adds `+30 days` (or full key duration) onto remaining balance with zero lost hours, promotes tier if higher, revokes the redeemed voucher key, and logs the entry in `license_credit_log`.

## 4. Sequential Assessor Workflow (`Steps 1 -> 6`)
1. `1. Vehicle & Estimate` — 8-State AU Rego Check + PPSR Written-Off + ISO-3779 VIN decoder + 42-operation AU Collision Labour Times Matrix (`Sedan/SUV/Ute/Prestige`).
2. `2. PDF Quote Auditor` — Upload any Australian shop quote PDF -> live AU Market Price Variance & Savings Audit + `.soul` Insurer Write-Off Verdict + 1-click import into Editor.
3. `3. OEM Parts Lookup` — 163 AU makes / 2,047 models / 7,348+ crash parts + live eBay AU API + 1-click OEM VIN diagrams.
4. `4. Damage Photos` — Local-first collision photo gallery by zone.
5. `5. A4 Estimate / Invoice` — Toggle Repair Estimate vs ATO Tax Invoice (ATO Mod-89 verified ABN, 10% GST, ACL/MVRICC notice) + Print/Save PDF + Xero Australia Sales Invoice CSV (`GST on Income`).
6. `6. Saved Quotes Archive` — History, cloning, and full JSON backup/restore.

## 5. Verification Suite
- `npm run wasm:test` — 6/6 Rust unit tests (Estimate #107 cent math, GST, VIN ISO-3779, FNV-1a, `.soul` Write-Off & variance, ATO Mod-89 ABN).
- `npm run check && npm run build && npm run test` — Astro/TypeScript check (0 errors), production static build, and 6/6 Node test suites (Wasm, Zero-Trust shell, HMAC/weekly quota/first-login/HWID seat lock/1-free-taste gates, eBay prefix normalizer, SaaS auth + Stripe AUD + 25% commission + 30+30+30=90d stacking, and real Estimate #107 PDF parser).
