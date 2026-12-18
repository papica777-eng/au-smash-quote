<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import QRCode from 'qrcode';
  import { AU_INSURER_PROFILES } from '../data/auInsurerRules';
  import { AU_LABOUR_TIMES, AU_VEHICLE_CLASSES, scaleLabourHours } from '../data/auLabourTimes';
  import {
    buildGeneratedClaimLines,
    NOT_AT_FAULT_CLAIM_PACKS,
  } from '../data/notAtFaultPacks';
  import type { ClaimScenarioId } from '../data/notAtFaultPacks';
  import {
    autoGenerateClaimPartsWithServer,
    createYardCaptureSessionWithServer,
    fetchLearningProfileWithServer,
    hasDesktopCandleVision,
    pollYardCaptureWithServer,
    submitAssessorFeedbackWithServer,
  } from '../lib/apiClient';
  import type {
    DamageBoundingBox,
    DamagePhoto,
    DamageZone,
    DetectedDamagedPanel,
    Estimate,
    PanelRepairAction,
    WorkshopProfile,
  } from '../lib/types';
  import {
    aggregatePanelsAcrossPhotos,
    AU_PANEL_CATALOG,
    buildQuoteFromDetectedPanels,
    renderSyntheticCollisionTestCanvas,
    runPolyglotDamageAssessment,
  } from '../lib/visionEngine';
  import { fallbackEngine, formatAud, parseDollarsToCents } from '../lib/wasmEngine';
  import type { SmashWasmEngine } from '../lib/wasmEngine';

  interface Props {
    estimate: Estimate;
    workshop?: WorkshopProfile;
    engine?: SmashWasmEngine;
    onMutate: () => void;
    onGeneratedQuote?: () => void;
    onToast: (msg: string) => void;
  }

  let {
    estimate,
    workshop,
    engine = fallbackEngine,
    onMutate,
    onGeneratedQuote,
    onToast,
  }: Props = $props();

  type OverlayMode = 'boxes' | 'surface-integrity' | 'zig-heatmap' | 'normals' | 'ao-cavity' | 'scharr' | 'original';

  const ZONES: DamageZone[] = [
    'Auto-Detect (AI)',
    'Front',
    'Rear',
    'LH Side',
    'RH Side',
    'Roof / Glass',
    'Underbody / Mechanical',
    'VIN / Compliance',
    'Odometer',
  ];

  const PANEL_ACTIONS: Array<{ label: PanelRepairAction; code: number }> = [
    { label: 'Replace + Paint', code: 3 },
    { label: 'Replace (No Paint)', code: 3 },
    { label: 'Replace & Calibrate ADAS', code: 3 },
    { label: 'Cut & Weld Replace + Align', code: 4 },
    { label: 'Replace (Genuine OEM)', code: 3 },
    { label: 'Replace (Aftermarket)', code: 3 },
    { label: 'Panel Repair + Paint', code: 2 },
    { label: 'Minor Repair / Blend', code: 1 },
    { label: 'Inspect & Aim / Test', code: 1 },
  ];

  let selectedZone = $state<DamageZone>('Auto-Detect (AI)');
  let vehicleClassId = $state<'sedan' | 'suv' | 'ute' | 'prestige'>('suv');
  let selectedInsurerId = $state<'IAG_NRMA' | 'SUNCORP_AAMI' | 'ALLIANZ_AU' | 'YOUI_PRIVATE'>('IAG_NRMA');
  let pabvAudInput = $state('28500');
  let selectedScenario = $state<ClaimScenarioId>('rear-heavy');
  let replaceExisting = $state(false);
  let granularNotAtFault = $state(true);
  let generatingQuote = $state(false);
  let processing = $state(false);
  let rescanning = $state(false);
  let dragOver = $state(false);
  let overlayModeMap = $state<Record<string, OverlayMode>>({});

  // Isolated Per-Workshop AI Self-Learning Telemetry
  let learnedPartsCount = $state(0);
  let learnedPriorsCount = $state(0);

  async function refreshLearningStats() {
    const prof = await fetchLearningProfileWithServer();
    if (prof) {
      learnedPartsCount = prof.privatePartsCount || 0;
      learnedPriorsCount = Object.keys(prof.panelPriors || {}).length;
    }
  }

  onMount(() => {
    void refreshLearningStats();
  });

  // Mobile QR Yard Capture live bridge
  let qrModalOpen = $state(false);
  let qrBusy = $state(false);
  let qrToken = $state('');
  let qrUrl = $state('');
  let qrSvgMarkup = $state('');
  let qrReceivedCount = $state(0);
  let qrPollTimer: ReturnType<typeof setInterval> | null = null;

  function stopQrPolling() {
    if (qrPollTimer) {
      clearInterval(qrPollTimer);
      qrPollTimer = null;
    }
  }

  async function openMobileQrCapture() {
    qrBusy = true;
    try {
      const label = [estimate.header.year, estimate.header.make, estimate.header.model, estimate.header.regNo]
        .filter(Boolean)
        .join(' ') || `Estimate #${estimate.header.estimateNo}`;
      const sess = await createYardCaptureSessionWithServer(label);
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://autoquoteservice.com.au';
      qrToken = sess.token;
      qrUrl = `${origin}${sess.capturePath}`;
      qrSvgMarkup = await QRCode.toString(qrUrl, { type: 'svg', width: 200, margin: 1 });
      qrReceivedCount = 0;
      qrModalOpen = true;
      stopQrPolling();
      qrPollTimer = setInterval(async () => {
        if (!qrToken || !qrModalOpen) return;
        const polled = await pollYardCaptureWithServer(qrToken);
        if (polled.expired) {
          stopQrPolling();
          return;
        }
        if (polled.photos && polled.photos.length > 0) {
          for (const ph of polled.photos) {
            try {
              const canvas = await loadImageToCanvas(ph.dataUrl, 960);
              await scanCanvasAndAttach(canvas, ph.fileName, (ph.zone as DamageZone) || selectedZone, polled.photos.length);
              qrReceivedCount += 1;
            } catch {
              // Skip invalid image
            }
          }
          onMutate();
          onToast(`📱 Received ${polled.photos.length} yard photo(s) from phone — AI Auto-Quote updated!`);
        }
      }, 2200);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not open Mobile QR Capture.');
    } finally {
      qrBusy = false;
    }
  }

  function closeMobileQrCapture() {
    qrModalOpen = false;
    stopQrPolling();
  }

  onDestroy(() => {
    stopQrPolling();
  });

  const desktopClipReady = $derived(hasDesktopCandleVision());

  const insurerProfile = $derived(
    AU_INSURER_PROFILES.find((p) => p.id === selectedInsurerId) || AU_INSURER_PROFILES[0]
  );

  const aggregated = $derived(aggregatePanelsAcrossPhotos(estimate.photos, estimate.header.make));

  const aiQuotePreview = $derived(
    buildQuoteFromDetectedPanels({
      panels: aggregated.panels,
      adasRequired: aggregated.adasRequired,
      jigRequired: aggregated.jigRequired,
      workshop,
      engine,
      granularNotAtFault,
    })
  );

  const pabvCents = $derived(parseDollarsToCents(pabvAudInput));
  const writeoffRatioBps = $derived(
    pabvCents > 0 && aiQuotePreview.estimatedGrandTotalCents > 0
      ? engine.evalWriteoffRatioBps(aiQuotePreview.estimatedGrandTotalCents, pabvCents)
      : 0
  );
  const writeoffStatus = $derived(
    pabvCents > 0 && aiQuotePreview.estimatedGrandTotalCents > 0
      ? engine.evalInsurerWriteoffStatus(
          aiQuotePreview.estimatedGrandTotalCents,
          pabvCents,
          insurerProfile.writeoffThresholdBps
        )
      : 0
  );

  $effect(() => {
    const rearPhotos = estimate.photos.filter((p) => p.zone === 'Rear');
    const frontPhotos = estimate.photos.filter((p) => p.zone === 'Front');
    const sidePhotos = estimate.photos.filter((p) => p.zone === 'LH Side' || p.zone === 'RH Side');

    if (rearPhotos.length > 0) {
      const maxTier = Math.max(0, ...rearPhotos.map((p) => p.pixelAnalysis?.severityTier ?? 2));
      selectedScenario = maxTier >= 2 ? 'rear-heavy' : 'rear-medium';
    } else if (frontPhotos.length > 0) {
      selectedScenario = 'front-heavy';
    } else if (sidePhotos.length > 0) {
      selectedScenario = 'side-quarter';
    }
  });

  function getOverlayMode(photoId: string): OverlayMode {
    return overlayModeMap[photoId] ?? 'boxes';
  }

  function setOverlayMode(photoId: string, mode: OverlayMode) {
    overlayModeMap = { ...overlayModeMap, [photoId]: mode };
  }

  function resolveDisplaySrc(photo: DamagePhoto): string {
    const mode = getOverlayMode(photo.id);
    const pa = photo.pixelAnalysis;
    if (!pa) return photo.dataUrl;
    if (mode === 'surface-integrity' && pa.surfaceIntegrityDataUrl) return pa.surfaceIntegrityDataUrl;
    if (mode === 'zig-heatmap' && pa.zigHeatmapDataUrl) return pa.zigHeatmapDataUrl;
    if (mode === 'normals' && pa.normalMapDataUrl) return pa.normalMapDataUrl;
    if (mode === 'ao-cavity' && pa.aoCavityDataUrl) return pa.aoCavityDataUrl;
    if (mode === 'scharr' && pa.heatmapDataUrl) return pa.heatmapDataUrl;
    return photo.dataUrl;
  }

  function bboxStrokeColor(region: DamageBoundingBox): string {
    if (region.damageTypeCode === 4) return '#38bdf8'; // Shattered glass / lamp -> cyan
    if (region.damageTypeCode === 5 || region.severityBps >= 6800) return '#ef4444'; // Severe crush -> crimson
    if (region.damageTypeCode === 2 || region.severityBps >= 4500) return '#f59e0b'; // Crease / dent -> amber
    return '#14b8a6'; // Light scuff -> teal
  }

  function layoutBboxLabels(regions: DamageBoundingBox[]) {
    const placed: Array<{
      reg: DamageBoundingBox;
      idx: number;
      stroke: string;
      rw: number;
      rh: number;
      lx: number;
      ly: number;
      lw: number;
      text: string;
    }> = [];
    for (let idx = 0; idx < regions.length; idx++) {
      const reg = regions[idx];
      const text = `#${idx + 1} ${reg.damageType} · ${Math.round(reg.severityBps / 100)}%`;
      const lw = Math.min(580, Math.max(200, Math.round(text.length * 12.6 + 24)));
      const lx = Math.max(8, Math.min(1000 - lw - 8, reg.x0));
      let ly = reg.y0 > 46 ? reg.y0 - 34 : Math.min(962, reg.y0 + 8);
      for (let pass = 0; pass < 6; pass++) {
        const hit = placed.find(
          (p) => lx < p.lx + p.lw + 8 && lx + lw + 8 > p.lx && Math.abs(ly - p.ly) < 33
        );
        if (!hit) break;
        ly = hit.ly + 35 <= 964 ? hit.ly + 35 : Math.max(6, hit.ly - 35);
      }
      placed.push({
        reg,
        idx,
        stroke: bboxStrokeColor(reg),
        rw: Math.max(20, reg.x1 - reg.x0),
        rh: Math.max(20, reg.y1 - reg.y0),
        lx,
        ly,
        lw,
        text,
      });
    }
    return placed;
  }

  function handleTogglePanel(code: string, checked: boolean) {
    for (const ph of estimate.photos) {
      for (const p of ph.pixelAnalysis?.detectedPanels || []) {
        if (p.code === code) {
          p.selected = checked;
        }
      }
    }
    onMutate();
  }

  function handleChangePanelAction(code: string, newAction: PanelRepairAction) {
    const actionDef = PANEL_ACTIONS.find((a) => a.label === newAction);
    const actionCode = actionDef?.code ?? 2;
    const spec = AU_PANEL_CATALOG.find((s) => s.code === code);
    const vehClass = AU_VEHICLE_CLASSES.find((c) => c.id === vehicleClassId) || AU_VEHICLE_CLASSES[0];
    const lookupCode = actionCode >= 3 && spec?.replaceCode ? spec.replaceCode : code;
    const labourRow =
      AU_LABOUR_TIMES.find((x) => x.code === lookupCode) ||
      AU_LABOUR_TIMES.find((x) => x.code === code);

    for (const ph of estimate.photos) {
      for (const p of ph.pixelAnalysis?.detectedPanels || []) {
        if (p.code === code) {
          p.action = newAction;
          p.actionCode = actionCode;
          if (labourRow && spec) {
            let rr = labourRow.rrHours;
            let rep = labourRow.repairHours;
            let pnt = labourRow.paintHours;
            if (actionCode === 2 && rep === 0 && !spec.isGlassOrLamp) {
              rep = 2.4;
              rr = Math.max(0.8, rr * 0.75);
            } else if (actionCode === 1) {
              rr = Math.max(0.4, rr * 0.5);
              rep = spec.isGlassOrLamp ? 0 : Math.max(0.8, rep * 0.5);
              pnt = spec.isGlassOrLamp ? 0 : Math.min(pnt, 1.8);
            } else if (actionCode >= 3 && !spec.isGlassOrLamp) {
              rep = spec.isStructural ? Math.max(rep, 2.0) : 0;
            }
            if (spec.isGlassOrLamp || spec.code === 'FR-GRILLE' || newAction === 'Replace (No Paint)' || newAction === 'Replace & Calibrate ADAS') {
              pnt = 0;
            }
            p.estimatedRrHours = scaleLabourHours(rr, vehClass.multiplier);
            p.estimatedRepairHours = scaleLabourHours(rep, vehClass.multiplier);
            p.estimatedPaintHours = scaleLabourHours(pnt, vehClass.multiplier);
          }
        }
      }
    }
    onMutate();
  }

  async function scanCanvasAndAttach(
    canvas: HTMLCanvasElement,
    fileName: string,
    zone: DamageZone,
    batchSize: number
  ) {
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const pixelAnalysis = await runPolyglotDamageAssessment({
      canvas,
      dataUrl,
      zone,
      fileName,
      batchSize,
      engine,
      estimate,
      vehicleClassId,
      insurerOemMaxYears: insurerProfile.newCarOemOnlyYears,
      runServerLookup: true,
    });

    if (pixelAnalysis.vehicleClassGuess) {
      vehicleClassId = pixelAnalysis.vehicleClassGuess;
    }

    const resolvedZone: DamageZone =
      zone === 'Auto-Detect (AI)' && pixelAnalysis.inferredZone
        ? pixelAnalysis.inferredZone
        : zone;

    const panelNames = (pixelAnalysis.detectedPanels || [])
      .filter((p) => p.selected)
      .slice(0, 3)
      .map((p) => p.name)
      .join(', ');

    estimate.photos.push({
      id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      zone: resolvedZone,
      caption: panelNames
        ? `${resolvedZone}: ${panelNames} (${pixelAnalysis.dominantDamageType || 'Damage Detected'})`
        : `${resolvedZone} collision inspection photo`,
      fileName,
      capturedAt: new Date().toLocaleString('en-AU'),
      dataUrl,
      pixelAnalysis,
    });

    return pixelAnalysis;
  }

  async function loadImageToCanvas(src: string, maxDim = 960): Promise<HTMLCanvasElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image data'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(32, Math.round(img.width * scale));
        const h = Math.max(32, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas);
      };
      img.src = src;
    });
  }

  async function fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    processing = true;
    const validFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    let added = 0;
    let totalPanels = 0;
    let lastEngines = '';

    try {
      for (const file of validFiles) {
        const rawUrl = await fileToDataUrl(file);
        const canvas = await loadImageToCanvas(rawUrl, 960);
        const analysis = await scanCanvasAndAttach(canvas, file.name, selectedZone, validFiles.length);
        added++;
        totalPanels += (analysis.detectedPanels || []).filter((p) => p.selected).length;
        lastEngines = (analysis.consensus?.enginesUsed || []).join(' + ');
      }
      if (added > 0) {
        onMutate();
        onToast(
          `Analyzed ${added} photo${added > 1 ? 's' : ''} (${totalPanels} damaged panels detected) via ${lastEngines}`
        );
      }
    } catch {
      onToast('Could not process one or more selected image files.');
    } finally {
      processing = false;
    }
  }

  async function handleRunSyntheticCalibration() {
    processing = true;
    try {
      const canvas = renderSyntheticCollisionTestCanvas(selectedZone);
      const analysis = await scanCanvasAndAttach(
        canvas,
        `synthetic-${selectedZone.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-impact.jpg`,
        selectedZone,
        1
      );
      onMutate();
      const panelsCount = (analysis.detectedPanels || []).filter((p) => p.selected).length;
      onToast(
        `Synthetic ${selectedZone} Crash Calibration Complete: ${analysis.regions?.length ?? 0} localized regions, ${panelsCount} panels, Merkle ${analysis.consensus?.merkleEvidenceRoot?.slice(0, 8)} (${analysis.consensus?.latencyMs ?? 0} ms)`
      );
    } finally {
      processing = false;
    }
  }

  async function handleRescanAllPhotos() {
    if (estimate.photos.length === 0) return;
    rescanning = true;
    try {
      for (const photo of estimate.photos) {
        const canvas = await loadImageToCanvas(photo.dataUrl, 960);
        photo.pixelAnalysis = await runPolyglotDamageAssessment({
          canvas,
          dataUrl: photo.dataUrl,
          zone: photo.zone,
          fileName: photo.fileName,
          batchSize: estimate.photos.length,
          engine,
          estimate,
          vehicleClassId,
          insurerOemMaxYears: insurerProfile.newCarOemOnlyYears,
          runServerLookup: true,
        });
      }
      onMutate();
      onToast(`Re-scanned ${estimate.photos.length} photo(s) across Rust + Zig + Mojo + Gleam engines.`);
    } finally {
      rescanning = false;
    }
  }

  function handleApplyAiPanelsToQuote() {
    const selectedCount = aggregated.panels.filter((p) => p.selected).length;
    if (selectedCount === 0) {
      onToast('Select at least one detected panel to build the AI quote.');
      return;
    }
    const built = aiQuotePreview;
    if (replaceExisting) {
      estimate.rr = built.rr;
      estimate.repair = built.repair;
      estimate.paint = built.paint;
      estimate.other = built.other;
      estimate.parts = built.parts;
    } else {
      estimate.rr.push(...built.rr);
      estimate.repair.push(...built.repair);
      estimate.paint.push(...built.paint);
      estimate.other.push(...built.other);
      estimate.parts.push(...built.parts);
    }

    if (aggregated.claimMerkleRoot) {
      const stampNote = `[AI Vision Merkle Proof: ${aggregated.claimMerkleRoot} | ${selectedCount} panels assessed via Rust/Zig/Mojo/Gleam BFT]`;
      if (!estimate.header.notes.includes(aggregated.claimMerkleRoot)) {
        estimate.header.notes = estimate.header.notes
          ? `${estimate.header.notes}\n${stampNote}`
          : stampNote;
      }
    }

    onMutate();
    // Record isolated workshop self-learning feedback (never shared across tenants)
    void submitAssessorFeedbackWithServer({
      panels: aggregated.panels.map((p) => {
        const baseLabour = AU_LABOUR_TIMES.find((x) => x.code === p.code);
        const rrRatioBps =
          baseLabour && baseLabour.rrHours > 0 && p.estimatedRrHours > 0
            ? Math.round((p.estimatedRrHours / baseLabour.rrHours) * 10000)
            : 10000;
        return {
          code: p.code,
          selected: p.selected,
          action: p.action,
          actionCode: p.actionCode,
          rrRatioBps,
        };
      }),
      parts: built.parts.map((pt) => ({
        partNo: pt.partNo,
        description: pt.description,
        make: estimate.header.make || '',
        model: estimate.header.model || '',
        supplyType: pt.supplyType,
        supplier: pt.supplier,
        unitPriceCents: pt.unitPriceCents,
      })),
      sourceKind: 'step4-apply',
    }).then((res) => {
      if (res?.profile) {
        learnedPartsCount = res.profile.privatePartsCount || 0;
        learnedPriorsCount = Object.keys(res.profile.panelPriors || {}).length;
      }
    });
    onToast(
      `Applied AI Assessment (${selectedCount} panels → ${formatAud(built.estimatedGrandTotalCents)} Inc-GST) to Estimate #${estimate.header.estimateNo}!`
    );
    onGeneratedQuote?.();
  }

  async function handleAutoGenerateFromTemplate() {
    const template =
      NOT_AT_FAULT_CLAIM_PACKS.find((p) => p.id === selectedScenario) || NOT_AT_FAULT_CLAIM_PACKS[0];
    generatingQuote = true;
    try {
      let matched: Array<{
        description: string;
        partNo: string;
        supplyType: 'OEM' | 'Aftermarket' | 'Recycled';
        supplier: string;
        priceAudExGst: number;
        itemWebUrl?: string;
      }> = [];
      try {
        const res = await autoGenerateClaimPartsWithServer({
          make: estimate.header.make || '',
          model: estimate.header.model || '',
          keywords: template.partKeywords,
        });
        matched = res.parts || [];
      } catch {
        // Offline fallback cleanly handled below
      }

      const generated = buildGeneratedClaimLines(
        template,
        matched,
        workshop?.defaultPartsMarkupBps ?? 0
      );

      if (replaceExisting) {
        estimate.rr = generated.rr;
        estimate.repair = generated.repair;
        estimate.paint = generated.paint;
        estimate.other = generated.other;
        estimate.parts = generated.parts;
      } else {
        estimate.rr.push(...generated.rr);
        estimate.repair.push(...generated.repair);
        estimate.paint.push(...generated.paint);
        estimate.other.push(...generated.other);
        estimate.parts.push(...generated.parts);
      }
      onMutate();
      onToast(
        `Generated ${generated.rr.length} R&R + ${generated.repair.length} Repair + ${generated.paint.length} Paint + ${generated.parts.length} OEM Parts (${matched.length} live AU catalog matches)!`
      );
      onGeneratedQuote?.();
    } finally {
      generatingQuote = false;
    }
  }

  function removePhoto(id: string) {
    estimate.photos = estimate.photos.filter((p) => p.id !== id);
    onMutate();
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    dragOver = false;
    if (e.dataTransfer?.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  }
</script>

<div class="vision-cockpit">
  <!-- 1. Sovereign Polyglot AI Engine Telemetry Strip -->
  <div class="vision-engine-strip">
    <strong style="color:#fff;margin-right:0.25rem;">AETERNA VISION MATRIX v5.0</strong>
    <span class="vision-badge vision-badge--clip">YOLOv8n-seg Car Lock + Trained Damage &amp; Panel ONNX</span>
    <span class="vision-badge vision-badge--zig">Zig 0.15 Specular-Free 3D-CV (Normals + HBAO)</span>
    <span class="vision-badge vision-badge--rust">Rust/Wasm Alpha-Masked Scharr</span>
    <span class="vision-badge vision-badge--mojo">Mojo Vehicle-Box Bayesian Tensor</span>
    <span class="vision-badge vision-badge--gleam">Millennium M78+M73+M36 Firewall · Thom Cusp · M40 CIC</span>
    {#if desktopClipReady}
      <span class="vision-badge vision-badge--clip">Desktop Native Offline ONNX</span>
    {/if}
    {#if aggregated.claimMerkleRoot}
      <span class="vision-badge vision-badge--merkle" title="Tamper-evident Gleam Merkle Tree root over all scanned damage photos & panels">
        MERKLE: {aggregated.claimMerkleRoot}
      </span>
    {/if}
    {#if learnedPartsCount > 0 || learnedPriorsCount > 0}
      <span
        class="vision-badge"
        style="background:rgba(16,185,129,0.16);border:1px solid rgba(16,185,129,0.45);color:#6ee7b7;"
        title="APP-compliant private self-learning memory isolated exclusively to your workshop account"
      >
        Private Workshop AI: {learnedPartsCount} parts · {learnedPriorsCount} panel prefs (isolated)
      </span>
    {/if}
  </div>

  <!-- 2. Upload, Zone Tagging, Vehicle Class & Synthetic Stress Calibration -->
  <section class="card">
    <div class="card__header">
      <div>
        <h2 class="card__title">
          AI Photo Damage Recognition &amp; Forensic Panel Assessment
          <span class="pill--stock">{estimate.photos.length} photo{estimate.photos.length === 1 ? '' : 's'}</span>
          {#if aggregated.panels.length > 0}
            <span class="pill--crimson">{aggregated.panels.filter((p) => p.selected).length} panels recognized</span>
          {/if}
        </h2>
        <small style="color:#64748b;font-size:0.76rem;">
          Upload collision photos to run bare-metal 3D normal-curvature, HBAO crush-depth, bounding-box localization, Bayesian hidden-damage propagation, Gleam BFT quorum consensus &amp; live AU OEM parts matching.
        </small>
      </div>
      {#if estimate.photos.length > 0}
        <button
          type="button"
          class="btn btn--sm"
          disabled={rescanning || processing}
          onclick={handleRescanAllPhotos}
        >
          {rescanning ? 'Re-Scanning Engines...' : '↻ Re-Scan All Photos'}
        </button>
      {/if}
    </div>

    <div class="card__body" style="display:flex;flex-direction:column;gap:0.9rem;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:0.65rem;align-items:end;">
        <label class="field">
          <span class="field__label">Impact Photo Zone</span>
          <select class="field__select" bind:value={selectedZone}>
            {#each ZONES as z}
              <option value={z}>{z}</option>
            {/each}
          </select>
        </label>

        <label class="field">
          <span class="field__label">Vehicle Class (Labour ×)</span>
          <select class="field__select" bind:value={vehicleClassId}>
            {#each AU_VEHICLE_CLASSES as vc (vc.id)}
              <option value={vc.id}>{vc.label}</option>
            {/each}
          </select>
        </label>

        <label class="field">
          <span class="field__label">Insurer Write-Off Policy</span>
          <select class="field__select" bind:value={selectedInsurerId}>
            {#each AU_INSURER_PROFILES as prof (prof.id)}
              <option value={prof.id}>{prof.label}</option>
            {/each}
          </select>
        </label>

        <label class="field">
          <span class="field__label">Pre-Accident Value (PABV A$)</span>
          <input
            class="field__input field__input--mono"
            type="text"
            bind:value={pabvAudInput}
            placeholder="28500"
          />
        </label>
      </div>

      <div
        class="vision-dropzone"
        class:vision-dropzone--active={dragOver}
        role="region"
        aria-label="Damage photo upload dropzone"
        ondragover={(e) => {
          e.preventDefault();
          dragOver = true;
        }}
        ondragleave={() => (dragOver = false)}
        ondrop={handleDrop}
      >
        <div class="vision-dropzone__title">
          {processing
            ? 'Running Zig 3D-CV + Rust Scharr + Mojo Bayesian + Gleam BFT Consensus...'
            : 'Drag & drop collision photos here, or click to upload from PC / phone'}
        </div>
        <div class="vision-dropzone__sub">
          Supports JPG, PNG, WebP · Auto-generates AI Bounding Boxes, 3D Normal Map, HBAO Cavity Depth &amp; AU OEM Part Prices
        </div>
        <div style="margin-top:0.85rem;display:flex;gap:0.6rem;justify-content:center;flex-wrap:wrap;">
          <label class="btn btn--primary" style="position:relative;overflow:hidden;cursor:pointer;">
            {processing ? 'Scanning Pixels & Panels...' : '+ Upload / Capture Damage Photos'}
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={processing}
              style="position:absolute;inset:0;opacity:0;cursor:pointer;"
              onchange={(e) => handleFiles((e.currentTarget as HTMLInputElement).files)}
            />
          </label>

          <button
            type="button"
            class="btn btn--teal"
            disabled={processing || qrBusy}
            onclick={openMobileQrCapture}
          >
            {qrBusy ? 'Generating QR...' : '📱 Snap on Phone (QR Yard Capture)'}
          </button>

          <button
            type="button"
            class="btn"
            disabled={processing}
            onclick={handleRunSyntheticCalibration}
          >
            Run {selectedZone} Crash Stress-Test
          </button>
        </div>
      </div>

      {#if qrModalOpen}
        <div
          style="margin-top:0.85rem;padding:1rem;border-radius:10px;background:#0a0f18;color:#f8fafc;border:1px solid #f59e0b;display:flex;gap:1.15rem;align-items:center;flex-wrap:wrap;"
        >
          <div style="background:#ffffff;padding:8px;border-radius:8px;width:190px;height:190px;flex-shrink:0;display:grid;place-items:center;">
            {@html qrSvgMarkup}
          </div>
          <div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:0.45rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
              <strong style="color:#fbbf24;font-size:0.95rem;">📱 Live Mobile Yard Capture Active</strong>
              <button type="button" class="btn btn--sm" onclick={closeMobileQrCapture}>Close QR</button>
            </div>
            <p style="margin:0;font-size:0.82rem;color:#cbd5e1;line-height:1.45;">
              Scan with any iPhone or Android camera in the yard (no app install required). Every photo you snap streams straight into this open quote and triggers the 88-second AI assessment.
            </p>
            <div style="font-family:Consolas,monospace;font-size:0.74rem;color:#34d399;background:rgba(16,185,129,0.12);padding:6px 10px;border-radius:6px;">
              ● Listening live · {qrReceivedCount} phone photo(s) received · Session valid 30 min
            </div>
            <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
              <a href={qrUrl} target="_blank" rel="noopener noreferrer" style="color:#fbbf24;font-size:0.74rem;word-break:break-all;">
                {qrUrl}
              </a>
            </div>
          </div>
        </div>
      {/if}
    </div>
  </section>

  <!-- 3. Aggregated AI Panel Damage Assessment & Live Cost Matrix -->
  {#if aggregated.panels.length > 0}
    <section class="card" style="border-color:rgba(185,28,28,0.4);">
      <div class="card__header">
        <div>
          <h2 class="card__title">
            AI Recognized Damaged Panels &amp; Granular Cost Assessment
            {#if aggregated.adasRequired}
              <span class="pill--aftermarket">ADAS Calibration Triggered</span>
            {/if}
            {#if aggregated.jigRequired}
              <span class="pill--crimson">Structural Jig + Align Triggered</span>
            {/if}
          </h2>
          <small style="color:#64748b;font-size:0.76rem;">
            Review or tweak any detected panel's repair action before pushing integer-cent lines &amp; live AU OEM parts into Estimate #{estimate.header.estimateNo}.
          </small>
        </div>
        <div style="display:flex;gap:0.55rem;align-items:center;flex-wrap:wrap;">
          <label
            style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.76rem;color:#0f766e;font-weight:600;cursor:pointer;"
            title="Itemizes every retainer, bracket, clip, reflector, sensor loom, liner, seal, A/C degas & headlamp aim line individually so insurer assessors cannot slash lump-sum R&R"
          >
            <input type="checkbox" bind:checked={granularNotAtFault} />
            <span>Not-At-Fault Granular R&amp;R ({aiQuotePreview.rr.length} R&amp;R lines)</span>
          </label>
          <label style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.76rem;color:#475569;cursor:pointer;">
            <input type="checkbox" bind:checked={replaceExisting} />
            <span>Replace existing lines</span>
          </label>
          <button
            type="button"
            class="btn btn--primary"
            onclick={handleApplyAiPanelsToQuote}
          >
            ⚡ Apply AI-Assessed Panels to Quote ({formatAud(aiQuotePreview.estimatedGrandTotalCents)})
          </button>
        </div>
      </div>

      <div class="card__body" style="display:flex;flex-direction:column;gap:0.9rem;">
        <!-- Live Financial & .soul Write-Off KPI Strip -->
        <div class="kpi-strip">
          <div class="kpi-box">
            <span class="kpi-box__label">Selected Panels</span>
            <span class="kpi-box__val">{aggregated.panels.filter((p) => p.selected).length} / {aggregated.panels.length}</span>
          </div>
          <div class="kpi-box">
            <span class="kpi-box__label">Est. Labour (R&amp;R+Rep+Pnt)</span>
            <span class="kpi-box__val">
              {formatAud(
                aiQuotePreview.rr.reduce((a, x) => a + x.amountCents, 0) +
                  aiQuotePreview.repair.reduce((a, x) => a + x.amountCents, 0) +
                  aiQuotePreview.paint.reduce((a, x) => a + x.amountCents, 0)
              )}
            </span>
          </div>
          <div class="kpi-box">
            <span class="kpi-box__label">Est. OEM Parts + Sundries</span>
            <span class="kpi-box__val">
              {formatAud(
                aiQuotePreview.parts.reduce((a, x) => a + x.unitPriceCents * x.qty, 0)
              )}
            </span>
          </div>
          <div class="kpi-box kpi-box--highlight">
            <span class="kpi-box__label">AI Estimate (Inc-GST)</span>
            <span class="kpi-box__val">{formatAud(aiQuotePreview.estimatedGrandTotalCents)}</span>
          </div>
          <div class="kpi-box">
            <span class="kpi-box__label">Write-Off ({(insurerProfile.writeoffThresholdBps / 100).toFixed(0)}%)</span>
            <span
              class="kpi-box__val"
              style={writeoffStatus === 2
                ? 'color:#b91c1c;'
                : writeoffStatus === 1
                  ? 'color:#b45309;'
                  : 'color:#15803d;'}
            >
              {pabvCents > 0 ? `${(writeoffRatioBps / 100).toFixed(1)}%` : 'Set PABV'}
              {writeoffStatus === 2 ? ' · LOSS' : writeoffStatus === 1 ? ' · WARN' : ' · OK'}
            </span>
          </div>
        </div>

        <!-- Panel Breakdown Table -->
        <div class="data-table-wrap">
          <table class="data-table" style="width:100%;border-collapse:collapse;">
            <thead>
              <tr>
                <th style="width:36px;">Use</th>
                <th>Panel &amp; Engine Provenance</th>
                <th>Confidence / Hidden Risk</th>
                <th>Assessor Action</th>
                <th class="col-num">R&amp;R / Rep / Pnt (hrs)</th>
                <th>Matched AU OEM Part</th>
                <th class="col-num">Part Ex-GST</th>
              </tr>
            </thead>
            <tbody>
              {#each aggregated.panels as panel (panel.code)}
                {@const spec = AU_PANEL_CATALOG.find((s) => s.code === panel.code)}
                <tr>
                  <td>
                    <input
                      type="checkbox"
                      checked={panel.selected}
                      onchange={(e) =>
                        handleTogglePanel(panel.code, (e.currentTarget as HTMLInputElement).checked)}
                    />
                  </td>
                  <td>
                    <div style="font-weight:700;color:#0f172a;">
                      {panel.name}
                      <span class="vision-photo-card__mono">[{panel.code}]</span>
                    </div>
                    <div style="margin-top:0.2rem;">
                      {#each panel.sources as src}
                        <span class="vision-source-chip">{src}</span>
                      {/each}
                      {#if panel.supplyMandate === 'OEM_MANDATORY'}
                        <span class="pill--oem" style="font-size:0.64rem;padding:0.08rem 0.35rem;">OEM Mandatory</span>
                      {/if}
                    </div>
                  </td>
                  <td>
                    <div class="vision-conf-bar">
                      <div class="vision-conf-bar__track">
                        <div
                          class="vision-conf-bar__fill"
                          class:vision-conf-bar__fill--high={panel.confidencePct >= 75}
                          class:vision-conf-bar__fill--med={panel.confidencePct >= 50 && panel.confidencePct < 75}
                          style={`width:${panel.confidencePct}%;`}
                        ></div>
                      </div>
                      <strong style="font-size:0.75rem;min-width:34px;">{panel.confidencePct}%</strong>
                    </div>
                    {#if panel.hiddenRiskBps >= 3500}
                      <div style="font-size:0.68rem;color:#b45309;margin-top:0.15rem;">
                        Hidden Risk: {Math.round(panel.hiddenRiskBps / 100)}%
                      </div>
                    {/if}
                  </td>
                  <td>
                    <select
                      class="field__select"
                      style="padding:0.25rem 0.45rem;font-size:0.75rem;min-width:170px;"
                      value={panel.action}
                      onchange={(e) =>
                        handleChangePanelAction(
                          panel.code,
                          (e.currentTarget as HTMLSelectElement).value as PanelRepairAction
                        )}
                    >
                      {#each PANEL_ACTIONS as opt (opt.label)}
                        <option value={opt.label}>{opt.label}</option>
                      {/each}
                    </select>
                  </td>
                  <td class="col-num" style="white-space:nowrap;">
                    {panel.estimatedRrHours.toFixed(1)} / {panel.estimatedRepairHours.toFixed(1)} / {panel.estimatedPaintHours.toFixed(1)}
                  </td>
                  <td>
                    {#if panel.actionCode < 3}
                      <span style="color:#64748b;font-size:0.75rem;">Repair / Blend (No replacement shell)</span>
                    {:else if panel.matchedPart}
                      <div style="font-size:0.76rem;font-weight:600;color:#0f172a;">
                        {panel.matchedPart.description.slice(0, 48)}
                      </div>
                      <div class="vision-photo-card__mono">
                        {panel.matchedPart.partNo} · {panel.matchedPart.supplyType} ({panel.matchedPart.supplier})
                      </div>
                      {#if panel.matchedPart.matchFlag === 'ESTIMATED_SIMILAR_MAKE_PART'}
                        <div style="margin-top:0.2rem;">
                          <span class="pill--aftermarket" title="Matched from a sibling model of the same make — verify exact model OEM RRP before ordering">
                            ESTIMATED_SIMILAR_MAKE_PART{panel.matchedPart.matchedModel ? ` · ${panel.matchedPart.matchedModel}` : ''}
                          </span>
                        </div>
                      {/if}
                    {:else}
                      <div style="font-size:0.76rem;color:#475569;">AU OEM Benchmark ({panel.code})</div>
                      <div class="vision-photo-card__mono">Verify live dealer RRP</div>
                    {/if}
                  </td>
                  <td class="col-num" style="font-weight:700;">
                    {#if panel.actionCode < 3}
                      —
                    {:else if panel.matchedPart}
                      {formatAud(Math.round(panel.matchedPart.priceAudExGst * 100))}
                    {:else}
                      {formatAud(spec?.fallbackPartPriceCents ?? 75000)}
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <!-- 3-Zone Review & Sibling-Make Price Transparency Warnings -->
        {#if estimate.photos.some((ph) => ph.pixelAnalysis?.triageZone === 'review')}
          <div class="vision-alerts-box" style="border-color:rgba(217,119,6,0.45);background:rgba(254,243,199,0.55);">
            <div class="vision-alerts-box__title" style="color:#92400e;">
              18% – 35% Borderline / Light Cosmetic Triage — Manual Review Required
            </div>
            <div style="font-size:0.78rem;color:#78350f;">
              Candidate panels are left unchecked so light scratches or angle artifacts do not trigger automatic replacement costs. Take a closer well-lit photo or manually tick damaged panels above.
            </div>
          </div>
        {/if}

        {#if aggregated.panels.some((p) => p.actionCode >= 3 && p.matchedPart?.matchFlag === 'ESTIMATED_SIMILAR_MAKE_PART')}
          <div class="vision-alerts-box" style="border-color:rgba(217,119,6,0.45);background:rgba(254,243,199,0.55);">
            <div class="vision-alerts-box__title" style="color:#92400e;">
              ESTIMATED_SIMILAR_MAKE_PART — Sibling-Model Price Fallback Active
            </div>
            <div style="font-size:0.78rem;color:#78350f;">
              One or more matched parts use a sibling model from the same manufacturer because no exact body shell listing existed in the local AU catalog. Verify dealer RRP before final insurer submission.
            </div>
          </div>
        {/if}

        <!-- Mojo Causal Hidden Damage Warnings -->
        {#if aggregated.hiddenAlerts.length > 0}
          <div class="vision-alerts-box">
            <div class="vision-alerts-box__title">
              Mojo Causal DAG — Hidden Structural &amp; Strip-Down Inspection Alerts
            </div>
            <ul>
              {#each aggregated.hiddenAlerts as alert}
                <li>{alert}</li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    </section>
  {/if}

  {#if aggregated.panels.length === 0 && estimate.photos.some((ph) => ph.pixelAnalysis?.triageZone === 'review')}
    <div class="vision-alerts-box" style="border-color:rgba(217,119,6,0.45);background:rgba(254,243,199,0.55);">
      <div class="vision-alerts-box__title" style="color:#92400e;">
        18% – 35% Borderline / Light Cosmetic Triage — Manual Review Required
      </div>
      <div style="font-size:0.78rem;color:#78350f;">
        Light surface scuffs or angle artifacts detected without localized panel deformation. Upload a closer well-lit photo or verify manually.
      </div>
    </div>
  {/if}

  <!-- 4. Forensic Photo Evidence Cards with Interactive Bounding Boxes & 3D Maps -->
  {#if estimate.photos.length > 0}
    <div class="vision-photo-grid">
      {#each estimate.photos as photo (photo.id)}
        {@const mode = getOverlayMode(photo.id)}
        {@const pa = photo.pixelAnalysis}
        {@const bft = pa?.consensus}
        {@const cardTz =
          pa?.triageZone ??
          ((pa?.severityScore ?? 0) < 1800
            ? 'clean'
            : (pa?.severityScore ?? 0) <= 3500
              ? 'review'
              : 'confirmed')}
        {@const visibleRegions = cardTz === 'clean' ? [] : (pa?.regions ?? [])}
        <article class="vision-photo-card">
          <div class="vision-photo-card__overlay-bar">
            <button
              type="button"
              class="vision-photo-card__mode-btn"
              class:vision-photo-card__mode-btn--active={mode === 'boxes'}
              onclick={() => setOverlayMode(photo.id, 'boxes')}
            >
              AI Boxes ({visibleRegions.length})
            </button>
            {#if pa?.surfaceIntegrityDataUrl}
              <button
                type="button"
                class="vision-photo-card__mode-btn"
                class:vision-photo-card__mode-btn--active={mode === 'surface-integrity'}
                onclick={() => setOverlayMode(photo.id, 'surface-integrity')}
                title="Zig v6.0 Multi-Scale Hessian Surface Integrity Map (Cyan=Scratch, Amber=Dent, Magenta=Reflection Bend)"
              >
                Surface Integrity
              </button>
            {/if}
            {#if pa?.zigHeatmapDataUrl}
              <button
                type="button"
                class="vision-photo-card__mode-btn"
                class:vision-photo-card__mode-btn--active={mode === 'zig-heatmap'}
                onclick={() => setOverlayMode(photo.id, 'zig-heatmap')}
              >
                Zig Heatmap
              </button>
            {/if}
            {#if pa?.normalMapDataUrl}
              <button
                type="button"
                class="vision-photo-card__mode-btn"
                class:vision-photo-card__mode-btn--active={mode === 'normals'}
                onclick={() => setOverlayMode(photo.id, 'normals')}
              >
                3D Normals
              </button>
            {/if}
            {#if pa?.aoCavityDataUrl}
              <button
                type="button"
                class="vision-photo-card__mode-btn"
                class:vision-photo-card__mode-btn--active={mode === 'ao-cavity'}
                onclick={() => setOverlayMode(photo.id, 'ao-cavity')}
              >
                AO Cavity
              </button>
            {/if}
            {#if pa?.heatmapDataUrl}
              <button
                type="button"
                class="vision-photo-card__mode-btn"
                class:vision-photo-card__mode-btn--active={mode === 'scharr'}
                onclick={() => setOverlayMode(photo.id, 'scharr')}
              >
                Scharr
              </button>
            {/if}
            <button
              type="button"
              class="vision-photo-card__mode-btn"
              class:vision-photo-card__mode-btn--active={mode === 'original'}
              onclick={() => setOverlayMode(photo.id, 'original')}
            >
              Original
            </button>
          </div>

          <div class="vision-photo-card__stage">
            <img src={resolveDisplaySrc(photo)} alt={photo.caption} />

            {#if mode === 'boxes' && visibleRegions.length > 0}
              <svg class="vision-photo-card__svg" viewBox="0 0 1000 1000" preserveAspectRatio="none">
                {#each layoutBboxLabels(visibleRegions) as item (item.reg.id)}
                  <rect
                    x={item.reg.x0}
                    y={item.reg.y0}
                    width={item.rw}
                    height={item.rh}
                    fill={item.stroke}
                    fill-opacity="0.14"
                    stroke={item.stroke}
                    stroke-width="6"
                    rx="8"
                  />
                  <rect
                    x={item.lx}
                    y={item.ly}
                    width={item.lw}
                    height="30"
                    fill="rgba(11,17,28,0.88)"
                    rx="4"
                  />
                  <text
                    x={item.lx + 10}
                    y={item.ly + 21}
                    fill="#ffffff"
                    font-size="20"
                    font-weight="700"
                    font-family="monospace"
                  >
                    {item.text}
                  </text>
                {/each}
              </svg>
            {/if}
          </div>

          {#if pa}
            {@const tz =
              pa.triageZone ??
              ((pa.severityScore ?? 0) < 1800
                ? 'clean'
                : (pa.severityScore ?? 0) <= 3500
                  ? 'review'
                  : 'confirmed')}
            {@const tPct = pa.triageScorePct ?? Math.round((pa.severityScore || 0) / 100)}
            <div class="vision-photo-card__telemetry">
              <span
                class={tz === 'confirmed'
                  ? 'pill--crimson'
                  : tz === 'review'
                    ? 'pill--aftermarket'
                    : 'pill--emerald'}
              >
                {tz === 'clean'
                  ? `CLEAN / INTACT (${tPct}%)`
                  : tz === 'review'
                    ? `REVIEW / CLOSER PHOTO (${tPct}%)`
                    : `CONFIRMED DAMAGE (${tPct}%)`}
              </span>
              <span
                class={bft && bft.severityTier >= 2
                  ? 'pill--crimson'
                  : bft && bft.severityTier === 1
                    ? 'pill--aftermarket'
                    : 'pill--emerald'}
              >
                {pa.dominantDamageType || 'Assessed'} · BFT {Math.round((pa.severityScore || 0) / 100)}%
              </span>
              {#if bft}
                <span class={bft.quorumReached ? 'pill--oem' : 'pill--aftermarket'}>
                  BFT {bft.quorumReached ? 'QUORUM' : 'SPLIT'} ({Math.round(bft.agreementBps / 100)}% · {bft.activeVoters} engines)
                </span>
                {#if bft.byzantineDamped}
                  <span class="pill--aftermarket">Outlier Damped</span>
                {/if}
                {#if pa.surfaceIntegrity && pa.surfaceIntegrity.surfaceScoreBps > 0}
                  <span
                    class="pill--oem"
                    title="Zig v6.0 Optical Pre-Clarifier + Multi-Scale 2D Hessian (Gaussian Dent / Frangi Scratch / Isophote Bend)"
                  >
                    Surface v6: Dent {Math.round(pa.surfaceIntegrity.gaussianDentBps / 100)}% · Scratch {Math.round(pa.surfaceIntegrity.frangiScratchBps / 100)}% · Bend {Math.round(pa.surfaceIntegrity.isophoteBendBps / 100)}%
                  </span>
                {/if}
                {#if pa.soulGuardActive}
                  <span class="pill--emerald" title="Optical wheel & specular glare isolation guard active">
                    Optical Guard: {pa.wheelsExcludedCount ?? 0} wheel{(pa.wheelsExcludedCount ?? 0) === 1 ? '' : 's'} · {pa.glareMaskedPct ?? 0}% glare
                  </span>
                {/if}
                <span class="vision-photo-card__mono">
                  H={pa.shannonEntropyBits?.toFixed(2) ?? '0.00'}b · {bft.latencyMs}ms · {bft.merkleEvidenceRoot.slice(0, 8)}
                </span>
              {/if}
            </div>
          {/if}

          <div class="card__body" style="display:flex;flex-direction:column;gap:0.45rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
              <select
                class="field__select"
                style="width:auto;padding:0.2rem 0.45rem;font-size:0.74rem;"
                bind:value={photo.zone}
                onchange={onMutate}
              >
                {#each ZONES as z}
                  <option value={z}>{z}</option>
                {/each}
              </select>
              {#if pa?.focusSharpnessPct !== undefined}
                <span class="vision-photo-card__mono">
                  Focus {pa.focusSharpnessPct}% · Glare {pa.specularGlarePct ?? 0}%
                </span>
              {/if}
              <button class="btn btn--sm btn--danger" type="button" onclick={() => removePhoto(photo.id)}>
                Remove
              </button>
            </div>
            <input
              class="field__input"
              style="font-size:0.8rem;"
              bind:value={photo.caption}
              oninput={onMutate}
              placeholder="Assessor note for this photo..."
            />
            <small style="color:#64748b;font-size:0.7rem;">{photo.fileName} · {photo.capturedAt}</small>
          </div>
        </article>
      {/each}
    </div>
  {/if}

  <!-- 5. Classic 1-Click Not-At-Fault Granular Claim Blueprint Generator (Estimate #107 packs) -->
  <section class="card">
    <div class="card__header">
      <div>
        <h2 class="card__title">
          Full Not-At-Fault / 3rd-Party Granular Claim Blueprints
          <span class="pill--stock">Independent Assessor Packs</span>
        </h2>
        <small style="color:#64748b;font-size:0.76rem;">
          Prefer a complete 38-line Estimate #107 blueprint? Generate every retainer, reflector, seam seal, jig &amp; OBD scan line in 1 click.
        </small>
      </div>
    </div>
    <div class="card__body" style="display:flex;gap:0.75rem;flex-wrap:wrap;align-items:flex-end;">
      <label class="field" style="flex:1;min-width:260px;">
        <span class="field__label">Granular Blueprint Scenario</span>
        <select class="field__select" bind:value={selectedScenario}>
          {#each NOT_AT_FAULT_CLAIM_PACKS as pack (pack.id)}
            <option value={pack.id}>{pack.title}</option>
          {/each}
        </select>
      </label>

      <button
        type="button"
        class="btn"
        disabled={generatingQuote}
        onclick={handleAutoGenerateFromTemplate}
      >
        {generatingQuote ? 'Building Blueprint...' : '⚡ Generate Full Blueprint Pack'}
      </button>
    </div>
  </section>
</div>
