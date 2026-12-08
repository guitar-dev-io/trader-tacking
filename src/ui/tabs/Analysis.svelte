<script lang="ts">
  import { PANEL_H, STAT } from '../../ui/chrome/panel';
  // One panel of the วิเคราะห์ tab, chosen by `part`: market structure, the active/last signal card, or the
  // back-test table. Data: S.A (from runAnalysis in app-analysis.ts); `analysisTick` re-renders.
  import Icon from '../Icon.svelte';
  import { analysisTick } from './analysis-view';
  import BacktestStats from '../backtest/BacktestStats.svelte';
  import * as BT from '../../core/backtest-stats';
  import { S, fmt, tf } from '../../app/app-core';
  import { AN } from '../../legacy/core';
  import { ui } from '../registry';
  import { cn } from '../../lib/utils';
  import { Badge } from '../../lib/components/ui/badge';

  interface Api { activeSignal: () => any; SETUP_TH: Record<string, string>; pct: (v: number | null) => string; rr: (v: number | null) => string }
  let { part, api }: { part: 'trend' | 'signal' | 'stats'; api: Api } = $props();
  const PAT = AN.PAT as Record<string, { name: string }>;
  const resTH = (r: string) => ({ win: 'ชนะ', loss: 'แพ้', open: 'ยังไม่จบ', expired: 'หมดเวลา' } as Record<string, string>)[r];

  const v = $derived.by(() => {
    $analysisTick;
    const A = S.A; if (!A) return null;
    return { note: ui.trust?.note() ?? null, A, tr: A.lastTrend, ev: A.lastEvent, sym: S.symbol, tfl: tf().label, s: api.activeSignal(), last: A.signals[A.signals.length - 1], learnOnly: S.an.learnOnly };
  });
  import { SMALL, TRUST, WRCI } from '../backtest/ui';
</script>

