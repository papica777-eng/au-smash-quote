<script lang="ts">
  import type { Estimate } from '../lib/types';
  import { computeEstimateTotals, formatAud } from '../lib/wasmEngine';
  import type { SmashWasmEngine } from '../lib/wasmEngine';

  interface Props {
    estimates: Estimate[];
    activeEstimateId: string;
    engine: SmashWasmEngine;
    onSelect: (id: string) => void;
    onCreateBlank: () => void;
    onClone: (id: string) => void;
    onDelete: (id: string) => void;
    onRestoreDemo107: () => void;
    onExportAllJson: () => void;
    onImportJson: (jsonText: string) => void;
  }

  let {
    estimates,
    activeEstimateId,
    engine,
    onSelect,
    onCreateBlank,
    onClone,
    onDelete,
    onRestoreDemo107,
    onExportAllJson,
    onImportJson,
  }: Props = $props();

  let filterText = $state('');

  const filtered = $derived(
    estimates.filter((est) => {
      const q = filterText.trim().toLowerCase();
      if (!q) return true;
      const hay = [
        est.header.estimateNo,
        est.header.owner,
        est.header.vehicle,
        est.header.regNo,
        est.header.vin,
        est.header.insurance,
        est.header.claimNo,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    })
  );

  function handleJsonUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const reader = new FileReader();
    reader.onload = () => {
      onImportJson(String(reader.result || ''));
    };
    reader.readAsText(files[0]);
  }
</script>

<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        Saved Estimates & Workshop History
        <span class="pill--stock">{estimates.length} quotes stored locally</span>
      </h2>
    </div>
    <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
      <button class="btn btn--sm btn--primary" type="button" onclick={onCreateBlank}>
        + New Blank Estimate
      </button>
      <button class="btn btn--sm" type="button" onclick={onRestoreDemo107}>
        Load Demo #107 (Outlander)
      </button>
      <button class="btn btn--sm" type="button" onclick={onExportAllJson}>
        Export JSON Backup
      </button>
      <label class="btn btn--sm" style="position:relative;overflow:hidden;">
        Import JSON
        <input
          type="file"
          accept=".json,application/json"
          style="position:absolute;inset:0;opacity:0;cursor:pointer;"
          onchange={(e) => handleJsonUpload((e.currentTarget as HTMLInputElement).files)}
        />
      </label>
    </div>
  </div>

  <div class="card__body" style="padding-bottom:0.75rem;">
    <input
      class="field__input"
      bind:value={filterText}
      placeholder="Filter quotes by Estimate #, Owner, Rego, VIN, Vehicle, or Claim #..."
    />
  </div>

  <div class="data-table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:90px;">Est #</th>
          <th style="width:100px;">Date</th>
          <th>Vehicle / Rego / VIN</th>
          <th>Owner / Insurer</th>
          <th style="width:100px;">Status</th>
          <th class="col-num" style="width:125px;">Grand Total</th>
          <th style="width:205px;">Actions</th>
        </tr>
      </thead>
      <tbody>
        {#each filtered as est (est.id)}
          {@const t = computeEstimateTotals(est, engine)}
          <tr style={est.id === activeEstimateId ? 'background:#fef2f2;' : ''}>
            <td style="font-family:var(--mono,monospace);font-weight:700;color:#b91c1c;">
              #{est.header.estimateNo || '—'}
            </td>
            <td style="font-family:var(--mono,monospace);">{est.header.quoteDate}</td>
            <td>
              <div style="font-weight:600;">{est.header.vehicle || 'Untitled Vehicle'}</div>
              <small style="color:#64748b;font-family:var(--mono,monospace);">
                {est.header.regNo || 'NO REGO'} · {est.header.vin || 'NO VIN'}
              </small>
            </td>
            <td>
              <div>{est.header.owner || '—'}</div>
              <small style="color:#64748b;">{est.header.insurance}{est.header.claimNo ? ` · Claim ${est.header.claimNo}` : ''}</small>
            </td>
            <td>
              <span class={est.header.status === 'Approved' ? 'pill--emerald' : 'pill--stock'}>
                {est.header.status}
              </span>
            </td>
            <td class="col-num" style="font-weight:700;">
              {formatAud(t.grandTotalCents)}
            </td>
            <td>
              <div style="display:flex;gap:0.35rem;">
                <button class="btn btn--sm btn--primary" type="button" onclick={() => onSelect(est.id)}>
                  {est.id === activeEstimateId ? 'Editing' : 'Open'}
                </button>
                <button class="btn btn--sm" type="button" onclick={() => onClone(est.id)}>
                  Clone
                </button>
                {#if estimates.length > 1}
                  <button class="btn btn--sm btn--danger" type="button" onclick={() => onDelete(est.id)}>
                    Del
                  </button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>
