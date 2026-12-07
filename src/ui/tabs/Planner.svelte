<script lang="ts">
  import { PANEL_H } from '../../ui/chrome/panel';
  // "คำนวณ" tab: position size / scale-in calculator. The maths stays in planner.ts (computePlan & friends);
  // this component renders S.plan and writes user input back into it. `tick` re-renders after outside changes
  // (symbol switch, quotes, Claude's `plan` command → renderPlanner()).
  import Icon from '../Icon.svelte';
  import { plannerTick } from './planner-view';
  import { S, fmt } from '../../app/app-core';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  import { Checkbox } from '../../lib/components/ui/checkbox';
  import { Input } from '../../lib/components/ui/input';
  import { Label } from '../../lib/components/ui/label';
  import { NativeSelect } from '../../lib/components/ui/native-select';
  import * as Table from '../../lib/components/ui/table';

  interface Api {
    computePlan: () => any; autoVpp: (s: string) => number | null; vppInfo: () => { v: number | null; src: 'manual' | 'ea' | 'auto' }; contractSize: (s: string) => number; isCentAcct: () => boolean; CUR: () => string;
    money: (v: number | null | undefined) => string; lotFmt: (x: number, step: number) => string; pointSize: () => number; toPts: (d: number) => number;
    savePlan: () => void; changed: () => void; activeSignal: () => any;
  }
  let { api }: { api: Api } = $props();

  const v = $derived.by(() => {
    $plannerTick;
    const p = S.plan, r = api.computePlan(), step = +p.lotStep || 0.01, q = S.quotes[S.symbol], vi = api.vppInfo(), av = vi.src === 'ea' ? vi.v : api.autoVpp(S.symbol), ea = vi.src === 'ea';
    const e = parseFloat(p.entry), sl = parseFloat(p.sl), tp1 = parseFloat(p.tp1);
    return { p, r, step, q, av, ea, cent: api.isCentAcct(), cur: api.CUR(), sym: S.symbol, contract: api.contractSize(S.symbol), pt: api.pointSize(),
      slPts: isFinite(e) && isFinite(sl) ? api.toPts(e - sl) : '', tpPts: isFinite(e) && isFinite(tp1) ? api.toPts(tp1 - e) : '',
      spPts: parseFloat(p.spacing) > 0 ? api.toPts(parseFloat(p.spacing)) : '', last: r.rows.length ? r.rows[r.rows.length - 1] : null,
      hasTrail: r.rows.some((x: any) => x.trailSL != null), slDist: Math.abs(e - sl) };
  });
  const usdOf = (x: number | null | undefined) => (v.cent && x != null && isFinite(x) ? `≈ $${(Math.abs(x) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '');

  // ---- input → S.plan
  const set = (k: string, val: unknown) => { S.plan[k] = val; api.savePlan(); api.changed(); };
  const dirN = () => (S.plan.side === 'buy' ? 1 : -1);
  function entryNow() {
    const p = S.plan, e = parseFloat(p.entry); if (isFinite(e)) return e;
    const qq = S.quotes[S.symbol]; if (!qq) return null; p.entry = fmt(p.side === 'buy' ? qq.ask : qq.bid); return parseFloat(p.entry);
  }
  function setSlPts(n: number) { const e = entryNow(); if (e == null || !(n > 0)) return; S.plan.sl = fmt(e - dirN() * n * api.pointSize()); api.savePlan(); api.changed(); }
  function setTpPts(n: number) {
    const e = entryNow(); if (e == null || !(n > 0)) return; const p = S.plan;
    p.tp1 = fmt(e + dirN() * n * api.pointSize()); if (isFinite(parseFloat(p.sl))) p.tp2 = fmt(e + dirN() * 2 * n * api.pointSize()); api.savePlan(); api.changed();
  }
  function setSpPts(n: number) { S.plan.spacing = n > 0 ? fmt(n * api.pointSize()) : ''; api.savePlan(); api.changed(); }
  function now() { const qq = S.quotes[S.symbol]; if (!qq) return; S.plan.entry = fmt(S.plan.side === 'buy' ? qq.ask : qq.bid); api.savePlan(); api.changed(); }
  function fromSignal() {
    const s = api.activeSignal() || (S.A && S.A.signals[S.A.signals.length - 1]); if (!s) return;
    Object.assign(S.plan, { side: s.dir === 1 ? 'buy' : 'sell', entry: fmt(s.entry), sl: fmt(s.sl), tp1: fmt(s.tp1), tp2: fmt(s.tp2) }); api.savePlan(); api.changed();
  }
  function atrSl() {
    const a = S.A && S.A.atr[S.A.n - 1], e = parseFloat(S.plan.entry); if (!a || !isFinite(e)) return;
    S.plan.sl = fmt(e - dirN() * 1.5 * a); api.savePlan(); api.changed();
  }
  function rrTp() {
    const e = parseFloat(S.plan.entry), s = parseFloat(S.plan.sl); if (!isFinite(e) || !isFinite(s)) return;
    S.plan.tp1 = fmt(e + (e - s)); S.plan.tp2 = fmt(e + 2 * (e - s)); api.savePlan(); api.changed();
  }
  // recompute the plan at the per-trade rule: % of the planner's ทุน, or the rule's money when measured on the MT5 balance
  function fitRule() {
    const c = v.r.rule; if (!c) return;
    if (c.src === 'plan') Object.assign(S.plan, { riskMode: 'pct', risk: String(c.pct) });
    else Object.assign(S.plan, { riskMode: 'amt', risk: String(Math.floor(c.limit * 100) / 100) });
    api.savePlan(); api.changed();
  }
  const val = (ev: Event) => (ev.currentTarget as HTMLInputElement).value;

  // looks (Tailwind): a segmented control, a labelled field, section headings
  const SEG = 'seg flex w-full rounded-md border bg-muted p-0.5';
  const SEG_BTN = 'h-7 flex-1 rounded-[5px] px-2 text-sm text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground';
  const segOn = (cls?: string) => cn('on', cls, cls === 'buy' ? 'bg-up text-white hover:bg-up hover:text-white' : cls === 'sell' ? 'bg-down text-white hover:bg-down hover:text-white' : 'bg-background text-foreground shadow-sm hover:bg-background dark:bg-hover dark:hover:bg-hover');
  const FIELD = 'flex min-w-0 flex-col gap-1 text-xs text-muted-foreground';
  const H4 = 'mt-4 mb-2 text-sm font-semibold text-foreground';
</script>

{#snippet seg(k: string, opts: [string, string, string?][])}
  <div class={SEG}>{#each opts as [val, t, cls]}<Button variant="ghost" data-seg={k} data-v={val} class={cn(SEG_BTN, v.p[k] === val && segOn(cls))} onclick={() => set(k, val)}>{t}</Button>{/each}</div>
{/snippet}
{#snippet inp(k: string, lbl: string, ph = '')}
  <label class={FIELD}>{lbl}<Input data-k={k} type="number" step="any" value={v.p[k]} placeholder={ph} class="tabular-nums" onchange={(e) => set(k, val(e))} /></label>
{/snippet}

<div class={PANEL_H}>เครื่องคำนวณขนาดไม้ / จุดเติม · {v.sym}</div>
{@render seg('side', [['buy', '▲ Buy', 'buy'], ['sell', '▼ Sell', 'sell']])}
<div class="mt-2">{@render seg('account', [['auto', 'บัญชี: อัตโนมัติ'], ['std', 'มาตรฐาน (USD)'], ['cent', 'เซ็นต์ (USC)']])}
  <div class="pl-acct-hint mt-1 text-xs text-muted-foreground">{#if v.p.account === 'auto'}ตรวจจากชื่อ {v.sym}: <b class="text-foreground">{v.cent ? 'บัญชีเซ็นต์' : 'บัญชีมาตรฐาน'}</b> · {/if}{v.cent ? 'ใส่ทุนเป็น USC (10,000 USC = $100) · lot เป็น cent lot (1.00 = 0.01 lot มาตรฐาน)' : 'ทุนเป็น USD · lot มาตรฐาน'}</div></div>
<div class="mt-3 grid grid-cols-2 gap-2">
  {@render inp('balance', `ทุน (${v.cur})`)}
  <label class={FIELD}>ความเสี่ยงต่อแผน<div class="flex"><Input data-k="risk" type="number" step="any" value={v.p.risk} class="min-w-0 rounded-r-none tabular-nums" onchange={(e) => set('risk', val(e))} />
    <div class="flex rounded-r-md border border-l-0 bg-muted p-0.5"><Button variant="ghost" data-seg="riskMode" data-v="pct" class={cn(SEG_BTN, 'h-full px-2', v.p.riskMode === 'pct' && segOn())} onclick={() => set('riskMode', 'pct')}>%</Button><Button variant="ghost" data-seg="riskMode" data-v="amt" class={cn(SEG_BTN, 'h-full px-2', v.p.riskMode === 'amt' && segOn())} onclick={() => set('riskMode', 'amt')}>$</Button></div></div></label>
  {@render inp('entry', 'ราคาเข้า (ไม้แรก)', v.q ? fmt(v.p.side === 'buy' ? v.q.ask : v.q.bid) : '')}
  {@render inp('sl', 'Stop Loss')}
  {@render inp('tp1', 'TP1')}
  {@render inp('tp2', 'TP2')}
</div>
<div class="mt-2 grid grid-cols-2 gap-2">
  <label class={FIELD}>SL เป็นจุด (points)<Input id="pl-slpts" type="number" step="1" min="0" value={v.slPts} placeholder="เช่น 1000" class="tabular-nums" onchange={(e) => setSlPts(+val(e))} /></label>
  <label class={FIELD}>TP เป็นจุด (points)<Input id="pl-tppts" type="number" step="1" min="0" value={v.tpPts} placeholder="เช่น 2000" class="tabular-nums" onchange={(e) => setTpPts(+val(e))} /></label>
</div>
<div class="btns pts mt-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">SL: {#each [300, 500, 1000, 1500, 2000] as n}<Button variant="outline" size="xs" class="tabular-nums" data-slpts={n} onclick={() => setSlPts(n)}>{n}</Button>{/each}<span class="ml-1 basis-full text-2xs">จุด · 1 จุด = {fmt(v.pt)} → 1000 จุด = {fmt(1000 * v.pt)}</span></div>
<div class="btns mt-2 grid grid-cols-2 gap-1.5">
  <Button variant="secondary" size="sm" id="pl-now" onclick={now}>ใช้ราคาตอนนี้</Button><Button variant="secondary" size="sm" id="pl-sig" onclick={fromSignal}>จากสัญญาณล่าสุด</Button><Button variant="secondary" size="sm" id="pl-atr" onclick={atrSl}>SL = 1.5 ATR</Button><Button variant="secondary" size="sm" id="pl-rr" onclick={rrTp}>TP = 1R / 2R</Button>
</div>
<h4 class={H4}>เติมไม้</h4>
{@render seg('mode', [['avg', 'เฉลี่ยต้นทุน (ราคาสวน)'], ['pyramid', 'Pyramid (ราคาไปทางเรา)']])}
<div class="mt-2 grid grid-cols-2 gap-2">
  {@render inp('adds', 'จำนวนไม้เติม', '0')}
  {@render inp('spacing', 'ระยะห่างแต่ละไม้ (ราคา)', v.r.spacing ? fmt(v.r.spacing) : 'อัตโนมัติ')}
  <label class={FIELD}>ระยะห่างเป็นจุด<Input id="pl-sppts" type="number" step="1" min="0" value={v.spPts} placeholder={v.r.spacing ? String(api.toPts(v.r.spacing)) : 'อัตโนมัติ'} class="tabular-nums" onchange={(e) => setSpPts(+val(e))} /></label>
  {#if v.p.mode === 'pyramid'}
    <label class={FIELD}>เลื่อน SL เมื่อเข้าต่อ<NativeSelect data-k="trail" value={v.p.trail || 'none'} wrapClass="w-full" class="text-foreground" onchange={(e) => set('trail', val(e))}><option value="none">ไม่เลื่อน (SL เดิม)</option><option value="prev">ไปที่ราคาไม้ก่อนหน้า</option><option value="be">ไปที่ทุนเฉลี่ย (BE)</option></NativeSelect></label>
  {:else}<span></span>{/if}
  <label class={FIELD}>แบ่ง lot<NativeSelect data-k="weight" value={v.p.weight} wrapClass="w-full" class="text-foreground" onchange={(e) => set('weight', val(e))}><option value="equal">เท่ากันทุกไม้</option><option value="mult">ไม้หลังใหญ่ขึ้น ×</option><option value="down">ไม้หลังเล็กลง ×</option></NativeSelect></label>
  {@render inp('mult', 'ตัวคูณ', '1.5')}
</div>
<h4 class={H4}>สเปกสัญญา</h4>
<div class="grid grid-cols-2 gap-2">
  {@render inp('vpp', `มูลค่า 1.0 ราคา ต่อ 1 lot (${v.cur})`, v.av ? String(v.av) : 'ใส่เอง')}
  {@render inp('lotStep', 'lot step')}
</div>
{#if v.ea}<p class="pl-ea mt-2 flex items-center gap-1 text-xs text-muted-foreground [&>.ic]:text-up" data-vpp-src="ea"><Icon name="check" size={12} />จาก MT5 (tick value ของโบรกเกอร์): {v.sym} ราคาขยับ 1.0 = {v.av != null ? api.money(v.av) : '—'} ต่อ {v.cent ? 'cent lot' : 'lot'}</p>
{:else}<p class="mt-2 text-xs leading-relaxed text-muted-foreground" data-vpp-src="auto">อัตโนมัติ: {v.sym} 1 lot = {v.contract.toLocaleString()} หน่วย{#if v.av} → ราคาขยับ 1.0 = {v.cent ? v.av.toLocaleString() + ' USC ต่อ cent lot' : '$' + v.av.toLocaleString() + ' ต่อ lot'}{/if}{v.cent ? ' (บัญชีเซ็นต์: 1 cent lot = 1/100 ของ lot มาตรฐาน)' : ''} · ตรวจกับสเปกโบรกเกอร์อีกครั้ง</p>{/if}
{#each v.r.warn as w}<div class="warn my-1.5 flex items-start gap-1.5 rounded-md bg-warn-bg px-2.5 py-1.5 text-xs text-warn-fg [&>.ic]:mt-px [&>.ic]:flex-none"><Icon name="triangle-alert" size={14} />{w}</div>{/each}
{#if v.r.rule}
  <div class={cn('pl-rule my-2 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-sm leading-snug [&>.ic]:mt-0.5 [&>.ic]:flex-none', v.r.rule.over ? 'over border-down bg-down/10 text-foreground [&>.ic]:text-down' : 'ok text-muted-foreground [&>.ic]:text-up')} data-risk-plan={v.r.rule.over ? 'over' : 'ok'} data-max-lot={v.r.rule.maxLot ?? ''}>
    <Icon name={v.r.rule.over ? 'shield' : 'shield-check'} size={14} />
    <div>{#if v.r.rule.over}<b>ก่อนไปเปิดใน MT5:</b> {/if}{v.r.rule.msg}
      <small class="mt-0.5 block text-2xs text-muted-foreground">{v.r.rule.src === 'mt5' ? 'วัดกับ Balance จริงใน MT5' : 'วัดกับทุนที่ใส่ในเครื่องคำนวณ'} {api.money(v.r.rule.bal)} · กฎนี้ใช้เตือนเท่านั้น ไม่ได้ส่งออเดอร์ให้เอง</small>
      {#if v.r.rule.over}<Button size="xs" variant="outline" class="mt-1.5" data-risk-fit onclick={fitRule}>คำนวณใหม่ให้อยู่ในกฎ ({v.r.rule.pct}%)</Button>{/if}</div>
  </div>
{/if}
{#if v.r.rows.length}
  <div class="sum mt-3 grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1 rounded-lg border bg-muted px-2.5 py-2 tabular-nums [&>b]:text-right [&>span]:text-muted-foreground [&>span.down]:text-down [&>span.up]:text-up [&>b.down]:text-down [&>b.up]:text-up">
    <span>ความเสี่ยงที่ตั้ง</span><b>{api.money(v.r.risk)}{#if usdOf(v.r.risk)} <small class="pl-cent text-primary">{usdOf(v.r.risk)}</small>{/if}</b>
    <span>lot รวม (ทุกไม้)</span><b>{api.lotFmt(v.r.totalLot, v.step)}{#if v.cent} cent lot <small class="pl-cent text-primary">= {(v.r.totalLot / 100).toFixed(4)} lot มาตรฐาน</small>{/if}</b>
    <span>ต้นทุนเฉลี่ย / จุดคุ้มทุน</span><b>{fmt(v.r.avg)}</b>
    <span class="down">ขาดทุนถ้าโดน SL (ครบทุกไม้)</span><b class="down">{api.money(v.r.maxLoss)}{#if usdOf(v.r.maxLoss)} <small class="pl-cent text-primary">{usdOf(v.r.maxLoss)}</small>{/if} ({((v.r.maxLoss / v.p.balance) * 100).toFixed(2)}%)</b>
    {#if v.last.tp1 != null}<span class="up">กำไรที่ TP1 (ครบทุกไม้)</span><b class="up">{api.money(v.last.tp1)}</b>{/if}
    {#if v.last.tp2 != null}<span class="up">กำไรที่ TP2 (ครบทุกไม้)</span><b class="up">{api.money(v.last.tp2)}</b>{/if}
    {#if v.r.firstOnly.tp2 != null}<span>ถ้าได้แค่ไม้แรก → TP2</span><b>{api.money(v.r.firstOnly.tp2)} · RR {(v.r.firstOnly.tp2 / -v.r.firstOnly.slLoss).toFixed(2)}</b>{/if}
  </div>
  <div class="mt-1.5 text-xs text-muted-foreground">ระยะ SL ไม้แรก: <b class="text-foreground">{api.toPts(parseFloat(v.p.entry) - parseFloat(v.p.sl)).toLocaleString()} จุด</b> ({fmt(v.slDist)}) · ทุก 0.01 lot เสีย {api.money(v.slDist * v.r.v * 0.01)}</div>
  <Table.Root class="mt-2 text-xs [&_td]:text-right [&_td:first-child]:text-left [&_th]:text-right [&_th:first-child]:text-left [&_td.up]:text-up [&_td.down]:text-down">
    <Table.Header><Table.Row class="hover:bg-transparent"><Table.Head class="px-1">#</Table.Head><Table.Head class="px-1">ราคา</Table.Head><Table.Head class="px-1">ระยะ (จุด)</Table.Head><Table.Head class="px-1">lot</Table.Head><Table.Head class="px-1">รวม</Table.Head><Table.Head class="px-1">เฉลี่ย</Table.Head><Table.Head class="px-1">โดน SL</Table.Head>{#if v.hasTrail}<Table.Head class="px-1">SL เลื่อน</Table.Head>{/if}<Table.Head class="px-1">TP2</Table.Head></Table.Row></Table.Header>
    <Table.Body>
    {#each v.r.rows as x}
      <Table.Row class="border-b-0 border-t border-border/70"><Table.Cell class="px-1 py-1">{x.i + 1}</Table.Cell><Table.Cell class="px-1 py-1">{fmt(x.price)}</Table.Cell><Table.Cell class="px-1 py-1">{x.i ? (x.dist >= 0 ? '+' : '-') + api.toPts(x.dist) : '—'}</Table.Cell><Table.Cell class="px-1 py-1">{api.lotFmt(x.lot, v.step)}</Table.Cell><Table.Cell class="px-1 py-1">{api.lotFmt(x.cumLot, v.step)}</Table.Cell>
        <Table.Cell class="px-1 py-1">{fmt(x.avg)}</Table.Cell><Table.Cell class="down px-1 py-1">{api.money(x.slLoss)}</Table.Cell>{#if v.hasTrail}<Table.Cell class="{x.trailPnl >= 0 ? 'up' : 'down'} px-1 py-1" title="SL ใหม่ {x.trailSL != null ? fmt(x.trailSL) : ''}">{x.trailSL != null ? api.money(x.trailPnl) : '—'}</Table.Cell>{/if}<Table.Cell class="up px-1 py-1">{api.money(x.tp2)}</Table.Cell></Table.Row>
    {/each}
    </Table.Body>
  </Table.Root>
  <p class="mt-1.5 text-2xs leading-relaxed text-muted-foreground">แต่ละแถว = ผลถ้าได้ไม้ถึงแถวนั้น (ไม้ 1..n) · ระยะ = ห่างจากไม้แรก (จุด) · โดน SL = กรณีแย่สุดด้วย SL เดิม{v.hasTrail ? ' · SL เลื่อน = ผลถ้าเลื่อน SL ตามแล้วโดนหลังเข้าต่อไม้นั้น' : ''}</p>
{/if}
<Label class="chk mt-3"><Checkbox id="pl-show" checked={v.p.show} onchange={(e) => { S.plan.show = (e.currentTarget as HTMLInputElement).checked; api.savePlan(); api.changed(); }} /> แสดงแผนบนกราฟ</Label>
<p class="disclaimer m-0 mt-2 text-xs leading-normal text-warn-fg">ตัวเลขเป็นการประมาณ ไม่รวมสเปรด/ค่าคอมมิชชัน/swap · ไม่ใช่คำแนะนำการลงทุน</p>
