<script lang="ts">
  import type { Estimate, QuoteTotals, WorkshopProfile } from '../lib/types';
  import { formatAud, formatHours, formatPlainAud } from '../lib/wasmEngine';
  import type { SmashWasmEngine } from '../lib/wasmEngine';

  interface Props {
    estimate: Estimate;
    workshop: WorkshopProfile;
    totals: QuoteTotals;
    engine: SmashWasmEngine;
    docMode?: 'estimate' | 'tax-invoice' | 'court-pack';
    whiteLabelEnabled?: boolean;
  }

  let {
    estimate,
    workshop,
    totals,
    engine,
    docMode = 'estimate',
    whiteLabelEnabled = true,
  }: Props = $props();
  const abnValid = $derived(workshop.abn ? engine.validateAbnAto(workshop.abn) : false);
  const safeAccentColor = $derived(
    whiteLabelEnabled && /^#[0-9a-fA-F]{6}$/.test(workshop.brandAccentColor || '')
      ? workshop.brandAccentColor!
      : '#b91c1c'
  );
  const hasWorkshopLogo = $derived(
    whiteLabelEnabled && Boolean(workshop.logoDataUrl && workshop.logoDataUrl.startsWith('data:image/'))
  );
  const activeTagline = $derived(whiteLabelEnabled ? (workshop.brandTagline || '').trim() : '');
  const activeFooterNote = $derived(whiteLabelEnabled ? (workshop.brandFooterNote || '').trim() : '');
</script>

<article
  class="a4-sheet"
  style={`--brand-accent: ${safeAccentColor};`}
  aria-label="Printable Australian Smash Repairs Estimate"
