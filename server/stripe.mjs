import crypto from 'node:crypto';
import { getMasterDb } from './db.mjs';
import { assignLicenseToUser } from './auth.mjs';
import { issueLicenseKey, stackDaysOntoLicense } from './license.mjs';
import { notifyPaidStripeActivation } from './notify.mjs';
import { getPlanSpec, normalizePartnerAttributionCode, RESELLER_COMMISSION_RATE } from './plans.mjs';

const STRIPE_API = 'https://api.stripe.com/v1';

function getStripeSecret() {
  return (process.env.STRIPE_SECRET_KEY || '').trim();
}

export function isStripeConfigured() {
  return Boolean(getStripeSecret().startsWith('sk_'));
}

async function stripeRequest(endpoint, { method = 'GET', formParams } = {}) {
  const secret = getStripeSecret();
  if (!secret) throw new Error('Stripe is not configured on this server.');

  const headers = {
    Authorization: `Bearer ${secret}`,
    Accept: 'application/json',
  };
  let body;
  if (formParams) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(formParams).toString();
  }

  const resp = await fetch(`${STRIPE_API}${endpoint}`, { method, headers, body });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Stripe HTTP ${resp.status}`);
  }
  return data;
}

export async function createStripeCheckoutSession({
  tier,
  email,
  userId = '',
  clientName = '',
  resellerCode = '',
  existingLicenseId = '',
  originUrl = 'https://autoquoteservice.com.au',
}) {
  const plan = getPlanSpec(tier);
  if (!plan || plan.priceAudCents <= 0) {
    throw new Error('Select a paid plan: STARTER, PRO, or TEAM.');
  }

  const db = getMasterDb();
  const cleanReseller = normalizePartnerAttributionCode(resellerCode, db);
  const gstCents = Math.round(plan.priceAudCents / 11);
  const gstAud = (gstCents / 100).toFixed(2);

  const cleanOrigin = originUrl.replace(/\/+$/, '');
  const paymentId = `PAY-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

  const formParams = {
    mode: 'payment',
    allow_promotion_codes: 'true',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'aud',
    'line_items[0][price_data][unit_amount]': String(plan.priceAudCents),
    'line_items[0][price_data][product_data][name]': existingLicenseId
      ? `AutoQuote AU — ${plan.label} (+30 Days Renewal · Inc. 10% GST)`
      : `AutoQuote AU — ${plan.label} (30-Day License · Inc. 10% GST)`,
    'line_items[0][price_data][product_data][description]': `Includes A$${gstAud} Australian GST (10%) · ABN 45 652 310 793 · ${plan.weeklyLimit} AU parts lookups/wk · ${plan.maxSeats} bound PC${plan.maxSeats === 1 ? '' : 's'}`,
    success_url: `${cleanOrigin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${cleanOrigin}/?checkout=cancelled`,
    'metadata[payment_id]': paymentId,
    'metadata[plan_tier]': plan.tier,
    'metadata[user_id]': userId,
    'metadata[client_name]': clientName || email || 'AutoQuote AU Client',
    'metadata[reseller_code]': cleanReseller,
    'metadata[existing_license_id]': existingLicenseId || '',
  };

  if (email) {
    formParams.customer_email = email;
  }

  const session = await stripeRequest('/checkout/sessions', { method: 'POST', formParams });

  db.prepare(`
    INSERT INTO payments (
      id, user_id, email, plan_tier, amount_aud_cents, currency, status,
      stripe_session_id, reseller_code, created_at
    ) VALUES (?, ?, ?, ?, ?, 'AUD', 'pending', ?, ?, ?)
  `).run(
    paymentId,
    userId,
    email || '',
    plan.tier,
    plan.priceAudCents,
    session.id,
    cleanReseller,
    new Date().toISOString()
  );

  return {
    paymentId,
    sessionId: session.id,
    checkoutUrl: session.url,
    amountAudCents: plan.priceAudCents,
    tier: plan.tier,
  };
}

