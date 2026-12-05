<script lang="ts">
  import {
    buildGeneratedClaimLines,
    NOT_AT_FAULT_CLAIM_PACKS,
  } from '../data/notAtFaultPacks';
  import type { ClaimScenarioId } from '../data/notAtFaultPacks';
  import { autoGenerateClaimPartsWithServer } from '../lib/apiClient';
  import type { DamagePixelMetrics, DamageZone, Estimate, WorkshopProfile } from '../lib/types';
  import { fallbackEngine } from '../lib/wasmEngine';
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

  let selectedZone = $state<DamageZone>('Rear');
  let selectedScenario = $state<ClaimScenarioId>('rear-heavy');
  let replaceExisting = $state(false);
  let generatingQuote = $state(false);
  let processing = $state(false);
  let showHeatmapMap = $state<Record<string, boolean>>({});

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

  async function handleAutoGenerateFromDamage() {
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
        // Fallback cleanly to benchmark OEM lines if offline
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

  const ZONES: DamageZone[] = [
    'Front',
    'Rear',
    'LH Side',
    'RH Side',
    'Roof / Glass',
    'Underbody / Mechanical',
    'VIN / Compliance',
    'Odometer',
  ];

  async function compressAndScanPhoto(
    file: File,
    maxDim = 960
  ): Promise<{ dataUrl: string; pixelAnalysis?: DamagePixelMetrics }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image data'));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ dataUrl: String(reader.result) });
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);

          // Run Bare-Metal Rust/Wasm Scharr Gradient + Normal Curvature pixel scan on a 240px sample
          let pixelAnalysis: DamagePixelMetrics | undefined;
          try {
            const scanScale = Math.min(1, 240 / Math.max(w, h));
            const sw = Math.max(8, Math.round(w * scanScale));
            const sh = Math.max(8, Math.round(h * scanScale));
            const scanCanvas = document.createElement('canvas');
            scanCanvas.width = sw;
            scanCanvas.height = sh;
            const sctx = scanCanvas.getContext('2d');
            if (sctx) {
              sctx.drawImage(canvas, 0, 0, sw, sh);
              const imgData = sctx.getImageData(0, 0, sw, sh);
              const res = engine.analyzeDamagePixelsScharr(imgData.data, sw, sh);
              const hmCanvas = document.createElement('canvas');
              hmCanvas.width = sw;
              hmCanvas.height = sh;
              const hmCtx = hmCanvas.getContext('2d');
              let heatmapDataUrl: string | undefined;
              if (hmCtx) {
                hmCtx.drawImage(scanCanvas, 0, 0);
                const overlayCanvas = document.createElement('canvas');
                overlayCanvas.width = sw;
                overlayCanvas.height = sh;
                const octx = overlayCanvas.getContext('2d');
                if (octx) {
                  octx.putImageData(new ImageData(new Uint8ClampedArray(res.heatmapRgba), sw, sh), 0, 0);
                  hmCtx.drawImage(overlayCanvas, 0, 0);
                  heatmapDataUrl = hmCanvas.toDataURL('image/png');
                }
              }
              pixelAnalysis = {
                severityScore: res.severityScore,
                creasePct: res.creasePct,
                severityTier: res.severityTier,
                heatmapDataUrl,
              };
            }
          } catch {
            // Non-fatal
          }

          resolve({ dataUrl, pixelAnalysis });
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    processing = true;
    let added = 0;
    let maxTier = 0;
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        const { dataUrl, pixelAnalysis } = await compressAndScanPhoto(file);
        if (pixelAnalysis && pixelAnalysis.severityTier > maxTier) {
          maxTier = pixelAnalysis.severityTier;
        }
        estimate.photos.push({
          id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          zone: selectedZone,
          caption: `${selectedZone} inspection photo`,
          fileName: file.name,
          capturedAt: new Date().toLocaleString('en-AU'),
          dataUrl,
          pixelAnalysis,
        });
        added++;
      }
      if (added > 0) {
        onMutate();
        const tierName = maxTier === 2 ? 'Heavy Crush' : maxTier === 1 ? 'Medium Dent' : 'Light';
        onToast(
          `Scanned ${added} photo${added > 1 ? 's' : ''} via Rust/Wasm Scharr Engine (${selectedZone} · Detected: ${tierName})`
        );
      }
    } catch {
      onToast('Could not process one or more selected image files.');
    } finally {
      processing = false;
    }
  }

  function removePhoto(id: string) {
    estimate.photos = estimate.photos.filter((p) => p.id !== id);
    onMutate();
  }
</script>

