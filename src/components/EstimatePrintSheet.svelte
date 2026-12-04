<script lang="ts">
  import type { Estimate, QuoteTotals, WorkshopProfile } from '../lib/types';
  import { formatAud, formatHours, formatPlainAud } from '../lib/wasmEngine';
  import type { SmashWasmEngine } from '../lib/wasmEngine';

  interface Props {
    estimate: Estimate;
    workshop: WorkshopProfile;
    totals: QuoteTotals;
    engine: SmashWasmEngine;
  }

  let { estimate, workshop, totals, engine }: Props = $props();
</script>

<article class="a4-sheet" aria-label="Printable Australian Smash Repairs Estimate">
  <header class="a4-header">
    <div class="a4-header__business">{workshop.businessName || 'WORKSHOP NAME'}</div>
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
      <div class="a4-header__meta">ABN: {workshop.abn}</div>
    {/if}
  </header>

  <div class="a4-estimate-no">
    Estimate No: <span>{estimate.header.estimateNo || 'DRAFT'}</span>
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
    <div>Total</div>
    <div>{formatAud(totals.exGstCents)}</div>

    <div>GST</div>
    <div>{formatAud(totals.gstCents)}</div>

    <div class="grand-label">Grand Total</div>
    <div class="grand-val">{formatAud(totals.grandTotalCents)}</div>

    {#if totals.excessCents > 0}
      <div>Less Policy Excess</div>
      <div>-{formatAud(totals.excessCents)}</div>

      <div>Net Insurer Payable</div>
      <div>{formatAud(totals.netInsurerCents)}</div>
    {/if}
  </div>

  <footer class="a4-footer">
    <span>Quote ID: {estimate.header.estimateNo} · Integrity Hash: {totals.integrityHashHex}</span>
    <span>All amounts in AUD · 10% Australian GST</span>
  </footer>
</article>