>
  <header class="a4-header" class:a4-header--branded={hasWorkshopLogo}>
    {#if hasWorkshopLogo}
      <div class="a4-header__logo-wrap">
        <img
          src={workshop.logoDataUrl}
          alt={`${workshop.businessName || 'Workshop'} Logo`}
          class="a4-header__logo"
        />
      </div>
    {/if}
    <div class="a4-header__info">
      <div class="a4-header__business">{workshop.businessName || 'WORKSHOP NAME'}</div>
      {#if activeTagline}
        <div class="a4-header__tagline">{activeTagline}</div>
      {/if}
      {#if workshop.legalEntity}
        <div class="a4-header__entity">{workshop.legalEntity}</div>
      {/if}
      {#if workshop.address}
        <div class="a4-header__meta">{workshop.address}</div>
      {/if}
      <div class="a4-header__meta">
        {#if workshop.phone}Phone: {workshop.phone}{/if}
        {#if workshop.phone && workshop.email} &nbsp;|&nbsp; {/if}
        {#if workshop.email}Email: {workshop.email}{/if}
      </div>
      {#if workshop.abn}
        <div class="a4-header__meta">
          ABN: {workshop.abn}{#if abnValid} (ATO Verified){/if}
        </div>
      {/if}
    </div>
  </header>

  <div class="a4-estimate-no">
    {#if docMode === 'tax-invoice'}
      TAX INVOICE — No: <span>INV-{estimate.header.estimateNo || 'DRAFT'}</span>
    {:else if docMode === 'court-pack'}
      INDEPENDENT ASSESSOR REPORT &amp; PRICE EVIDENCE — Ref: <span>#{estimate.header.estimateNo || 'DRAFT'}</span>
    {:else}
      Estimate No: <span>{estimate.header.estimateNo || 'DRAFT'}</span>
    {/if}
  </div>

  <div class="a4-meta-grid">
    <div class="a4-meta-grid__k">Quote Date:</div>
    <div class="a4-meta-grid__v">{estimate.header.quoteDate}</div>

    <div class="a4-meta-grid__k">Owner</div>
    <div class="a4-meta-grid__v">{estimate.header.owner}</div>

    <div class="a4-meta-grid__k">Owner Address</div>
    <div class="a4-meta-grid__v">{estimate.header.ownerAddress}</div>

    <div class="a4-meta-grid__k">Ph</div>
    <div class="a4-meta-grid__v">{estimate.header.phone}</div>

    <div class="a4-meta-grid__k">Mob</div>
    <div class="a4-meta-grid__v">{estimate.header.mobile}</div>

    <div class="a4-meta-grid__k">Owner Email</div>
    <div class="a4-meta-grid__v">{estimate.header.ownerEmail}</div>

    <div class="a4-meta-grid__k">Vehicle</div>
    <div class="a4-meta-grid__v">{estimate.header.vehicle}</div>

    <div class="a4-meta-grid__k">Reg No</div>
    <div class="a4-meta-grid__v">{estimate.header.regNo}</div>

    <div class="a4-meta-grid__k">VIN</div>
    <div class="a4-meta-grid__v">{estimate.header.vin}</div>

    <div class="a4-meta-grid__k">Colour</div>
    <div class="a4-meta-grid__v">{estimate.header.colour}</div>

    <div class="a4-meta-grid__k">Odometer</div>
    <div class="a4-meta-grid__v">{estimate.header.odometer}</div>

    <div class="a4-meta-grid__k">Insurance</div>
    <div class="a4-meta-grid__v">{estimate.header.insurance}</div>

    <div class="a4-meta-grid__k">Insurance ABN</div>
    <div class="a4-meta-grid__v">{estimate.header.insuranceAbn}</div>

    <div class="a4-meta-grid__k">Insurance Email</div>
    <div class="a4-meta-grid__v">{estimate.header.insuranceEmail}</div>

    <div class="a4-meta-grid__k">Claim #</div>
    <div class="a4-meta-grid__v">{estimate.header.claimNo}</div>

    <div class="a4-meta-grid__k">Estimator</div>
    <div class="a4-meta-grid__v">{estimate.header.estimator}</div>
  </div>

  {#if estimate.rr.length > 0}
    <section class="a4-section">
      <table>
        <thead>
          <tr>
            <th>RR</th>
            <th class="num" style="width: 110px;">$</th>
          </tr>
        </thead>
        <tbody>
          {#each estimate.rr as row (row.id)}
            <tr>
              <td>{row.description}</td>
              <td class="num">{formatPlainAud(row.amountCents)}</td>
            </tr>
          {/each}
          <tr class="subtotal-row">
            <td style="text-align: right; padding-right: 16px;">Sub Total</td>
            <td class="num">{formatAud(totals.rrCents)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  {/if}

  {#if estimate.repair.length > 0}
    <section class="a4-section">
      <table>
        <thead>
          <tr>
            <th>Repair</th>
            <th class="num" style="width: 110px;">$</th>
          </tr>
        </thead>
        <tbody>
          {#each estimate.repair as row (row.id)}
            <tr>
              <td>{row.description}</td>
              <td class="num">{formatPlainAud(row.amountCents)}</td>
            </tr>
          {/each}
          <tr class="subtotal-row">
            <td style="text-align: right; padding-right: 16px;">Sub Total</td>
            <td class="num">{formatAud(totals.repairCents)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  {/if}

  {#if estimate.paint.length > 0}
    <section class="a4-section">
      <table>
        <thead>
          <tr>
            <th>Paint</th>
            <th class="num" style="width: 110px;">$</th>
          </tr>
        </thead>
        <tbody>
          {#each estimate.paint as row (row.id)}
            <tr>
              <td>{row.description}</td>
              <td class="num">{formatPlainAud(row.amountCents)}</td>
            </tr>
          {/each}
          <tr class="subtotal-row">
            <td style="text-align: right; padding-right: 16px;">Sub Total</td>
            <td class="num">{formatAud(totals.paintCents)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  {/if}

  <div class="a4-labour-summary">
    <div>Total Labour Hrs</div>
    <div>{formatHours(totals.totalLabourHoursHundredths)}</div>
    <div>Total Labour</div>
    <div>{formatAud(totals.totalLabourCents)}</div>
  </div>

  {#if estimate.parts.length > 0}
    <section class="a4-section">
      <table>
        <thead>
          <tr>
            <th>Parts</th>
            <th style="width: 155px;">Part No.</th>
            <th class="num" style="width: 72px;">M/Up</th>
            <th class="num" style="width: 48px;">Qty</th>
            <th class="num" style="width: 105px;">$</th>
          </tr>
        </thead>
        <tbody>
          {#each estimate.parts as part (part.id)}
            {@const lineBase = engine.calcPartLineCents(part.unitPriceCents, part.qty)}
            {@const lineMk = engine.calcMarkupCents(lineBase, part.markupBps)}
            <tr>
              <td>{part.description}</td>
              <td class="mono">{part.partNo}</td>
              <td class="num">{part.markupBps > 0 ? formatPlainAud(lineMk) : ''}</td>
              <td class="num">{part.qty > 1 ? part.qty : ''}</td>
              <td class="num">{formatPlainAud(lineBase)}</td>
            </tr>
          {/each}
          <tr class="subtotal-row">
            <td colspan="2" style="text-align: right; padding-right: 14px;">Sub Total</td>
            <td class="num">{formatAud(totals.partsMarkupCents)}</td>
            <td></td>
            <td class="num">{formatAud(totals.partsBaseCents)}</td>
          </tr>
          <tr>
            <td colspan="4" style="text-align: right; font-weight: 700; padding-right: 14px;">
              Sub Total + M/Up
            </td>
            <td class="num" style="font-weight: 700;">{formatAud(totals.partsWithMarkupCents)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  {/if}

  {#if estimate.other.length > 0}
    <section class="a4-section">
      <table>
        <thead>
          <tr>
            <th>Other</th>
            <th class="num" style="width: 110px;">$</th>
          </tr>
        </thead>
        <tbody>
          {#each estimate.other as row (row.id)}
            <tr>
              <td>{row.description}</td>
              <td class="num">{formatPlainAud(row.amountCents)}</td>
            </tr>
          {/each}
          <tr class="subtotal-row">
            <td style="text-align: right; padding-right: 16px;">Sub Total</td>
            <td class="num">{formatAud(totals.otherCents)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  {/if}

  <div class="a4-grand-totals">
    <div>Total (Ex-GST)</div>
    <div>{formatAud(totals.exGstCents)}</div>

    <div>GST (10%)</div>
    <div>{formatAud(totals.gstCents)}</div>

    <div class="grand-label">{docMode === 'tax-invoice' ? 'Total Payable (Inc GST)' : 'Grand Total'}</div>
    <div class="grand-val">{formatAud(totals.grandTotalCents)}</div>

    {#if totals.excessCents > 0}
      <div>Less Policy Excess</div>
      <div>-{formatAud(totals.excessCents)}</div>

      <div>Net Insurer Payable</div>
      <div>{formatAud(totals.netInsurerCents)}</div>
    {/if}
  </div>

  {#if estimate.supBaseline}
    {@const supDeltaEx = totals.exGstCents - estimate.supBaseline.exGstCents}
    {@const supDeltaGst = totals.gstCents - estimate.supBaseline.gstCents}
    {@const supDeltaInc = totals.grandTotalCents - estimate.supBaseline.grandTotalCents}
    {@const newSupParts = estimate.parts.filter((p) => p.partNo && !estimate.supBaseline!.partNos.includes(p.partNo))}
    <section class="a4-section" style="margin-top:12px;page-break-inside:avoid;">
      <table>
        <thead>
          <tr>
            <th colspan="4" style="background:#0f766e;color:#fff;">
              Supplementary Quote Variance Schedule (Original vs Strip-Down Revised)
            </th>
          </tr>
          <tr>
            <th>Category</th>
            <th class="num">Original Locked</th>
            <th class="num">Revised Total</th>
            <th class="num">Net Supplementary Delta</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Total (Ex-GST)</td>
            <td class="num">{formatAud(estimate.supBaseline.exGstCents)}</td>
            <td class="num">{formatAud(totals.exGstCents)}</td>
            <td class="num" style="font-weight:700;">{supDeltaEx >= 0 ? '+' : ''}{formatAud(supDeltaEx)}</td>
          </tr>
          <tr>
            <td>Australian GST (10%)</td>
            <td class="num">{formatAud(estimate.supBaseline.gstCents)}</td>
            <td class="num">{formatAud(totals.gstCents)}</td>
            <td class="num">{supDeltaGst >= 0 ? '+' : ''}{formatAud(supDeltaGst)}</td>
          </tr>
          <tr class="subtotal-row">
            <td>Grand Total (Inc-GST)</td>
            <td class="num">{formatAud(estimate.supBaseline.grandTotalCents)}</td>
            <td class="num">{formatAud(totals.grandTotalCents)}</td>
            <td class="num" style="color:#0f766e;">{supDeltaInc >= 0 ? '+' : ''}{formatAud(supDeltaInc)}</td>
          </tr>
          {#if newSupParts.length > 0}
            <tr>
              <td colspan="4" style="font-size:8.5px;color:#334155;">
                <strong>Additional Strip-Down Parts Identified:</strong>
                {newSupParts.map((p) => `${p.partNo} (${p.description} — ${formatAud(p.unitPriceCents)})`).join(' · ')}
              </td>
            </tr>
          {/if}
        </tbody>
      </table>
    </section>
  {/if}

  {#if estimate.afcaValuation && (estimate.afcaValuation.redbookAudCents > 0 || estimate.afcaValuation.glassGuideAudCents > 0 || estimate.afcaValuation.comp1AudCents > 0 || estimate.afcaValuation.ppsrCertNo)}
    {@const v = estimate.afcaValuation}
    {@const pavVals = [v.redbookAudCents, v.glassGuideAudCents, v.comp1AudCents, v.comp2AudCents, v.comp3AudCents].filter((x) => x > 0).sort((a, b) => a - b)}
    {@const medianPav = pavVals.length === 0 ? 0 : pavVals.length % 2 === 1 ? pavVals[Math.floor(pavVals.length / 2)] : Math.round((pavVals[pavVals.length / 2 - 1] + pavVals[pavVals.length / 2]) / 2)}
    <section class="a4-section" style="margin-top:12px;page-break-inside:avoid;">
      <table>
        <thead>
          <tr>
            <th colspan="4" style="background:#1e293b;color:#fff;">
              AFCA &amp; Court Total-Loss Market Valuation (PAV Triangulation) + PPSR / WOVR Compliance
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>RedBook Guide PAV:</strong> {v.redbookAudCents ? formatAud(v.redbookAudCents) : 'N/A'}</td>
            <td><strong>Glass's Guide PAV:</strong> {v.glassGuideAudCents ? formatAud(v.glassGuideAudCents) : 'N/A'}</td>
            <td><strong>Median Market PAV:</strong> {medianPav ? formatAud(medianPav) : 'N/A'}</td>
            <td><strong>Repair / PAV Ratio:</strong> {medianPav ? `${((totals.grandTotalCents / medianPav) * 100).toFixed(1)}%` : 'N/A'}</td>
          </tr>
          <tr>
            <td><strong>PPSR Cert #:</strong> {v.ppsrCertNo || 'Pending'}</td>
            <td><strong>Encumbrance:</strong> {v.ppsrEncumbrance}</td>
            <td><strong>WOVR Status:</strong> {v.wovrStatus}</td>
            <td><strong>Jurisdiction:</strong> {v.wovrState}</td>
          </tr>
          {#if v.comp1AudCents > 0 || v.comp2AudCents > 0 || v.comp3AudCents > 0}
            <tr>
              <td colspan="4" style="font-size:8.5px;color:#334155;">
                <strong>AU Market Comparables:</strong>
                {[
                  v.comp1AudCents > 0 ? `#1 ${v.comp1Desc || 'AU Listing'} (${formatAud(v.comp1AudCents)})` : '',
                  v.comp2AudCents > 0 ? `#2 ${v.comp2Desc || 'AU Listing'} (${formatAud(v.comp2AudCents)})` : '',
                  v.comp3AudCents > 0 ? `#3 ${v.comp3Desc || 'AU Listing'} (${formatAud(v.comp3AudCents)})` : '',
                ].filter(Boolean).join(' · ')}
              </td>
            </tr>
          {/if}
        </tbody>
      </table>
    </section>
  {/if}

  {#if docMode === 'court-pack' && estimate.parts.length > 0}
    <section class="a4-section" style="margin-top:12px;page-break-inside:avoid;">
      <table>
        <thead>
          <tr>
            <th colspan="5" style="background:#0f172a;color:#fff;">
              OEM &amp; Australian Market Price Evidence Schedule (Letter of Demand / Legal Verification)
            </th>
          </tr>
          <tr>
            <th>Part No.</th>
            <th>Description</th>
            <th>Supply</th>
            <th>Verified AU Supplier / Source</th>
            <th class="num">Unit Ex-GST</th>
          </tr>
        </thead>
        <tbody>
          {#each estimate.parts as part (part.id)}
            <tr>
              <td class="mono">{part.partNo}</td>
              <td>{part.description}</td>
              <td>{part.supplyType}</td>
              <td style="font-size:9px;word-break:break-all;">
                {part.supplier || 'AU Supplier'}{part.sourceUrl ? ` — ${part.sourceUrl}` : ''}
              </td>
              <td class="num">{formatAud(part.unitPriceCents)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  {/if}

  <section style="margin-top:14px;padding-top:10px;border-top:1px dashed #cbd5e1;display:grid;grid-template-columns:1fr 1fr;gap:18px;font-size:10px;color:#334155;page-break-inside:avoid;">
    <div>
      <div style="font-weight:700;margin-bottom:18px;">Assessor / Estimator Sign-Off:</div>
      <div style="border-bottom:1px solid #94a3b8;margin-bottom:4px;"></div>
      <div style="color:#64748b;">{estimate.header.estimator || workshop.businessName || 'Authorised Motor Assessor'} · Date: {estimate.header.quoteDate}</div>
    </div>
    <div>
      <div style="font-weight:700;margin-bottom:18px;">Insurer / Owner Repair Authority:</div>
      <div style="border-bottom:1px solid #94a3b8;margin-bottom:4px;"></div>
      <div style="color:#64748b;">Subject to strip-down supplementary inspection under MVIRI Code</div>
    </div>
  </section>

  {#if activeFooterNote}
    <section class="a4-brand-footer-note">
      {activeFooterNote}
    </section>
  {/if}

  <footer class="a4-footer" style="flex-direction:column;gap:0.25rem;align-items:stretch;">
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
      <span>{docMode === 'tax-invoice' ? 'TAX INVOICE' : 'Quote ID'}: {estimate.header.estimateNo} · Integrity Hash: {totals.integrityHashHex}</span>
      <span>All amounts in AUD · {docMode === 'tax-invoice' ? 'Total price includes 10% Australian GST' : '10% Australian GST'}</span>
    </div>
    <div style="font-size:9px;color:#64748b;line-height:1.35;">
      Prepared in accordance with the Australian Motor Vehicle Insurance and Repair Industry (MVIRI) Code of Conduct, AS 5732:2022 (EV/Hybrid HV safety where applicable), ATO 10% GST &amp; Australian Consumer Law. Subject to hidden strip-down supplementary variance; verify final VIN-specific OEM RRP and Austroads WOVR status prior to authorisation.
    </div>
  </footer>
</article>