<!-- 1-Click Photo / Damage Zone -> Granular Not-At-Fault Quote Generator -->
<section class="card" style="border-color:rgba(185,28,28,0.35);">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        1-Click Damage-to-Quote Generator (Not-At-Fault / 3rd-Party Granular R&amp;R)
        <span class="pill--crimson">Independent Assessor</span>
      </h2>
      <small style="color:#64748b;font-size:0.76rem;">
        Upload collision photos below, select the impact zone &amp; severity, and auto-generate a full line-by-line R&amp;R, Repair, Paint, Sublets &amp; AU OEM Parts quote (every retainer, reflector, seam seal, jig &amp; scan listed separately so insurers can't slash it).
      </small>
    </div>
  </div>
  <div class="card__body" style="display:flex;gap:0.75rem;flex-wrap:wrap;align-items:flex-end;">
    <label class="field" style="flex:1;min-width:260px;">
      <span class="field__label">Impact Scenario (Auto-Detects from Photo Zones)</span>
      <select class="field__select" bind:value={selectedScenario}>
        {#each NOT_AT_FAULT_CLAIM_PACKS as pack (pack.id)}
          <option value={pack.id}>{pack.title}</option>
        {/each}
      </select>
    </label>

    <label style="display:inline-flex;align-items:center;gap:0.4rem;font-size:0.78rem;color:#475569;cursor:pointer;padding-bottom:0.45rem;">
      <input type="checkbox" bind:checked={replaceExisting} />
      <span>Replace existing quote lines</span>
    </label>

    <button
      type="button"
      class="btn btn--primary"
      disabled={generatingQuote}
      onclick={handleAutoGenerateFromDamage}
    >
      {generatingQuote ? 'Building Granular Quote & OEM Prices...' : '⚡ Auto-Generate Full Granular Quote'}
    </button>
  </div>
</section>

<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        Vehicle Damage Photos & Panel Inspection Evidence
        <span class="pill--stock">{estimate.photos.length} attached</span>
      </h2>
      <small style="color:#64748b;font-size:0.76rem;">
        Photos are automatically resized client-side for fast offline storage and future insurer upload.
      </small>
    </div>
  </div>

  <div class="card__body" style="display:flex;flex-direction:column;gap:1rem;">
    <div style="display:flex;gap:0.75rem;flex-wrap:wrap;align-items:flex-end;">
      <label class="field" style="min-width:210px;">
        <span class="field__label">Tag Incoming Photos as Zone</span>
        <select class="field__select" bind:value={selectedZone}>
          {#each ZONES as z}
            <option value={z}>{z}</option>
          {/each}
        </select>
      </label>

      <label class="btn btn--primary" style="position:relative;overflow:hidden;">
        {processing ? 'Compressing...' : '+ Upload / Capture Damage Photos'}
        <input
          type="file"
          accept="image/*"
          multiple
          style="position:absolute;inset:0;opacity:0;cursor:pointer;"
          onchange={(e) => handleFiles((e.currentTarget as HTMLInputElement).files)}
        />
      </label>
    </div>

    {#if estimate.photos.length === 0}
      <div style="border:2px dashed #c2cedf;border-radius:10px;padding:2.2rem;text-align:center;color:#64748b;">
        <strong>No inspection photos attached to Estimate #{estimate.header.estimateNo}.</strong>
        <p style="margin-top:0.35rem;font-size:0.82rem;">
          Upload Front, Rear, Quarter Panel, VIN Plate, or Odometer images. Ready for insurer attachment packs & AI damage pre-tagging.
        </p>
      </div>
    {:else}
      <div class="grid-3">
        {#each estimate.photos as photo (photo.id)}
          {@const showingHm = Boolean(showHeatmapMap[photo.id] && photo.pixelAnalysis?.heatmapDataUrl)}
          <article class="card" style="display:flex;flex-direction:column;">
            <div style="position:relative;">
              <img
                src={showingHm ? photo.pixelAnalysis?.heatmapDataUrl : photo.dataUrl}
                alt={photo.caption}
                style="width:100%;height:190px;object-fit:cover;background:#0f172a;display:block;"
              />
              {#if photo.pixelAnalysis}
                <span
                  class={photo.pixelAnalysis.severityTier === 2
                    ? 'pill--crimson'
                    : photo.pixelAnalysis.severityTier === 1
                      ? 'pill--aftermarket'
                      : 'pill--emerald'}
                  style="position:absolute;left:8px;bottom:8px;background:rgba(15,23,42,0.88);backdrop-filter:blur(4px);"
                >
                  {photo.pixelAnalysis.severityTier === 2
                    ? 'HEAVY CRUSH'
                    : photo.pixelAnalysis.severityTier === 1
                      ? 'MEDIUM DENT'
                      : 'LIGHT'} · {photo.pixelAnalysis.creasePct}% crease
                </span>
                {#if photo.pixelAnalysis.heatmapDataUrl}
                  <button
                    type="button"
                    class="btn btn--sm"
                    style="position:absolute;right:8px;bottom:8px;background:rgba(15,23,42,0.88);color:#fff;border-color:rgba(255,255,255,0.25);"
                    onclick={() => (showHeatmapMap[photo.id] = !showHeatmapMap[photo.id])}
                  >
                    {showingHm ? 'Original' : 'Scharr Heatmap'}
                  </button>
                {/if}
              {/if}
            </div>
            <div class="card__body" style="display:flex;flex-direction:column;gap:0.45rem;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                <select class="field__select" style="width:auto;padding:0.2rem 0.45rem;font-size:0.74rem;" bind:value={photo.zone} onchange={onMutate}>
                  {#each ZONES as z}
                    <option value={z}>{z}</option>
                  {/each}
                </select>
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
  </div>
</section>
