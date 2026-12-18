/**
 * AutoQuote AU — Real-Time Speed-to-Lead & Stripe Revenue Notifier
 * Dispatches non-blocking lead & payment alerts to Digital World AU's Cloudflare Email/KV/Telegram Worker
 * (`https://digitalworldau.com/api/inquiry` -> `papica777@gmail.com`) whenever a workshop starts a 2-Hour Trial
 * or completes an AUD Stripe Checkout.
 */

import { normalizePartnerAttributionCode } from './plans.mjs';

const LEADS_WEBHOOK_URL =
  process.env.AUTOQUOTE_LEADS_WEBHOOK_URL || 'https://digitalworldau.com/api/inquiry';

function formatAudFromCents(cents) {
  return `A$${(Math.round(Number(cents || 0)) / 100).toFixed(2)}`;
}

function isTestRunner() {
  return (
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    process.execArgv.some((a) => a.startsWith('--test'))
  );
}

export function notifyNewTrialSignup({
  userId,
  fullName,
  email,
  companyName = '',
  abn = '',
  phone = '',
  resellerCode = '',
  licenseId = '',
}) {
  if (isTestRunner()) return;
  const cleanReseller = normalizePartnerAttributionCode(resellerCode);
  const refTag = `AQ-TRIAL-${String(userId || Date.now()).replace(/^USR-/, '')}`;
  const partnerLabel = cleanReseller ? `${cleanReseller} (25% Partner)` : 'DIRECT';
  const displayName = companyName ? `${fullName} (${companyName})` : fullName;

  const payload = {
    refCode: refTag,
    name: displayName,
    email,
    phone: phone || 'Not provided',
    scopes: `AutoQuote AU — 2-Hour Trial Started [Partner: ${partnerLabel}]`,
    currency: 'AUD',
    budget: '2-Hour Trial -> A$299–A$799/mo',
    pageUrl: cleanReseller
      ? `https://autoquoteservice.com.au/?ref=${encodeURIComponent(cleanReseller)}`
      : 'https://autoquoteservice.com.au/',
    message: [
      `SPEED-TO-LEAD ALERT: New Australian Workshop / Assessor just registered on AutoQuote AU!`,
      `• User ID: ${userId}`,
      `• Full Name: ${fullName}`,
      `• Workshop / Company: ${companyName || '—'}`,
      `• ABN: ${abn || '—'}`,
      `• Phone: ${phone || '—'}`,
      `• Email: ${email}`,
      `• Trial License ID: ${licenseId} (2 active hours from 1st login)`,
      `• Partner / Referral Code: ${partnerLabel}`,
      ``,
      `Action: Call or WhatsApp within 15 minutes while they are testing their first photo / Capricorn PDF!`,
    ].join('\n'),
  };

  fetch(LEADS_WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://digitalworldau.com',
    },
    body: JSON.stringify(payload),
  }).catch((err) => {
    console.warn('[AutoQuote Notify] Trial webhook warning:', err?.message || err);
  });
}

export function notifyPaidStripeActivation({
  paymentId,
  tier,
  amountAudCents,
  email,
  clientName = '',
  resellerCode = '',
  licenseId = '',
  stacked = false,
}) {
  if (isTestRunner()) return;
  const cleanReseller = normalizePartnerAttributionCode(resellerCode);
  const commissionCents = cleanReseller ? Math.round(Number(amountAudCents || 0) * 0.25) : 0;
  const partnerLabel = cleanReseller
    ? `${cleanReseller} (25% Commission = ${formatAudFromCents(commissionCents)})`
    : 'DIRECT (100% Net)';

  const payload = {
    refCode: `AQ-${paymentId || Date.now()}`,
    name: clientName || email || 'AutoQuote AU Paid Client',
    email: email || 'billing@digitalworldau.com',
    phone: 'Stripe Verified',
    scopes: `AutoQuote AU — PAID ${tier} (${formatAudFromCents(amountAudCents)} AUD)`,
    currency: 'AUD',
    budget: `${formatAudFromCents(amountAudCents)} PAID`,
    pageUrl: 'https://autoquoteservice.com.au/',
    message: [
      `STRIPE AUD PAYMENT CONFIRMED ON AUTOQUOTE AU!`,
      `• Payment ID: ${paymentId}`,
      `• Plan Tier: ${tier} (${stacked ? '+30 Days Renewal Stacked' : 'New 30-Day License'})`,
      `• Amount Paid: ${formatAudFromCents(amountAudCents)} AUD`,
      `• Client: ${clientName || '—'} (${email || '—'})`,
      `• Issued License ID: ${licenseId}`,
      `• Partner Attribution: ${partnerLabel}`,
    ].join('\n'),
  };

  fetch(LEADS_WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://digitalworldau.com',
    },
    body: JSON.stringify(payload),
  }).catch((err) => {
    console.warn('[AutoQuote Notify] Paid webhook warning:', err?.message || err);
  });
}

export function notifyPartnerFeedback({
  id,
  tier = '',
  licenseId = '',
  clientName = '',
  email = '',
  resellerCode = '',
  rating = 0,
  verdict = 'needs_tweaks',
  missingFeatures = '',
  message = '',
}) {
  if (isTestRunner()) return;
  const verdictLabel =
    verdict === 'ready'
      ? 'READY FOR REAL CLIENTS'
      : verdict === 'not_ready'
        ? 'NOT READY'
        : 'NEEDS TWEAKS';
  const payload = {
    refCode: `AQ-FB-${id || Date.now()}`,
    name: clientName || email || 'AutoQuote AU Partner',
    email: email || 'feedback@autoquoteservice.com.au',
    phone: `${rating || 0}/5 ★`,
    scopes: `AutoQuote AU — Partner Pilot Feedback [${tier || 'PILOT'}] · ${verdictLabel}`,
    currency: 'AUD',
    budget: `Rating: ${rating || 0}/5 · ${verdictLabel}`,
    pageUrl: 'https://autoquoteservice.com.au/',
    message: [
      `PARTNER PILOT FEEDBACK RECEIVED:`,
      `• Client / Partner: ${clientName || '—'} (${email || '—'})`,
      `• License: ${licenseId || '—'} (${tier || '—'})`,
      `• Partner Code: ${resellerCode || '—'}`,
      `• Rating: ${rating || 0} / 5`,
      `• Verdict: ${verdictLabel}`,
      `• Missing / Requested Features: ${missingFeatures || '—'}`,
      ``,
      `Feedback Notes:`,
      message || '(no extra notes)',
    ].join('\n'),
  };

  fetch(LEADS_WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://digitalworldau.com',
    },
    body: JSON.stringify(payload),
  }).catch((err) => {
    console.warn('[AutoQuote Notify] Feedback webhook warning:', err?.message || err);
  });
}
