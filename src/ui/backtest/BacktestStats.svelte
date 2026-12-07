<script lang="ts">
  import { PANEL_H } from '../../ui/chrome/panel';
  import { cn } from '../../lib/utils';
  // Honest back-test block: before / after costs, in-sample (first 70% of the bars) / out-of-sample (last 30%),
  // n + Wilson 95% CI on every win rate, expectancy (R), profit factor, max consecutive losses, max drawdown (R),
  // the cost assumptions (editable; spread defaults to the live median spread) and the disclaimer.
  import Icon from '../Icon.svelte';
  import * as BT from '../../core/backtest-stats';
  import type { BtTrade, Summary } from '../../core/backtest-stats';
  import { costCfg, resolveCosts } from './costs';

  let { trades, nBars, digits = 2, symbol, label = 'ทดสอบย้อนหลังแบบตรงไปตรงมา' }: { trades: BtTrade[]; nBars: number; digits?: number; symbol?: string; label?: string } = $props();
  const h = $derived.by(() => { void $costCfg; const rc = resolveCosts(symbol); return { ...BT.honest(trades, nBars, rc.costs), from: rc.spreadFrom }; });
  const f = (v: number) => Number(v).toFixed(digits);
  const num = (e: Event) => { const v = parseFloat((e.currentTarget as HTMLInputElement).value); return isFinite(v) && v >= 0 ? v : 0; };
  const rows = $derived<[string, Summary, string][]>([
    ['ก่อนหักต้นทุน', h.all.gross, 'all-gross'], ['หลังหักต้นทุน', h.all.net, 'all-net'],
    [`ช่วงแรก ${Math.round(h.splitPct * 100)}% ของแท่ง`, h.is.net, 'is'], [`ช่วงหลัง ${Math.round((1 - h.splitPct) * 100)}% (นอกตัวอย่าง)`, h.oos.net, 'oos'],
  ]);
  const cls = (v: number | null) => (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : '');
  import { SMALL, TRUST } from './ui';
</script>

<div class="bt mt-2.5" data-bt>
  <div class={cn(PANEL_H, 'bt-h')}><span><Icon name="chart-column" />{label}</span></div>
  <table class="stat bt-t [&_td_small]:text-[10px] [&_tr.small_td:first-child]:opacity-85"><thead><tr><th></th><th title="จำนวนไม้ที่จบแล้ว">n</th><th title="อัตราชนะ + ช่วงความเชื่อมั่น 95% (Wilson)">ชนะ (95% CI)</th><th title="ค่าเฉลี่ยต่อไม้ หน่วย R">เฉลี่ย</th><th title="Profit factor = กำไรรวม ÷ ขาดทุนรวม">PF</th><th title="แพ้ติดกันมากสุด">แพ้ติด</th><th title="Drawdown สูงสุด หน่วย R">DD</th></tr></thead><tbody>
    {#each rows as [name, s, k]}{@const c = BT.wrCell(s.wins, s.n)}<tr data-row={k} class={s.small ? 'small' : ''}><td>{name}{#if s.small && s.n}<small class={SMALL} title="น้อยกว่า {BT.SMALL_N} ไม้"><Icon name="triangle-alert" size={11} />{BT.SMALL_TEXT}</small>{/if}</td><td>{s.n}</td><td>{c.wr}<small class="muted"> {c.ci}</small></td><td class={cls(s.expectancy)}>{BT.rr(s.expectancy)}</td><td>{BT.pf(s.profitFactor)}</td><td>{s.maxConsecLosses}</td><td class={s.maxDrawdown > 0 ? 'down' : ''}>{s.n ? '-' + s.maxDrawdown.toFixed(1) + 'R' : '—'}</td></tr>{/each}
  </tbody></table>
  {#if h.overfit.flag}<div class="{TRUST} bt-overfit" data-overfit><Icon name="triangle-alert" size={13} />อาจ overfit: ผลช่วงแรกกับช่วงหลังต่างกันมาก — {h.overfit.why.join(' · ')}</div>
  {:else if h.overfit.why.length}<p class="muted bt-note my-1 text-xs">{h.overfit.why.join(' · ')}</p>{/if}
  <details class="bt-costs my-1.5 text-sm"><summary class="cursor-pointer text-muted-foreground">ต้นทุนที่หัก: {f(BT.costPrice(h.costs))} ต่อรอบ{#if h.costR != null} (≈ {h.costR.toFixed(2)}R ต่อไม้){/if} · สเปรด {f(h.costs.spread)} {h.from === 'live' ? '(ค่ากลางสเปรดสด)' : h.from === 'manual' ? '(กำหนดเอง)' : '(ยังไม่มีข้อมูลสเปรด — ใส่เองได้)'}</summary>
    <div class="bt-in mt-1.5 flex flex-wrap gap-2 [&_input]:w-[90px] [&_label]:flex [&_label]:flex-col [&_label]:gap-0.5 [&_label]:text-xs">
      <label>สเปรด<input type="number" min="0" step="any" data-cost="spread" placeholder="อัตโนมัติ" value={$costCfg.spread ?? ''} onchange={(e) => { const v = (e.currentTarget as HTMLInputElement).value; costCfg.update((c) => ({ ...c, spread: v === '' ? null : num(e) })); }}></label>
      <label>คอมมิชชั่น/รอบ<input type="number" min="0" step="any" data-cost="commission" value={$costCfg.commission} onchange={(e) => costCfg.update((c) => ({ ...c, commission: num(e) }))}></label>
      <label>Slippage/ข้าง<input type="number" min="0" step="any" data-cost="slippage" value={$costCfg.slippage} onchange={(e) => costCfg.update((c) => ({ ...c, slippage: num(e) }))}></label>
    </div><p class="muted bt-note my-1 text-xs">หน่วยเป็นราคา (เช่น ทองคำ 0.25 = 25 จุด) · สเปรดว่าง = ใช้ค่ากลางของสเปรดสดล่าสุด · ต้นทุนรวม = สเปรด + คอมมิชชั่น + slippage × 2</p></details>
  <p class="muted bt-note my-1 text-xs">ไม่มีการมองอนาคต: ใช้โซน/สัญญาณหลังแท่งที่ยืนยันปิดแล้วเท่านั้น · ไม้ที่ยังไม่จบไม่นับ · หมดเวลาคิดตามราคาปิด · {BT.DISCLAIMER}</p>
</div>