{#snippet card(x: any, active: boolean)}
  {@const buy = x.dir === 1}
  {@const lr = x.learned}
  <div class={cn('sig-card mt-1 rounded-lg border p-2.5 shadow-xs', buy ? 'buy border-up/40 bg-up/8' : 'sell border-down/40 bg-down/8', active && v!.learnOnly && lr !== 'good' && 'dim opacity-55')}>
    <div class="sig-head flex items-center justify-between"><span class="text-lg font-bold {buy ? 'up text-up' : 'down text-down'}">{buy ? '▲ BUY' : '▼ SELL'}</span>
      <small class="text-2xs text-muted-foreground">{api.SETUP_TH[x.setup]} · {PAT[x.pattern].name}</small></div>
    <div class="lv my-2 grid grid-cols-[auto_1fr_auto] gap-x-2.5 gap-y-0.5 rounded-md bg-background/60 px-2 py-1.5 tabular-nums [&>span:nth-child(3n)]:text-right [&>span:nth-child(3n)]:text-muted-foreground">
      <span>Entry</span><b>{fmt(x.entry)}</b><span>ราคาปิดแท่งสัญญาณ</span>
      <span class="down text-down">SL</span><b>{fmt(x.sl)}</b><span>-{fmt(x.risk)} (1R)</span>
      <span class="up text-up">TP1</span><b>{fmt(x.tp1)}</b><span>1R</span>
      <span class="up text-up">TP2</span><b>{fmt(x.tp2)}</b><span>2R</span>
      {#if x.tpS != null}<span class="up text-up">เป้าโครงสร้าง</span><b>{fmt(x.tpS)}</b><span>{(Math.abs(x.tpS - x.entry) / x.risk).toFixed(1)}R</span>{/if}
    </div>
    <div class="text-xs">โหมดเรียนรู้: <Badge variant={lr === 'good' ? 'up' : lr === 'bad' ? 'down' : 'outline'} class="badge {lr} align-middle">{#if lr === 'good'}<Icon name="circle-check" size={13} />สถิติผ่าน{:else if lr === 'bad'}<Icon name="circle-x" size={13} />สถิติไม่ผ่าน{:else}… ตัวอย่างยังน้อย{/if}</Badge>
      <span class="text-muted-foreground" data-prior> (ก่อนหน้า: ถึง TP2 {BT.wrText(x.prior.w2, x.prior.n)} · {api.rr(x.prior.exp)})</span></div>
    <ol class="reasons mt-1.5 mb-0 pl-[18px] leading-relaxed text-text-2">{#each x.reasons as r}<li>{r}</li>{/each}</ol>
    {#if !active}<div class="mt-1.5 text-xs text-muted-foreground">ผล: TP1 {resTH(x.r1)} · TP2 {resTH(x.r2)} · {v!.A.n - 1 - x.idx} แท่งที่แล้ว</div>{/if}
  </div>
{/snippet}
{#snippet row(name: string, st: any, bold = false)}
  {@const c1 = BT.wrCell(st.w1, st.n)}{@const c2 = BT.wrCell(st.w2, st.n)}
  <tr class={c1.small ? 'small' : ''}><td>{#if bold}<b>{name}</b>{:else}{name}{/if}{#if c1.small && st.n}<small class={SMALL} title={BT.SMALL_TEXT}>n&lt;{BT.SMALL_N}</small>{/if}</td><td>{st.n}</td><td>{api.pct(st.wr1)}<br><span class={WRCI}>{c1.ci}</span></td><td>{api.pct(st.wr2)}<br><span class={WRCI}>{c2.ci}</span></td><td class={st.exp > 0 ? 'up' : st.exp < 0 ? 'down' : ''}>{api.rr(st.exp)}</td></tr>
{/snippet}

{#if v && v.note && part !== 'stats'}<div class={TRUST} data-trust-note><Icon name="triangle-alert" size={13} />{v.note}</div>{/if}
{#if part === 'trend'}
  {#if !v}<p class="muted">ต้องมีข้อมูลกราฟอย่างน้อย 50 แท่ง</p>
  {:else}
    <div class={PANEL_H}>โครงสร้างตลาด · {v.sym} {v.tfl}</div>
    <div>เทรนด์: <b class={v.tr === 1 ? 'up' : v.tr === -1 ? 'down' : ''}>{v.tr === 1 ? 'ขาขึ้น' : v.tr === -1 ? 'ขาลง' : 'ยังไม่ชัด'}</b></div>
    {#if v.ev}<div>ล่าสุด: <b>{v.ev.type}</b> {v.ev.dir === 1 ? 'ขึ้น' : 'ลง'} ทะลุ {fmt(v.ev.price)} ({v.A.n - 1 - v.ev.idx} แท่งก่อน)</div>{/if}
    <div>สวิงล่าสุด: {#each v.A.swings.slice(-4) as s, i}{#if i} → {/if}<span>{s.label}</span>{:else}—{/each}</div>
  {/if}
{:else if part === 'signal'}
  {#if v}
    {#if v.s}<div class={PANEL_H}>สัญญาณที่ยังเปิดอยู่</div>{@render card(v.s, true)}
    {:else}<div class={PANEL_H}>สัญญาณ</div><p class="muted">ตอนนี้ยังไม่มีสัญญาณใหม่ (รอแท่งเทียนกลับตัวที่โซน/ตามเทรนด์)</p>
      {#if v.last}<div class={cn(PANEL_H, 'mt-2')}>สัญญาณล่าสุด</div>{@render card(v.last, false)}{/if}
    {/if}
  {/if}
{:else if v}
  {@const st = v.A.stats}
  <div class={PANEL_H}>ทดสอบย้อนหลัง ({v.A.n} แท่ง · {v.sym} {v.tfl})</div>
  <table class={STAT}><thead><tr><th>กลุ่ม</th><th>ไม้</th><th>TP1</th><th>TP2</th><th>เฉลี่ย</th></tr></thead><tbody>
    {@render row('ทั้งหมด', st.all, true)}{@render row('เฉพาะที่ผ่านโหมดเรียนรู้', st.learned, true)}
    {#each Object.entries(st.bySetup) as [k, s]}{@render row(api.SETUP_TH[k], s)}{/each}
    {#each Object.entries(st.byPattern) as [k, s]}{@render row('· ' + PAT[k].name, s)}{/each}
  </tbody></table>
  <p class="muted">TP1/TP2 = อัตราชนะ (ถึง TP ก่อน SL) ใต้ตัวเลข = ช่วงความเชื่อมั่น 95% · n&lt;{BT.SMALL_N} = {BT.SMALL_TEXT} · เฉลี่ย = กำไรเฉลี่ยต่อไม้ถ้าถือถึง TP2 (หน่วย R, ก่อนหักต้นทุน) · โดน SL และ TP ในแท่งเดียวกันนับเป็นแพ้</p>
  <BacktestStats trades={BT.signalTrades(v.A.signals, S.candles.slice(0, v.A.n).map((c: any) => c.close), v.A.opt.rr2, v.A.opt.maxBars)} nBars={v.A.n} digits={S.digits[S.symbol] ?? 2} symbol={v.sym} label="สัญญาณทั้งหมด: ถือถึง TP2 / SL / หมดเวลา" />
{/if}
