/**
 * AutoQuote AU — Cross-Domain GTM, Google Ads & Meta Pixel Conversion Helper
 * Pushes structured events to window.dataLayer (GTM-KHPCXK3R), fires Google Ads conversion
 * (AW-18599905732/TGW8CObs6sAdEMSTkKVF), and calls Meta Pixel (fbq) if present.
 */

const GADS_CONVERSION_SEND_TO = 'AW-18599905732/TGW8CObs6sAdEMSTkKVF';

const TIER_PRICE_AUD: Record<string, number> = {
  STARTER: 299,
  PRO: 449,
  TEAM: 799,
};

type WindowAnalytics = Window & {
  dataLayer?: Array<Record<string, unknown>>;
  gtag?: (...args: unknown[]) => void;
  fbq?: (...args: unknown[]) => void;
};

export function trackAutoQuoteEvent(
  eventName:
    | 'autoquote_trial_started'
    | 'autoquote_checkout_started'
    | 'autoquote_paid_purchase'
    | 'autoquote_whatsapp_click',
  params: {
    tier?: string;
    valueAud?: number;
    partnerCode?: string;
    licenseId?: string;
  } = {}
): void {
  if (typeof window === 'undefined') return;
  const win = window as WindowAnalytics;
  const resolvedValue =
    typeof params.valueAud === 'number'
      ? params.valueAud
      : params.tier
        ? TIER_PRICE_AUD[params.tier.toUpperCase()] || 0
        : 0;

  win.dataLayer = win.dataLayer || [];
  win.dataLayer.push({
    event: eventName,
    currency: 'AUD',
    value: resolvedValue,
    plan_tier: params.tier || '',
    partner_code: params.partnerCode || '',
    license_id: params.licenseId || '',
  });

  try {
    if (typeof win.gtag === 'function') {
      if (eventName === 'autoquote_trial_started') {
        win.gtag('event', 'conversion', {
          send_to: GADS_CONVERSION_SEND_TO,
          value: 25,
          currency: 'AUD',
        });
      } else if (eventName === 'autoquote_paid_purchase') {
        win.gtag('event', 'conversion', {
          send_to: GADS_CONVERSION_SEND_TO,
          value: resolvedValue || 299,
          currency: 'AUD',
          transaction_id: params.licenseId || '',
        });
      }
    }
    if (typeof win.fbq === 'function') {
      if (eventName === 'autoquote_trial_started') {
        win.fbq('track', 'StartTrial', { value: 0, currency: 'AUD' });
      } else if (eventName === 'autoquote_checkout_started') {
        win.fbq('track', 'InitiateCheckout', { value: resolvedValue, currency: 'AUD' });
      } else if (eventName === 'autoquote_paid_purchase') {
        win.fbq('track', 'Purchase', { value: resolvedValue || 299, currency: 'AUD' });
      } else if (eventName === 'autoquote_whatsapp_click') {
        win.fbq('track', 'Contact', { content_name: 'Melbourne WhatsApp Desk' });
      }
    }
  } catch {
    // Non-blocking analytics
  }
}
