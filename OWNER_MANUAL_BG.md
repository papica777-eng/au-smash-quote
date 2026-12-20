# AutoQuote AU — Owner & Manager Operations Guide (BG)

**Live Platform:** https://autoquoteservice.com.au  
**Operator:** DigitalWorld AU

> **Security Note:** Admin login credentials are stored strictly in the private server environment (`.env` / Akash runtime secrets) and are never committed to Git.

## 1. Manager Console Access (SUPERADMIN)
- Sign in at `https://autoquoteservice.com.au/?mode=login` with your configured `ADMIN_EMAIL` and `ADMIN_PASSWORD` (or unlock with your `ADMIN` license key).
- Click **Manager Console** in the top bar or left navigation rail.

## 2. Issuing Keys with Automatic First-Login Countdown
1. Open **Manager Console** → **1-Click Multi-Tier License Key Generator**.
2. Enter **Client / Workshop Name** and select the **License Tier**:
   - `TRIAL` — **14 дни (336h)** / 25 търсения седмично / 1 PC (1 безплатен тест на Capricorn PDF Auditor, Bulk Audit и Insurer Rules)
   - `PARTNER_7D` — **7 дни (168h) безплатен Partner Pilot** / пълен PRO достъп / 400 търсения седмично / 2 PC + бутон **Pilot Feedback**
   - `STARTER` — **30 дни (720h)** / A$299 / 150 търсения седмично / 1 PC
   - `PRO` — **30 дни (720h)** / A$449 / 400 търсения седмично / 2 PC
   - `TEAM` — **30 дни (720h)** / A$799 / 1,000 търсения седмично / 5 PC
   - `ADMIN` — Суперадминистратор (неограничен)
3. Keep **`Start timer on first login`** checked (enabled by default for all non-ADMIN tiers).
   - Before the client logs in, the key remains in `Waiting 1st Login` state and zero time is consumed.
   - At the exact second of the client's first login, `activated_at` is stamped in SQLite and the countdown runs for the exact configured duration (`336h` TRIAL, `168h` PARTNER_7D, `720h` paid, or custom hours).
4. Click **`+ Issue Signed Key`**, then use **`Copy WhatsApp Invite`**, **`Copy 1-Click Link`**, or **`Copy Key`**.

## 3. Built-In Step-by-Step AI Guide (AQ Guide Coach)
- Every logged-in user has the **AQ Guide** button in the top bar (**Step Guide**) and bottom-right corner.
- **Step Coach mode (EN / BG):** Automatically tracks progress across **Steps 1 → 6** (Vehicle & VIN → Capricorn PDF Audit → OEM Parts → AI Photos → Final A4 Estimate / ATO Tax Invoice / Court Pack → Archive), checks what is missing in the active estimate, and navigates step-by-step with one click.
- **Ask AI mode:** Grounded two-layer AI assistant answering questions about the current step, pricing, Capricorn PDF auditing, and private workshop memory without hallucinations.

## 3. Managing Licenses, Users & 25% Authorised Resellers
- **Licenses tab:** Inline Tier change, inline rolling 7-day `weeklyLimit` adjustment, `+30d` extension, and instant `Revoke` / `Restore`.
- **Users & Roles tab:** Promote any registered account to `RESELLER` and assign their **Own Partner Code** (e.g., `JUSTIN-MELB`). They immediately unlock the **Partner Portal** (`/?ref=JUSTIN-MELB`), 2h `TRIAL` key issuance, and real-time 25% AUD commission tracking.
- **Stripe Payments & Commissions tab:** Live log of all Stripe AUD Checkout transactions (`STARTER A$299`, `PRO A$449`, `TEAM A$799`), issued keys, and 25% partner payouts.