export function fulfillPaidCheckoutRecord(stripeSession) {
  const db = getMasterDb();
  const sessionId = String(stripeSession.id || '');
  const meta = stripeSession.metadata || {};
  const existing = db.prepare(`SELECT * FROM payments WHERE stripe_session_id = ?`).get(sessionId);

  if (existing && existing.status === 'paid' && existing.issued_license_key) {
    return {
      alreadyFulfilled: true,
      tier: existing.plan_tier,
      licenseId: existing.issued_license_id,
      licenseKey: existing.issued_license_key,
    };
  }

  const tier = String(meta.plan_tier || existing?.plan_tier || 'STARTER').toUpperCase();
  const plan = getPlanSpec(tier);
  const userId = String(meta.user_id || existing?.user_id || '');
  const email = String(stripeSession.customer_details?.email || stripeSession.customer_email || existing?.email || '');
  const clientName = String(meta.client_name || email || 'AutoQuote AU Licensed Client');
  const resellerCode = normalizePartnerAttributionCode(
    meta.reseller_code || existing?.reseller_code || '',
    db
  );
  const existingLicId = String(meta.existing_license_id || '').trim();

  // If the client already has a non-ADMIN key, STACK +30 days directly onto it (preserving all remaining days!)
  let issued;
  let stacked = false;
  let remainingDays = Math.round(plan.durationHours / 24);
  if (existingLicId) {
    const existingLicRow = db.prepare(`SELECT * FROM licenses WHERE id = ?`).get(existingLicId);
    if (existingLicRow && existingLicRow.tier !== 'ADMIN' && existingLicRow.license_key) {
      const stackedRes = stackDaysOntoLicense(existingLicId, {
        addedHours: plan.durationHours,
        tier: plan.tier,
        sourceType: 'stripe_checkout',
        sourceRef: sessionId,
      });
      if (stackedRes) {
        stacked = true;
        remainingDays = stackedRes.remainingDays;
        issued = {
          id: existingLicRow.id,
          key: existingLicRow.license_key,
          tier: stackedRes.tier,
          expiresAt: stackedRes.expiresAt,
          weeklyLimit: stackedRes.weeklyLimit,
        };
      }
    }
  }

  if (!issued) {
    issued = issueLicenseKey({
      client: clientName,
      tier: plan.tier,
      hours: plan.durationHours,
      weeklyLimit: plan.weeklyLimit,
      maxLiveSearches: plan.weeklyLimit * 5,
      activateOnFirstLogin: false,
      resellerCode,
      userId,
    });
    db.prepare(`
      INSERT INTO license_credit_log (
        license_id, source_type, source_ref, added_hours, tier_after, new_expires_at, created_at
      ) VALUES (?, 'stripe_checkout', ?, ?, ?, ?, ?)
    `).run(issued.id, sessionId, plan.durationHours, plan.tier, issued.expiresAt, new Date().toISOString());
  }

  if (userId) {
    assignLicenseToUser(userId, issued);
  }

  const now = new Date().toISOString();
  const paidAmountCents = Number(stripeSession.amount_total || plan.priceAudCents);
  const resolvedPaymentId = existing?.id || `PAY-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

  if (existing) {
    db.prepare(`
      UPDATE payments
      SET status = 'paid', email = ?, issued_license_id = ?, issued_license_key = ?, paid_at = ?
      WHERE stripe_session_id = ?
    `).run(email, issued.id, issued.key, now, sessionId);
  } else {
    db.prepare(`
      INSERT INTO payments (
        id, user_id, email, plan_tier, amount_aud_cents, currency, status,
        stripe_session_id, issued_license_id, issued_license_key, reseller_code, created_at, paid_at
      ) VALUES (?, ?, ?, ?, ?, 'AUD', 'paid', ?, ?, ?, ?, ?, ?)
    `).run(
      resolvedPaymentId,
      userId,
      email,
      plan.tier,
      paidAmountCents,
      sessionId,
      issued.id,
      issued.key,
      resellerCode,
      now,
      now
    );
  }

  notifyPaidStripeActivation({
    paymentId: resolvedPaymentId,
    tier: issued.tier || plan.tier,
    amountAudCents: paidAmountCents,
    email,
    clientName,
    resellerCode,
    licenseId: issued.id,
    stacked,
  });

  return {
    alreadyFulfilled: false,
    stacked,
    addedDays: Math.round(plan.durationHours / 24),
    remainingDays,
    tier: issued.tier || plan.tier,
    licenseId: issued.id,
    licenseKey: issued.key,
    expiresAt: issued.expiresAt,
    weeklyLimit: issued.weeklyLimit,
  };
}

export async function verifyAndFulfillStripeSession(sessionId) {
  const cleanId = String(sessionId || '').trim();
  if (!cleanId.startsWith('cs_')) {
    throw new Error('Invalid Stripe checkout session ID.');
  }
  const session = await stripeRequest(`/checkout/sessions/${encodeURIComponent(cleanId)}`);
  if (session.payment_status !== 'paid') {
    return { paid: false, status: session.payment_status };
  }
  const fulfilled = fulfillPaidCheckoutRecord(session);
  return { paid: true, ...fulfilled };
}

export function verifyStripeWebhookSignature(rawBody, sigHeader) {
  const secret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!secret || !sigHeader) return false;
  const parts = Object.fromEntries(
    String(sigHeader)
      .split(',')
      .map((p) => p.split('='))
      .filter((kv) => kv.length === 2)
  );
  if (!parts.t || !parts.v1) return false;
  const signed = `${parts.t}.${rawBody}`;
  const expected = crypto.createHmac('sha256', secret).update(signed).digest('hex');
  const a = Buffer.from(parts.v1);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function listPaymentsAndCommissions(filterResellerCode = '') {
  const db = getMasterDb();
  const rows = filterResellerCode
    ? db
        .prepare(`SELECT * FROM payments WHERE upper(reseller_code) = upper(?) ORDER BY created_at DESC`)
        .all(filterResellerCode)
    : db.prepare(`SELECT * FROM payments ORDER BY created_at DESC`).all();

  let totalPaidAudCents = 0;
  let totalCommissionAudCents = 0;
  for (const r of rows) {
    if (r.status === 'paid') {
      totalPaidAudCents += Number(r.amount_aud_cents || 0);
      const validPartner = normalizePartnerAttributionCode(r.reseller_code, db);
      if (validPartner) {
        totalCommissionAudCents += Math.round(Number(r.amount_aud_cents || 0) * RESELLER_COMMISSION_RATE);
      }
    }
  }

  return {
    payments: rows,
    totalPaidAudCents,
    totalCommissionAudCents,
    commissionRate: RESELLER_COMMISSION_RATE,
  };
}
