<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import {
    createBlankEstimate,
    createDemoEstimate107,
    DEFAULT_WORKSHOP_PROFILE,
  } from '../data/demoEstimate107';
  import {
    clearAllAuthStorage,
    consumeFeatureWithServer,
    fetchAuthMe,
    fetchWorkspaceSync,
    formatRemainingCountdown,
    getFeatureAccess,
    getStoredLicenseKey,
    getStoredSessionToken,
    pushWorkspaceSync,
    setStoredLicenseKey,
    submitPartnerFeedbackWithServer,
    verifyLicenseWithServer,
    verifyStripeCheckoutSession,
  } from '../lib/apiClient';
  import type { FeatureUsage, LicenseSession, UserAccount, UserRole } from '../lib/apiClient';
  import { PartsProviderRegistry } from '../lib/providers/providerRegistry';
  import { DEFAULT_REST_CONNECTORS } from '../lib/providers/restApiAdapter';
  import {
    computeNextEstimateNumber,
    loadConnectors,
    loadCsvParts,
    loadEstimates,
    loadWorkshopProfile,
    saveConnectors,
    saveCsvParts,
    saveEstimates,
    saveWorkshopProfile,
  } from '../lib/storage';
  import type {
    CatalogPart,
    Estimate,
    PartSearchResult,
    RestConnectorConfig,
    WorkshopProfile,
  } from '../lib/types';
  import {
    computeEstimateTotals,
    fallbackEngine,
    formatAud,
    loadSmashWasm,
  } from '../lib/wasmEngine';
  import type { SmashWasmEngine } from '../lib/wasmEngine';
  import AqBrandMark from './AqBrandMark.svelte';
  import AqAssistantWidget from './AqAssistantWidget.svelte';
  import AdminPanel from './AdminPanel.svelte';
  import BillingPanel from './BillingPanel.svelte';
  import DamagePhotosPanel from './DamagePhotosPanel.svelte';
  import EstimateEditor from './EstimateEditor.svelte';
  import EstimatePrintSheet from './EstimatePrintSheet.svelte';
  import IntegrationsPanel from './IntegrationsPanel.svelte';
  import LegalComplianceModal from './LegalComplianceModal.svelte';
  import LandingHome from './LandingHome.svelte';
  import LicenseGate from './LicenseGate.svelte';
  import type { AuthSuccessPayload } from './LicenseGate.svelte';
  import PartsLookupPanel from './PartsLookupPanel.svelte';
  import QuoteAuditorPanel from './QuoteAuditorPanel.svelte';
  import SavedQuotesPanel from './SavedQuotesPanel.svelte';
  import {
    buildDmsScheduleCsv,
    buildMyobInvoiceCsv,
    buildXeroInvoiceCsv,
    triggerCsvDownload,
  } from '../lib/accountingExport';
  import { trackAutoQuoteEvent } from '../lib/analytics';

  type TabId =
    | 'editor'
    | 'auditor'
    | 'parts'
    | 'photos'
    | 'history'
    | 'integrations'
    | 'print'
    | 'billing'
    | 'admin';

  let authChecking = $state(false);
  let showAuthGate = $state(false);
  let authGateTab = $state<'trial' | 'key' | 'buy' | 'login'>('trial');
  let authPrefillValue = $state('');
  let landingRefCode = $state('');
  let licenseSession = $state<LicenseSession | null>(null);
  let currentUser = $state<UserAccount | null>(null);
  let currentRole = $state<UserRole>('USER');
  let licenseError = $state('');
  let remainingSeconds = $state(0);
  let countdownTimer: ReturnType<typeof setInterval> | null = null;
  let recheckTimer: ReturnType<typeof setInterval> | null = null;
  let cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;
  let cloudSyncStatus = $state<'idle' | 'syncing' | 'synced'>('idle');
  let cloudBootPulled = false;
  let pendingDeletedIds: string[] = [];

  let activeTab = $state<TabId>('editor');
  let printDocMode = $state<'estimate' | 'tax-invoice' | 'court-pack'>('estimate');
  let legalOpen = $state(false);
  let legalSection = $state<'privacy' | 'terms'>('privacy');
  let guideOpenTrigger = $state(0);
  let feedbackOpen = $state(false);
  let fbRating = $state(5);
  let fbVerdict = $state<'ready' | 'needs_tweaks' | 'not_ready'>('ready');
  let fbMissing = $state('');
  let fbMessage = $state('');
  let fbSending = $state(false);

  async function handleSubmitFeedback(e: Event) {
    e.preventDefault();
    fbSending = true;
    try {
      const res = await submitPartnerFeedbackWithServer({
        rating: fbRating,
        verdict: fbVerdict,
        missingFeatures: fbMissing.trim(),
        message: fbMessage.trim(),
      });
      if (res.ok) {
        fbMissing = '';
        fbMessage = '';
        feedbackOpen = false;
        showToast('Thanks mate! Your pilot feedback has been sent straight to the team.');
      } else {
        showToast(res.error || 'Could not send feedback.');
      }
    } finally {
      fbSending = false;
    }
  }
  let engine = $state<SmashWasmEngine>(fallbackEngine);
  let workshop = $state<WorkshopProfile>({ ...DEFAULT_WORKSHOP_PROFILE });
  let estimates = $state<Estimate[]>([createDemoEstimate107()]);
  let activeEstimateId = $state<string>('est-demo-107');
  let csvParts = $state<CatalogPart[]>([]);
  let connectors = $state<RestConnectorConfig[]>(structuredClone(DEFAULT_REST_CONNECTORS));
  let catalogRevision = $state(0);
  let toastMessage = $state('');
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let deferredPwaPrompt = $state<{ prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> } | null>(null);
  let isStandaloneApp = $state(false);
  let installHelpOpen = $state(false);

  function downloadWindowsShortcut() {
    if (typeof window === 'undefined') return;
    const content = [
      '[InternetShortcut]',
      'URL=https://autoquoteservice.com.au/?source=desktop_app',
      'IconFile=https://autoquoteservice.com.au/icon-192.png',
      'IconIndex=0',
    ].join('\r\n');
    const blob = new Blob([content], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'AutoQuote_AU_Desktop_App.url';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Downloaded AutoQuote_AU_Desktop_App.url — move it to your Desktop or pin from Chrome/Edge.');
  }

  async function handleInstallDesktopApp() {
    if (deferredPwaPrompt) {
      try {
        await deferredPwaPrompt.prompt();
        const choice = deferredPwaPrompt.userChoice ? await deferredPwaPrompt.userChoice : null;
        if (choice?.outcome === 'accepted') {
          deferredPwaPrompt = null;
          isStandaloneApp = true;
          installHelpOpen = false;
          showToast('AutoQuote AU Windows Desktop App installed!');
          return;
        }
      } catch {
        // Fallback to modal below
      }
    }
    installHelpOpen = true;
  }

  const registry = new PartsProviderRegistry([], DEFAULT_REST_CONNECTORS, true);

  const activeEstimate = $derived(
    estimates.find((e) => e.id === activeEstimateId) ?? estimates[0]
  );

  const totals = $derived(computeEstimateTotals(activeEstimate, engine));

  const assistantWorkflowState = $derived({
    activeTab,
    estimateNo: activeEstimate.header.estimateNo || '',
    hasVehicle: Boolean(activeEstimate.header.vehicle?.trim()),
    hasVin: Boolean(activeEstimate.header.vin?.trim()),
    hasRego: Boolean(activeEstimate.header.regNo?.trim()),
    partsCount: activeEstimate.parts.length,
    labourCount: activeEstimate.labour.length,
    photosCount: activeEstimate.photos.length,
    savedCount: estimates.length,
    hasWorkshopAbn: Boolean(workshop.abn?.trim()),
    hasWorkshopName: Boolean(workshop.businessName?.trim()),
    printDocMode,
    grandTotalFormatted: formatAud(totals.grandTotalCents),
  });

  const isManagerOrPartner = $derived(
    currentRole === 'SUPERADMIN' || currentRole === 'RESELLER'
  );

  const hasValidLicense = $derived(Boolean(licenseSession?.valid));
  const isWhiteLabelActive = $derived(
    Boolean(
      licenseSession?.valid &&
        ['STARTER', 'PRO', 'TEAM', 'PARTNER_7D', 'ADMIN'].includes(licenseSession.tier)
    )
  );

  function showToast(msg: string) {
    toastMessage = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMessage = '';
    }, 4000);
  }

  function scheduleCloudSync() {
    if (!licenseSession?.valid) return;
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
    cloudSyncStatus = 'syncing';
    cloudSyncTimer = setTimeout(async () => {
      const del = pendingDeletedIds.splice(0, pendingDeletedIds.length);
      const res = await pushWorkspaceSync({
        profile: workshop,
        estimates,
        deletedIds: del,
      });
      cloudSyncStatus = res?.ok ? 'synced' : 'idle';
    }, 900);
  }

  async function pullAndMergeCloudWorkspace() {
    const remote = await fetchWorkspaceSync();
    if (!remote?.ok) return;
    if (remote.profile && typeof remote.profile === 'object') {
      const rp = remote.profile as unknown as WorkshopProfile;
      if (rp.abn || rp.businessName) {
        workshop = { ...workshop, ...rp };
        saveWorkshopProfile(workshop);
      }
    }
    if (Array.isArray(remote.estimates) && remote.estimates.length > 0) {
      const merged = new Map<string, Estimate>();
      for (const loc of estimates) merged.set(loc.id, loc);
      for (const raw of remote.estimates) {
        const rem = raw as unknown as Estimate;
        if (!rem?.id || !rem?.header) continue;
        const cur = merged.get(rem.id);
        if (!cur || String(rem.updatedAt || '') > String(cur.updatedAt || '')) {
          merged.set(rem.id, rem);
        }
      }
      const nextList = Array.from(merged.values()).sort((a, b) =>
        String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      );
      if (nextList.length > 0) {
        estimates = nextList;
        if (!estimates.some((e) => e.id === activeEstimateId)) {
          activeEstimateId = estimates[0].id;
        }
        saveEstimates(estimates);
      }
    }
    cloudSyncStatus = 'synced';
    // Push any newer local quotes up so all devices converge
    await pushWorkspaceSync({ profile: workshop, estimates });
  }

  function persistEstimates() {
    activeEstimate.updatedAt = new Date().toISOString();
    saveEstimates(estimates);
    scheduleCloudSync();
  }

  function handleAddPartToEstimate(part: PartSearchResult, qty: number, markupBps: number) {
    activeEstimate.parts.push({
      id: `prt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      description: part.description,
      partNo: part.partNo,
      supplyType: part.supplyType,
      supplier: part.supplier,
      markupBps,
      qty: Math.max(1, qty),
      unitPriceCents: part.unitPriceCents,
      sourceUrl: part.sourceUrl || '',
    });
    persistEstimates();
    showToast(
      `Added ${part.partNo} (${part.description}) ×${qty} to Estimate #${activeEstimate.header.estimateNo}`
    );
  }

  function handleCreateBlank() {
    const nextNo = computeNextEstimateNumber(estimates);
    const fresh = createBlankEstimate(nextNo);
    estimates = [fresh, ...estimates];
    activeEstimateId = fresh.id;
    saveEstimates(estimates);
    scheduleCloudSync();
    activeTab = 'editor';
    showToast(`Created blank Estimate #${nextNo}`);
  }

  function handleClone(id: string) {
    const source = estimates.find((e) => e.id === id);
    if (!source) return;
    // Clone plain JSON snapshot (Svelte 5 $state Proxy throws DataCloneError in structuredClone!)
    const copy = JSON.parse(JSON.stringify(source)) as Estimate;
    const nextNo = computeNextEstimateNumber(estimates);
    copy.id = `est-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    copy.header.estimateNo = nextNo;
    copy.header.status = 'Draft';
    copy.updatedAt = new Date().toISOString();
    estimates = [copy, ...estimates];
    activeEstimateId = copy.id;
    saveEstimates(estimates);
    scheduleCloudSync();
    activeTab = 'editor';
    showToast(`Cloned Estimate #${source.header.estimateNo} → #${nextNo}`);
  }

  function handleDelete(id: string) {
    if (estimates.length <= 1) return;
    estimates = estimates.filter((e) => e.id !== id);
    if (activeEstimateId === id) {
      activeEstimateId = estimates[0].id;
    }
    pendingDeletedIds.push(id);
    saveEstimates(estimates);
    scheduleCloudSync();
    showToast('Deleted estimate & synced to cloud');
  }

  function handleRestoreDemo107() {
    const demo = createDemoEstimate107();
    const existingIdx = estimates.findIndex((e) => e.id === demo.id);
    if (existingIdx >= 0) {
      estimates[existingIdx] = demo;
    } else {
      estimates = [demo, ...estimates];
    }
    activeEstimateId = demo.id;
    saveEstimates(estimates);
    activeTab = 'editor';
    showToast('Restored reference Estimate #107 (Mitsubishi Outlander — $18,588.72)');
  }

  function handleExportActiveJson() {
    const blob = new Blob([JSON.stringify(activeEstimate, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estimate-${activeEstimate.header.estimateNo || 'draft'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported Estimate #${activeEstimate.header.estimateNo} JSON`);
  }

  async function handleRefreshSession() {
    const stored = getStoredLicenseKey();
    if (!stored) return;
    const check = await verifyLicenseWithServer(stored);
    if (check.valid) {
      startLicenseSession(check, currentUser, currentRole);
    }
  }

  function handleFeatureUsageUpdate(usage: FeatureUsage) {
    if (licenseSession) {
      licenseSession = { ...licenseSession, featureUsage: { ...usage } };
    }
  }

  async function requireXeroTaxInvoiceAccess(): Promise<boolean> {
    const acc = getFeatureAccess(licenseSession, 'xeroTaxInvoice');
    if (acc.unlimited) return true;
    const gate = await consumeFeatureWithServer('xeroTaxInvoice');
    if (gate.featureUsage) handleFeatureUsageUpdate(gate.featureUsage);
    if (!gate.allowed) {
      showToast(gate.message || '1 Free preview used — upgrade to STARTER (A$299/mo) or PRO (A$449/mo) for unlimited ATO Tax Invoices & Xero CSV.');
      activeTab = 'billing';
      return false;
    }
    if (gate.wasFreeTaste) {
      showToast('Using your 1 FREE preview of ATO Tax Invoice / Xero CSV (unlimited on STARTER & PRO).');
    }
    return true;
  }

  async function handleExportXeroCsv() {
    if (!(await requireXeroTaxInvoiceAccess())) return;
    const csv = buildXeroInvoiceCsv(activeEstimate, totals, workshop);
    triggerCsvDownload(`xero-invoice-${activeEstimate.header.estimateNo || 'draft'}.csv`, csv);
    showToast(`Exported Xero Australia Sales Invoice CSV (#${activeEstimate.header.estimateNo})`);
  }

  async function handleExportMyobCsv() {
    if (!(await requireXeroTaxInvoiceAccess())) return;
    const csv = buildMyobInvoiceCsv(activeEstimate, totals, workshop);
    triggerCsvDownload(`myob-invoice-${activeEstimate.header.estimateNo || 'draft'}.csv`, csv);
    showToast(`Exported MYOB Australia Tax Invoice CSV (#${activeEstimate.header.estimateNo})`);
  }

  function handleExportDmsCsv() {
    const csv = buildDmsScheduleCsv(activeEstimate, totals);
    triggerCsvDownload(`dms-schedule-${activeEstimate.header.estimateNo || 'draft'}.csv`, csv);
    showToast(`Exported Universal DMS / iBodyshop Schedule CSV (#${activeEstimate.header.estimateNo})`);
  }

  async function handleSwitchToTaxInvoice() {
    if (!(await requireXeroTaxInvoiceAccess())) return;
    printDocMode = 'tax-invoice';
  }

  function handleImportParsedEstimate(est: Estimate) {
    estimates = [est, ...estimates];
    activeEstimateId = est.id;
    saveEstimates(estimates);
    activeTab = 'editor';
    showToast(`Imported PDF Estimate #${est.header.estimateNo} (${est.parts.length} parts) into Editor`);
  }

  function handleExportAllJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      workshop,
      estimates,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `autoquote-au-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${estimates.length} estimates + workshop profile`);
  }

  function handleImportJson(text: string) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (Array.isArray(parsed.estimates) && parsed.estimates.length > 0) {
        estimates = parsed.estimates as Estimate[];
        activeEstimateId = estimates[0].id;
        saveEstimates(estimates);
        if (parsed.workshop && typeof parsed.workshop === 'object') {
          workshop = { ...DEFAULT_WORKSHOP_PROFILE, ...(parsed.workshop as Partial<WorkshopProfile>) };
          saveWorkshopProfile(workshop);
        }
        showToast(`Imported backup (${estimates.length} estimates)`);
      } else if (parsed.header && Array.isArray(parsed.parts)) {
        const single = parsed as unknown as Estimate;
        single.id = `est-imp-${Date.now()}`;
        estimates = [single, ...estimates];
        activeEstimateId = single.id;
        saveEstimates(estimates);
        showToast(`Imported single Estimate #${single.header.estimateNo}`);
      } else {
        showToast('Unrecognized JSON format.');
      }
    } catch {
      showToast('Invalid JSON file.');
    }
  }

  function handleSaveWorkshop(profile: WorkshopProfile) {
    workshop = { ...profile };
    saveWorkshopProfile(workshop);
    scheduleCloudSync();
  }

  function handleUpdateCsvParts(nextParts: CatalogPart[]) {
    csvParts = nextParts;
    saveCsvParts(csvParts);
    registry.rebuild(csvParts, connectors, true);
    catalogRevision++;
  }

  function handleUpdateConnectors(nextConfigs: RestConnectorConfig[]) {
    connectors = [...nextConfigs];
    saveConnectors(connectors);
    registry.rebuild(csvParts, connectors, true);
    catalogRevision++;
  }

  function triggerPrintPdf() {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  function stopLicenseTimers() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    if (recheckTimer) {
      clearInterval(recheckTimer);
      recheckTimer = null;
    }
  }

  function openAuthGate(
    tab: 'trial' | 'key' | 'buy' | 'login',
    _planTier?: string,
    prefillValue?: string
  ) {
    authGateTab = tab;
    authPrefillValue = prefillValue || '';
    licenseError = '';
    showAuthGate = true;
  }

  function lockPlatform(reason = '') {
    stopLicenseTimers();
    clearAllAuthStorage();
    licenseSession = null;
    currentUser = null;
    currentRole = 'USER';
    licenseError = reason;
    cloudBootPulled = false;
    cloudSyncStatus = 'idle';
    authGateTab = 'key';
    showAuthGate = true;
  }

  function startLicenseSession(
    session: LicenseSession,
    user: UserAccount | null = currentUser,
    role: UserRole = currentRole
  ) {
    licenseSession = session;
    currentUser = user;
    currentRole =
      role === 'SUPERADMIN' || session.tier === 'ADMIN'
        ? 'SUPERADMIN'
        : role || user?.role || 'USER';
    licenseError = '';
    remainingSeconds = Math.max(0, Number(session.remainingSeconds || 0));
    stopLicenseTimers();

    if (!session.valid) {
      if (currentRole === 'USER') {
        activeTab = 'billing';
      }
      return;
    }

    if (!cloudBootPulled) {
      cloudBootPulled = true;
      void pullAndMergeCloudWorkspace();
    }

    countdownTimer = setInterval(() => {
      if (remainingSeconds > 0) {
        remainingSeconds -= 1;
      } else if (currentUser) {
        // Signed-in account stays in Billing tab so they can immediately upgrade via Stripe
        licenseSession = {
          ...(licenseSession || session),
          valid: false,
          code: 'LICENSE_EXPIRED',
          remainingSeconds: 0,
        };
        activeTab = 'billing';
        stopLicenseTimers();
        showToast('Your preview license expired. Select a monthly AUD plan in Billing to continue.');
      } else {
        lockPlatform('Your preview license has expired. Activate a 30-day plan or contact Auto Quote Service Melbourne Desk.');
      }
    }, 1000);

    recheckTimer = setInterval(async () => {
      const storedKey = getStoredLicenseKey();
      if (!storedKey) {
        if (!getStoredSessionToken()) {
          lockPlatform('Session ended. Please sign in or enter your license key.');
        }
        return;
      }
      const check = await verifyLicenseWithServer(storedKey);
      if (!check.valid) {
        if (currentUser) {
          licenseSession = check;
          remainingSeconds = 0;
          if (!isManagerOrPartner) activeTab = 'billing';
        } else {
          lockPlatform(check.message || 'License is no longer valid.');
        }
      } else {
        licenseSession = check;
        remainingSeconds = Math.max(0, Number(check.remainingSeconds || 0));
      }
    }, 30_000);
  }

  function handleAuthenticated(payload: AuthSuccessPayload) {
    const resolvedRole: UserRole =
      payload.role ||
      payload.user?.role ||
      (payload.session.tier === 'ADMIN' ? 'SUPERADMIN' : 'USER');

    startLicenseSession(payload.session, payload.user || null, resolvedRole);
    catalogRevision++;
    void pullAndMergeCloudWorkspace();

    if (!payload.session.valid && resolvedRole === 'USER') {
      activeTab = 'billing';
      showToast('Account signed in — activate a monthly AUD plan below to unlock lookups.');
    } else {
      showToast(
        `Welcome, ${payload.user?.fullName || payload.session.client || 'Assessor'} (${payload.session.tier || resolvedRole})`
      );
    }
  }

  onDestroy(() => {
    stopLicenseTimers();
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
  });

  onMount(async () => {
    workshop = loadWorkshopProfile();
    const loadedEstimates = loadEstimates();
    estimates = loadedEstimates;
    activeEstimateId = loadedEstimates[0].id;
    csvParts = loadCsvParts();
    connectors = loadConnectors();
    registry.rebuild(csvParts, connectors, true);
    catalogRevision++;

    engine = await loadSmashWasm();

    // 1. Register Desktop PWA Service Worker, capture install prompt & persist ?ref= partner attribution
    if (typeof window !== 'undefined') {
      isStandaloneApp =
        Boolean((window as unknown as Record<string, unknown>).__AUTOQUOTE_DESKTOP__) ||
        Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches);

      window.addEventListener('beforeinstallprompt', (evt: Event) => {
        evt.preventDefault();
        deferredPwaPrompt = evt as unknown as {
          prompt: () => Promise<void>;
          userChoice?: Promise<{ outcome: string }>;
        };
      });

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }

      const DEMO_REF_CODES = new Set(['MELBOURNE', 'YOURCODE', 'EXAMPLE', 'DEMO', 'SAMPLE', 'PARTNER', 'DIRECT']);
      const params = new URLSearchParams(window.location.search);
      const rawIncomingRef = (params.get('ref') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const incomingRef = DEMO_REF_CODES.has(rawIncomingRef) ? '' : rawIncomingRef;
      if (incomingRef) {
        try {
          window.localStorage.setItem('aq_partner_ref', incomingRef);
        } catch {}
        landingRefCode = incomingRef;
      } else {
        try {
          const rawSavedRef = (window.localStorage.getItem('aq_partner_ref') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
          const savedRef = DEMO_REF_CODES.has(rawSavedRef) ? '' : rawSavedRef;
          if (savedRef) landingRefCode = savedRef;
          else if (rawSavedRef) window.localStorage.removeItem('aq_partner_ref');
        } catch {}
      }

      // Check for Stripe Checkout return (?checkout=success&session_id=cs_...)
      const checkoutStatus = params.get('checkout');
      const stripeSessionId = params.get('session_id');

      if (checkoutStatus === 'success' && stripeSessionId) {
        authChecking = true;
        window.history.replaceState({}, '', window.location.pathname);
        try {
          const fulfillment = await verifyStripeCheckoutSession(stripeSessionId);
          if (fulfillment.paid && fulfillment.licenseKey) {
            setStoredLicenseKey(fulfillment.licenseKey);
            trackAutoQuoteEvent('autoquote_paid_purchase', {
              tier: fulfillment.tier || 'STARTER',
              licenseId: fulfillment.licenseId || '',
            });
            const me = await fetchAuthMe();
            const check = await verifyLicenseWithServer(fulfillment.licenseKey);
            if (check.valid) {
              startLicenseSession(
                check,
                me.user || check.user || null,
                me.role || check.role || 'USER'
              );
              activeTab = 'billing';
              showToast(
                fulfillment.stacked
                  ? `Payment confirmed! Stacked +${fulfillment.addedDays || 30} days onto your ${fulfillment.tier} key (Total balance: ${fulfillment.remainingDays} days).`
                  : `Payment confirmed! New ${fulfillment.tier} key (${fulfillment.licenseId}) activated for 30 days & saved on this PC.`
              );
              authChecking = false;
              return;
            }
          }
        } catch {
          showToast('Payment received — verifying your new license key.');
        }
      } else if (checkoutStatus === 'cancelled') {
        window.history.replaceState({}, '', window.location.pathname);
        activeTab = 'billing';
      }
    }

    // 2. Restore session via X-AutoQuote-Session or stored X-AutoQuote-License
    const existingSession = getStoredSessionToken();
    const existingKey = getStoredLicenseKey();

    if (existingSession || existingKey) {
      authChecking = true;
      const me = await fetchAuthMe();
      if (me.license?.valid) {
        startLicenseSession(me.license, me.user, me.role);
      } else if (me.user) {
        // Valid logged-in user whose trial expired -> open Billing so they can upgrade
        startLicenseSession(
          me.license || {
            valid: false,
            code: 'LICENSE_EXPIRED',
            tier: 'TRIAL',
            client: me.user.fullName,
            remainingSeconds: 0,
          },
          me.user,
          me.role
        );
      } else if (existingKey) {
        const check = await verifyLicenseWithServer(existingKey);
        if (check.valid) {
          startLicenseSession(
            check,
            check.user || null,
            check.role || (check.tier === 'ADMIN' ? 'SUPERADMIN' : 'USER')
          );
        } else {
          clearAllAuthStorage();
          licenseError = check.message || '';
        }
      } else {
        clearAllAuthStorage();
      }
    }

    // Allow ?tab=photos|auditor|... deep link once authenticated cleanly
    if (typeof window !== 'undefined' && hasValidLicense) {
      const requestedTab = new URLSearchParams(window.location.search).get('tab') as TabId | null;
      const validTabs: TabId[] = [
        'editor',
        'auditor',
        'parts',
        'photos',
        'history',
        'integrations',
        'print',
        'billing',
        'admin',
      ];
      if (requestedTab && validTabs.includes(requestedTab)) {
        activeTab = requestedTab;
      }
    }

    if (typeof window !== 'undefined' && !licenseSession) {
      const params = new URLSearchParams(window.location.search);
      const pathname = window.location.pathname.toLowerCase();
      const DEMO_REF_CODES_2 = new Set(['MELBOURNE', 'YOURCODE', 'EXAMPLE', 'DEMO', 'SAMPLE', 'PARTNER', 'DIRECT']);
      const rawUrlRef = (params.get('ref') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (rawUrlRef && !DEMO_REF_CODES_2.has(rawUrlRef)) landingRefCode = rawUrlRef;
      const isDesktopShell = Boolean(
        (window as unknown as Record<string, unknown>).__AUTOQUOTE_DESKTOP__
      );
      const urlKey = params.get('key') || '';
      const urlMode = params.get('mode') || '';
      const urlPlan = params.get('plan') || '';

      if (urlKey.startsWith('AQAU-')) {
        showAuthGate = true;
        authGateTab = 'key';
      } else if (urlMode === 'trial') {
        showAuthGate = true;
        authGateTab = 'trial';
      } else if (urlMode === 'login' || pathname === '/login' || pathname === '/login/') {
        showAuthGate = true;
        authGateTab = 'login';
      } else if (urlMode === 'buy' || Boolean(urlPlan)) {
        showAuthGate = true;
        authGateTab = 'buy';
      } else if (urlMode === 'key' || isDesktopShell || Boolean(licenseError)) {
        showAuthGate = true;
        authGateTab = 'key';
      } else {
        showAuthGate = false;
      }
    }

    authChecking = false;
  });

  const pdfAuditorAccess = $derived(getFeatureAccess(licenseSession, 'pdfAuditor'));

  const WORKFLOW_NAV_ITEMS: Array<{
    id: TabId;
    label: string;
    count?: () => number;
    tag?: () => string;
  }> = [
    { id: 'editor', label: '1. Vehicle & Estimate' },
    {
      id: 'auditor',
      label: '2. Insurer Offer & Proof',
      tag: () =>
        pdfAuditorAccess.unlimited
          ? ''
          : pdfAuditorAccess.remaining > 0
            ? '1 FREE'
            : 'PRO',
    },
    { id: 'parts', label: '3. OEM Parts Lookup', count: () => activeEstimate.parts.length },
    { id: 'photos', label: '4. Photos & Auto-Quote', count: () => activeEstimate.photos.length },
    { id: 'print', label: '5. A4 Estimate / Court Pack' },
    { id: 'history', label: '6. Saved Quotes Archive', count: () => estimates.length },
  ];

  const SETTINGS_NAV_ITEMS = $derived(
    isManagerOrPartner
      ? [
          { id: 'integrations' as TabId, label: 'Workshop ABN, APIs & CSV' },
          { id: 'billing' as TabId, label: 'Plans & Billing (AUD)' },
          {
            id: 'admin' as TabId,
            label: currentRole === 'SUPERADMIN' ? 'Manager Console' : 'Partner Portal',
          },
        ]
      : [
          { id: 'integrations' as TabId, label: 'Workshop ABN, APIs & CSV' },
          { id: 'billing' as TabId, label: 'Plans & Billing (AUD)' },
        ]
  );
</script>

{#if authChecking}
  <div style="min-height:100vh;display:grid;place-items:center;background:#06080c;color:#cbd5e1;font-family:Inter,sans-serif;">
    <div style="text-align:center;">
      <div style="font-weight:800;font-size:1.1rem;color:#f8fafc;margin-bottom:0.4rem;">AutoQuote AU</div>
      <div style="font-size:0.84rem;color:#94a3b8;">Securing workshop session...</div>
    </div>
  </div>
{:else if !licenseSession}
  <LandingHome
    resellerCode={landingRefCode}
    onOpenAuth={openAuthGate}
    onInstallDesktopApp={handleInstallDesktopApp}
  />
  <LicenseGate
    open={showAuthGate}
    initialError={licenseError}
    initialTab={authGateTab}
    initialRefCode={landingRefCode}
    initialPrefill={authPrefillValue}
    onBackToHome={() => {
      showAuthGate = false;
      authPrefillValue = '';
      licenseError = '';
    }}
    onAuthenticated={handleAuthenticated}
  />
{:else}
<div class="app-shell">
  <!-- Left Navigation Rail -->
  <aside class="app-rail no-print" aria-label="Primary Navigation">
    <div class="rail-brand">
      <AqBrandMark size={28} subtitle="autoquoteservice.com.au" />
    </div>

    <nav class="rail-nav">
      <div class="rail-section-label">Assessor Workflow (1 → 6)</div>
      {#each WORKFLOW_NAV_ITEMS as item (item.id)}
        <button
          type="button"
          class="rail-nav__btn"
          class:rail-nav__btn--active={activeTab === item.id}
          onclick={() => (activeTab = item.id)}
        >
          <span>{item.label}</span>
          {#if item.tag && item.tag()}
            <span class="rail-nav__badge" style="background:rgba(185,28,28,0.85);color:#fff;">{item.tag()}</span>
          {:else if item.count}
            <span class="rail-nav__badge">{item.count()}</span>
          {/if}
        </button>
      {/each}

      <div class="rail-section-label" style="margin-top:0.55rem;">Settings &amp; Account</div>
      {#each SETTINGS_NAV_ITEMS as item (item.id)}
        <button
          type="button"
          class="rail-nav__btn"
          class:rail-nav__btn--active={activeTab === item.id}
          onclick={() => (activeTab = item.id)}
        >
          <span>{item.label}</span>
        </button>
      {/each}
    </nav>

    <div class="rail-summary">
      <div class="rail-summary__label">Active Estimate #{activeEstimate.header.estimateNo || 'NEW'}</div>
      <div class="rail-summary__row">
        <span>Labour</span>
        <span class="rail-summary__mono">{formatAud(totals.totalLabourCents)}</span>
      </div>
      <div class="rail-summary__row">
        <span>Parts + M/Up</span>
        <span class="rail-summary__mono">{formatAud(totals.partsWithMarkupCents)}</span>
      </div>
      <div class="rail-summary__row">
        <span>Other</span>
        <span class="rail-summary__mono">{formatAud(totals.otherCents)}</span>
      </div>
      <div class="rail-summary__row">
        <span>GST (10%)</span>
        <span class="rail-summary__mono">{formatAud(totals.gstCents)}</span>
      </div>
      <div class="rail-summary__total">
        <span>Grand Total</span>
        <span class="rail-summary__mono">{formatAud(totals.grandTotalCents)}</span>
      </div>
    </div>

    <div class="rail-engine-pill" title="Integer-cent AUD financial, ATO ABN & VIN verification kernel">
      <span class="rail-engine-pill__dot"></span>
      <span>{engine.isWasmActive ? 'Rust/Wasm AU Kernel Active' : 'Deterministic AU Kernel Ready'}</span>
    </div>

    <div class="rail-legal">
      <button
        type="button"
        class="rail-legal__link"
        onclick={() => {
          legalSection = 'privacy';
          legalOpen = true;
        }}
      >
        Privacy (APPs)
      </button>
      <span>·</span>
      <button
        type="button"
        class="rail-legal__link"
        onclick={() => {
          legalSection = 'terms';
          legalOpen = true;
        }}
      >
        Terms &amp; ACL
      </button>
    </div>
  </aside>

  <!-- Main Workspace -->
  <div class="app-main">
    <header class="sticky-bar no-print">
      <div style="display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">
        <h1 style="font-size:1.05rem;">
          Estimate <span style="color:#b91c1c;">#{activeEstimate.header.estimateNo || 'NEW'}</span>
        </h1>
        <span style="color:#64748b;font-size:0.84rem;font-weight:500;">
          {activeEstimate.header.vehicle || 'No vehicle selected'}
        </span>
        {#if activeEstimate.header.regNo}
          <span class="pill--stock">{activeEstimate.header.regNo}</span>
        {/if}
      </div>

      <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
        <button
          type="button"
          class={hasValidLicense ? (licenseSession.tier === 'ADMIN' ? 'pill--emerald' : 'pill--aftermarket') : 'pill--crimson'}
          style="cursor:pointer;"
          title={`Licensed to ${licenseSession.client || currentUser?.fullName || 'Client'} (${licenseSession.id || 'N/A'}) — click to view Plans & Billing`}
          onclick={() => (activeTab = 'billing')}
        >
          {#if hasValidLicense}
            {licenseSession.tier}: {formatRemainingCountdown(remainingSeconds)} left{#if licenseSession.weeklyLimit && licenseSession.weeklyLimit > 0} · {licenseSession.weeklyRemaining ?? licenseSession.weeklyLimit}/{licenseSession.weeklyLimit} wk{/if}
          {:else}
            {licenseSession.tier || 'TRIAL'} EXPIRED · Upgrade
          {/if}
        </button>

        <button
          type="button"
          class="btn btn--sm"
          title="Open the interactive step-by-step AI guide from start to final PDF"
          onclick={() => (guideOpenTrigger += 1)}
        >
          ? Step Guide
        </button>

        <button
          type="button"
          class={licenseSession.tier === 'PARTNER_7D' ? 'btn btn--sm btn--teal' : 'btn btn--sm'}
          title="Send direct pilot feedback, missing features or bug notes to the AutoQuote AU team"
          onclick={() => (feedbackOpen = true)}
        >
          {licenseSession.tier === 'PARTNER_7D' ? '★ Pilot Feedback' : 'Feedback'}
        </button>

        {#if isManagerOrPartner}
          <button
            class="btn btn--sm btn--teal"
            type="button"
            onclick={() => (activeTab = 'admin')}
          >
            {currentRole === 'SUPERADMIN' ? 'Manager Console' : 'Partner Portal'}
          </button>
        {/if}

        {#if !isStandaloneApp}
          <button
            class="btn btn--sm"
            type="button"
            title="Install AutoQuote AU as a standalone Windows Desktop app on this workshop PC"
            onclick={handleInstallDesktopApp}
          >
            ⬇ Desktop App
          </button>
        {/if}

        {#if cloudSyncStatus !== 'idle'}
          <span
            class="pill--emerald"
            style="font-size:0.72rem;padding:0.2rem 0.55rem;"
            title="Saved quotes and Workshop ABN automatically synced across your devices"
          >
            {cloudSyncStatus === 'syncing' ? '☁ Syncing...' : '☁ Cloud Synced'}
          </span>
        {/if}

        <button class="btn btn--sm" type="button" onclick={handleCreateBlank}>
          + New Quote
        </button>
        <button class="btn btn--sm" type="button" onclick={handleExportXeroCsv}>
          Xero CSV
        </button>
        <button class="btn btn--sm" type="button" onclick={handleExportMyobCsv}>
          MYOB CSV
        </button>
        <button class="btn btn--sm" type="button" onclick={handleExportDmsCsv}>
          DMS CSV
        </button>
        <button class="btn btn--sm" type="button" onclick={handleExportActiveJson}>
          Export JSON
        </button>
        <button class="btn btn--sm btn--primary" type="button" onclick={triggerPrintPdf}>
          Print / Save PDF
        </button>
        <button
          class="btn btn--sm btn--danger"
          type="button"
          onclick={() => lockPlatform('Signed out. Sign in or enter a license key to unlock.')}
        >
          Sign Out
        </button>
      </div>
    </header>

    <main class="workspace-body">
      <div class="no-print" style="display:flex;flex-direction:column;gap:1.15rem;">
        {#if !hasValidLicense && activeTab !== 'billing' && activeTab !== 'admin'}
          <div class="card">
            <div class="card__body" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
              <div>
                <strong style="color:#b91c1c;">Your license has expired.</strong>
                <div style="font-size:0.84rem;color:#475569;">
                  Upgrade to Starter (A$299/mo), Pro (A$449/mo), or Team (A$799/mo) to immediately restore live Australian OEM parts lookups.
                </div>
              </div>
              <button type="button" class="btn btn--primary" onclick={() => (activeTab = 'billing')}>
                Open Plans &amp; Billing
              </button>
            </div>
          </div>
        {/if}

        {#if activeTab === 'editor'}
          <EstimateEditor
            estimate={activeEstimate}
            {workshop}
            {totals}
            {engine}
            {licenseSession}
            onFeatureUsageUpdate={handleFeatureUsageUpdate}
            onOpenBilling={() => (activeTab = 'billing')}
            onMutate={persistEstimates}
            onOpenPartsLookup={() => (activeTab = 'parts')}
            onToast={showToast}
          />
        {:else if activeTab === 'auditor'}
          <QuoteAuditorPanel
            {activeEstimate}
            {workshop}
            {engine}
            {licenseSession}
            onFeatureUsageUpdate={handleFeatureUsageUpdate}
            onOpenBilling={() => (activeTab = 'billing')}
            onImportParsedEstimate={handleImportParsedEstimate}
            onToast={showToast}
          />
        {:else if activeTab === 'parts'}
          <PartsLookupPanel
            {registry}
            {activeEstimate}
            {workshop}
            {catalogRevision}
            onAddPartToEstimate={handleAddPartToEstimate}
            onOpenIntegrations={() => (activeTab = 'integrations')}
          />
        {:else if activeTab === 'photos'}
          <DamagePhotosPanel
            estimate={activeEstimate}
            {workshop}
            {engine}
            onMutate={persistEstimates}
            onGeneratedQuote={() => (activeTab = 'editor')}
            onToast={showToast}
          />
        {:else if activeTab === 'history'}
          <SavedQuotesPanel
            {estimates}
            {activeEstimateId}
            {engine}
            onSelect={(id) => {
              activeEstimateId = id;
              activeTab = 'editor';
            }}
            onCreateBlank={handleCreateBlank}
            onClone={handleClone}
            onDelete={handleDelete}
            onRestoreDemo107={handleRestoreDemo107}
            onExportAllJson={handleExportAllJson}
            onImportJson={handleImportJson}
          />
        {:else if activeTab === 'integrations'}
          <IntegrationsPanel
            {workshop}
            {csvParts}
            {connectors}
            {engine}
            {licenseSession}
            onOpenBilling={() => (activeTab = 'billing')}
            onSaveWorkshop={handleSaveWorkshop}
            onUpdateCsvParts={handleUpdateCsvParts}
            onUpdateConnectors={handleUpdateConnectors}
            onToast={showToast}
          />
        {:else if activeTab === 'print'}
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
            <div>
              <h2 style="font-size:1rem;">
                Step 5 — A4 {printDocMode === 'tax-invoice' ? 'ATO Tax Invoice' : 'Australian Smash Repairs Estimate'} Preview
              </h2>
              <small style="color:#64748b;">
                Switch between <strong>Repair Estimate</strong> and <strong>ATO Tax Invoice</strong>, then print/save A4 PDF or export Xero CSV.
              </small>
            </div>
            <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
              <button
                type="button"
                class={printDocMode === 'estimate' ? 'btn btn--sm btn--teal' : 'btn btn--sm'}
                onclick={() => (printDocMode = 'estimate')}
              >
                Repair Estimate
              </button>
              <button
                type="button"
                class={printDocMode === 'tax-invoice' ? 'btn btn--sm btn--teal' : 'btn btn--sm'}
                onclick={handleSwitchToTaxInvoice}
              >
                ATO Tax Invoice
              </button>
              <button
                type="button"
                class={printDocMode === 'court-pack' ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
                onclick={() => (printDocMode = 'court-pack')}
              >
                Court / Letter of Demand Pack
              </button>
              <button class="btn btn--sm" type="button" onclick={handleExportXeroCsv}>
                Xero CSV
              </button>
              <button class="btn btn--sm" type="button" onclick={handleExportMyobCsv}>
                MYOB CSV
              </button>
              <button class="btn btn--sm" type="button" onclick={handleExportDmsCsv}>
                DMS CSV
              </button>
              <button class="btn btn--primary" type="button" onclick={triggerPrintPdf}>
                Print / Save PDF Now
              </button>
            </div>
          </div>
          <EstimatePrintSheet
            estimate={activeEstimate}
            {workshop}
            {totals}
            {engine}
            docMode={printDocMode}
            whiteLabelEnabled={isWhiteLabelActive}
          />
        {:else if activeTab === 'billing'}
          <BillingPanel
            {licenseSession}
            {remainingSeconds}
            user={currentUser}
            role={currentRole}
            onRefreshSession={handleRefreshSession}
            onToast={showToast}
          />
        {:else if activeTab === 'admin' && isManagerOrPartner}
          <AdminPanel onToast={showToast} />
        {/if}
      </div>

      <!-- Dedicated print-only sheet so Print / Save PDF ALWAYS renders cleanly from ANY tab (including Step 5!) -->
      <div class="print-only-sheet">
        <EstimatePrintSheet
          estimate={activeEstimate}
          {workshop}
          {totals}
          {engine}
          docMode={printDocMode}
          whiteLabelEnabled={isWhiteLabelActive}
        />
      </div>
    </main>
  </div>
</div>

<LegalComplianceModal
  open={legalOpen}
  initialSection={legalSection}
  onClose={() => (legalOpen = false)}
/>

<AqAssistantWidget
  variant="workbench"
  context="app"
  {activeTab}
  tier={licenseSession?.tier || ''}
  workflowState={assistantWorkflowState}
  openTrigger={guideOpenTrigger}
  onNavigateTab={(t) => (activeTab = t as TabId)}
  onOpenFeedback={() => (feedbackOpen = true)}
/>

{#if feedbackOpen}
  <div
    class="fb-backdrop no-print"
    role="dialog"
    aria-modal="true"
    aria-label="Partner Pilot Feedback"
  >
    <form class="fb-modal" onsubmit={handleSubmitFeedback}>
      <div class="fb-modal__head">
        <div>
          <h3 style="margin:0;font-size:1rem;color:#0f172a;">
            {licenseSession.tier === 'PARTNER_7D' ? '7-Day Partner Pilot Feedback' : 'Send AutoQuote AU Feedback'}
          </h3>
          <small style="color:#64748b;">
            Tell us straight — does this meet real Australian workshop / assessing requirements?
          </small>
        </div>
        <button type="button" class="btn btn--sm" onclick={() => (feedbackOpen = false)}>✕</button>
      </div>

      <div class="fb-field">
        <span class="field__label">Overall Rating</span>
        <div style="display:flex;gap:0.35rem;">
          {#each [1, 2, 3, 4, 5] as star}
            <button
              type="button"
              class={fbRating >= star ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
              onclick={() => (fbRating = star)}
            >
              {star} ★
            </button>
          {/each}
        </div>
      </div>

      <label class="field">
        <span class="field__label">Verdict for Real Jobs</span>
        <select class="field__select" bind:value={fbVerdict}>
          <option value="ready">Ready for real clients &amp; claims</option>
          <option value="needs_tweaks">Almost there — needs a few tweaks</option>
          <option value="not_ready">Not ready — missing critical features</option>
        </select>
      </label>

      <label class="field">
        <span class="field__label">Missing / Needed Features (Optional)</span>
        <input
          class="field__input"
          type="text"
          bind:value={fbMissing}
          placeholder="e.g. NEVDIS Rego lookup, specific make/part number, insurer rule..."
        />
      </label>

      <label class="field">
        <span class="field__label">What worked well / what slowed you down?</span>
        <textarea
          class="field__textarea"
          rows="4"
          bind:value={fbMessage}
          placeholder="Be brutal — let us know which car/PDF you tested and what we should sharpen next."
        ></textarea>
      </label>

      <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
        <button type="button" class="btn btn--sm" onclick={() => (feedbackOpen = false)}>Cancel</button>
        <button type="submit" class="btn btn--sm btn--primary" disabled={fbSending}>
          {fbSending ? 'Sending...' : 'Send Feedback'}
        </button>
      </div>
    </form>
  </div>
{/if}
{/if}

{#if installHelpOpen}
  <div
    class="fb-backdrop no-print"
    role="dialog"
    aria-modal="true"
    aria-label="Install AutoQuote AU Windows Desktop App"
  >
    <div class="fb-modal">
      <div class="fb-modal__head">
        <div>
          <h3 style="margin:0;font-size:1.02rem;color:#0f172a;">Install AutoQuote AU on Windows 10 / 11</h3>
          <small style="color:#64748b;">
            Zero SmartScreen warnings · Always up-to-date · Runs in its own standalone desktop window
          </small>
        </div>
        <button type="button" class="btn btn--sm" onclick={() => (installHelpOpen = false)}>✕</button>
      </div>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:0.85rem;font-size:0.84rem;line-height:1.5;color:#1e293b;">
        <strong style="display:block;margin-bottom:0.35rem;color:#0f172a;">Option 1 — Native Standalone App (Recommended, 2 seconds):</strong>
        <div>1. In <strong>Chrome</strong> or <strong>Microsoft Edge</strong>, click the <strong>Install icon (computer with arrow ↓)</strong> on the right side of the address bar.</div>
        <div>2. Or open browser menu <strong>⋮</strong> → <strong>Cast, save, and share</strong> / <strong>Apps</strong> → <strong>Install AutoQuote AU</strong>.</div>
        <div style="margin-top:0.35rem;color:#0f766e;font-weight:600;">Pins AutoQuote AU directly to your Windows Start Menu, Desktop &amp; Taskbar.</div>
      </div>

      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;justify-content:space-between;align-items:center;">
        <button type="button" class="btn btn--sm btn--teal" onclick={downloadWindowsShortcut}>
          ⬇ Download Desktop Shortcut (.url)
        </button>
        <div style="display:flex;gap:0.45rem;">
          {#if !licenseSession}
            <button
              type="button"
              class="btn btn--sm btn--primary"
              onclick={() => {
                installHelpOpen = false;
                openAuthGate('trial');
              }}
            >
              Launch 14-Day Free Trial →
            </button>
          {/if}
          <button type="button" class="btn btn--sm" onclick={() => (installHelpOpen = false)}>Close</button>
        </div>
      </div>
    </div>
  </div>
{/if}

{#if toastMessage}
  <div class="toast-banner no-print" role="status" aria-live="polite">
    <span>{toastMessage}</span>
  </div>
{/if}

<style lang="scss">
  .rail-section-label {
    font-size: 0.65rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: #64748b;
    padding: 0.15rem 0.5rem 0.2rem;
  }

  .rail-legal {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.7rem;
    color: #64748b;

    &__link {
      background: none;
      border: none;
      padding: 0;
      color: #94a3b8;
      font-size: 0.7rem;
      text-decoration: underline;
      cursor: pointer;

      &:hover {
        color: #f8fafc;
      }
    }
  }

  .print-only-sheet {
    display: none;
  }

  .fb-backdrop {
    position: fixed;
    inset: 0;
    z-index: 900;
    background: rgba(15, 23, 42, 0.62);
    display: grid;
    place-items: center;
    padding: 1rem;
  }

  .fb-modal {
    width: 100%;
    max-width: 500px;
    background: #ffffff;
    color: #0f172a;
    border-radius: 12px;
    padding: 1.25rem;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
    display: flex;
    flex-direction: column;
    gap: 0.85rem;

    &__head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.75rem;
    }
  }

  .fb-field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  @media print {
    .print-only-sheet {
      display: block !important;
    }
  }
</style>
