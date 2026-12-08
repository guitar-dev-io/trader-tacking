<script lang="ts">
  import { PANEL_H, STAT } from '../../ui/chrome/panel';
  // จุดเด้ง (bounce finder) panel of the วิเคราะห์ tab: buy/sell zone cards, the per-type stats table and the
  // liquidity map. Data: S.B (BOUNCE.find in app-bounce.ts); `bounceTick` re-renders.
  import Icon from '../Icon.svelte';
  import { bounceTick } from './bounce-view';
  import { S, fmt, store, tf } from '../../app/app-core';
  import { AN, BOUNCE } from '../../legacy/core';
  import { view } from '../../state';
  import { toast } from '../toast';
  import { ui } from '../registry';
  import BacktestStats from '../backtest/BacktestStats.svelte';
  import * as BT from '../../core/backtest-stats';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';

  let { pct }: { pct: (v: number | null) => string } = $props();
  const PAT = AN.PAT as Record<string, { name: string }>;
  const TYPE = BOUNCE.TYPE as Record<string, { short: string; name: string; sname: string }>;
  const BSTAT: Record<string, [string, string]> = { wait: ['รอราคา', ''], in: ['ราคาอยู่ในโซน · รอแท่งยืนยัน', 'warn'], confirmed: ['ยืนยันแล้ว · เข้าได้', 'ok'] };
  const TYPES = ['ob', 'fvg', 'sr', 'fib', 'sweep'];

  const v = $derived.by(() => {
    $bounceTick;
    const mode = ['buy', 'sell'].includes(S.an.bounceSide) ? S.an.bounceSide : 'both', both = mode === 'both';
    const B = S.B, sides = mode === 'both' ? ['buy', 'sell'] : [mode];
    const order = both ? ['sell', 'buy'] : sides;       // both: sell zones (above price) on top — same as on the chart
    const stRows = B ? order.flatMap((sd: string) => TYPES.map((t) => [sd, t, B.stats[sd][t]] as const).filter((r) => r[2] && r[2].n >= 3)) : [];
    return { note: ui.trust?.note() ?? null, B, mode, both, order, stRows, sym: S.symbol, tfl: tf().label, show: !!S.an.bounce, liq: !!S.an.liquidity, tr: S.A ? S.A.lastTrend : 0, n: S.A ? S.A.n : 0 };
  });
  const saveAn = () => { store.set('an', S.an); view.dirty = true; };
  const side = (m: string) => { S.an.bounceSide = m; saveAn(); bounceTick.update((n) => n + 1); };
  function act(kind: string, sd: string, k: number) {
    const z = S.B && S.B[sd] && S.B[sd][k]; if (!z) return;
    const toCalc = () => { ui.planner?.save(); ui.planner?.render(); view.dirty = true; (document.querySelector('#tabs [data-tab="calc"]') as HTMLElement).click(); };
    if (kind === 'layer' || kind === 'pyr') {
      const lay = kind === 'layer', h = Math.abs(z.hi - z.lo), risk = Math.abs(z.entry - z.sl);
      Object.assign(S.plan, { side: sd, entry: fmt(z.entry), sl: fmt(z.sl), tp1: fmt(z.tp1), tp2: fmt(z.tp2), adds: '2', mode: lay ? 'avg' : 'pyramid',
        spacing: fmt(lay ? Math.max(h / 2, risk * 0.25) : risk), weight: 'equal', trail: lay ? (S.plan.trail || 'none') : 'prev' });
      toCalc();
      toast(lay ? 'แบ่ง 3 ไม้ในโซน: ความเสี่ยงรวมทุกไม้ = ที่ตั้งไว้ (ไม่ใช่ไม้ละเท่านั้น)' : 'Pyramid: เข้าต่อทุก 1R ที่ราคาไปทางเรา และเลื่อน SL ไปที่ไม้ก่อนหน้า', 'ok');
    } else if (kind === 'calc') { Object.assign(S.plan, { side: sd, entry: fmt(z.entry), sl: fmt(z.sl), tp1: fmt(z.tp1), tp2: fmt(z.tp2) }); toCalc(); }
    else ui.sim?.prefill({ side: sd === 'buy' ? 1 : -1, type: 'limit', price: fmt(z.entry), sl: fmt(z.sl), tp: fmt(z.tp1), tag: 'range' });
  }
  const cellCls = (x: number) => (x >= 0.55 ? 'up' : x < 0.4 ? 'down' : '');
  import { SMALL, TRUST, WRCI } from '../backtest/ui';
  const BNH = 'bn-h flex items-center justify-between [&_.chk]:text-xs [&_.chk]:font-normal';
</script>

{#snippet card(sd: string, z: any, k: number)}
  {@const buy = sd === 'buy'}
  <div class={cn('bn-card mt-1.5 rounded-lg border bg-muted px-2.5 py-2 shadow-xs', sd, k === 0 && 'top', k === 0 && (buy ? 'border-up/60 bg-up/8' : 'border-down/60 bg-down/8'))}>
    <div class="bn-top flex flex-wrap items-baseline gap-2 [&>b]:text-base [&>b]:tabular-nums"><span class={buy ? 'up text-up' : 'down text-down'}><b>{buy ? '▲ BUY' : '▼ SELL'}</b></span><span class="bn-stars text-warn">{'★'.repeat(z.stars)}<span class="text-muted-foreground/50">{'★'.repeat(5 - z.stars)}</span></span><b>{fmt(Math.min(z.lo, z.hi))} – {fmt(Math.max(z.lo, z.hi))}</b>
      <span class="text-xs text-muted-foreground" data-bd="{sd}{k}">{z.status === 'wait' ? `ห่าง ${fmt(Math.abs(z.dist))} (${Math.abs(z.distAtr).toFixed(1)} ATR)` : ''}</span></div>
    <div class={cn('bn-status my-1 flex items-center gap-1 font-semibold', BSTAT[z.status][1], BSTAT[z.status][1] === 'warn' && 'text-warn-fg', BSTAT[z.status][1] === 'ok' && 'text-up')}>{#if z.status === 'wait'}<Icon name="hourglass" size={14} />{buy ? 'รอราคาย่อลงมาที่โซน' : 'รอราคาเด้งขึ้นมาที่โซน'}{:else}<Icon name={z.status === 'in' ? 'eye' : 'circle-check'} size={14} />{BSTAT[z.status][0]}{/if}{#if z.pattern && z.status !== 'wait'} · {PAT[z.pattern].name}{/if}</div>
    <div class="lv my-2 grid grid-cols-[auto_1fr_auto] gap-x-2.5 gap-y-0.5 rounded-md bg-background/60 px-2 py-1.5 tabular-nums [&>span:nth-child(3n)]:text-right [&>span:nth-child(3n)]:text-muted-foreground">
      <span>Entry</span><b>{fmt(z.entry)}</b><span>{buy ? 'Buy' : 'Sell'} Limit ขอบโซน</span>
      <span class="down text-down">SL</span><b>{fmt(z.sl)}</b><span>{buy ? 'ใต้' : 'เหนือ'}โซน · 1R = {fmt(Math.abs(z.entry - z.sl))}</span>
      <span class="up text-up">TP1</span><b>{fmt(z.tp1)}</b><span>{z.rr1.toFixed(1)}R {#if z.rr1 < 1}<Icon name="triangle-alert" size={13} />ต่ำกว่า 1R{:else}Swing ถัดไป{/if}</span>
      {#if z.tp2 !== z.tp1}<span class="up text-up">TP2</span><b>{fmt(z.tp2)}</b><span>{z.rr2.toFixed(1)}R</span>{/if}
    </div>
    <ul class="bn-why mt-1.5 mb-1 pl-[18px] text-sm [&>li]:my-px [&>li.neg]:text-bad-fg">{#each z.why as w}<li class={w.neg ? 'neg' : ''}>{w.txt}</li>{/each}</ul>
    <div class="bn-stat text-xs text-muted-foreground [&_b]:text-foreground">{#if z.stat}แตะโซนแบบนี้ ({TYPE[z.main].short}) ย้อนหลังในกราฟนี้ → เด้งถึง 1R <b>{BT.wrText(z.stat.w1, z.stat.n)}</b> · ถึง 2R <b>{BT.wrText(z.stat.w2, z.stat.n)}</b>{:else}ยังไม่มีสถิติย้อนหลังของโซนแบบนี้ในข้อมูลที่โหลด{/if}</div>
    <div class="mt-2 grid grid-cols-2 gap-1.5"><Button size="sm" variant="secondary" data-bz="calc" data-sd={sd} data-k={k} onclick={() => act('calc', sd, k)}><Icon name="calculator" size={13} />คำนวณ lot</Button><Button size="sm" variant="secondary" data-bz="sim" data-sd={sd} data-k={k} onclick={() => act('sim', sd, k)}><Icon name="target" size={13} />ตั้งคำสั่งฝึก</Button>
      <Button size="sm" variant="outline" data-bz="layer" data-sd={sd} data-k={k} title="ไม้ 1 ขอบโซน · ไม้ 2 กลางโซน · ไม้ 3 ปลายโซน · SL เดียวกัน" onclick={() => act('layer', sd, k)}>แบ่ง 3 ไม้ในโซน</Button><Button size="sm" variant="outline" data-bz="pyr" data-sd={sd} data-k={k} title="ไม้แรกที่โซน แล้วเข้าต่อเมื่อราคาไปทางเรา" onclick={() => act('pyr', sd, k)}>เข้าแล้วเข้าต่อ (Pyramid)</Button></div>
  </div>
{/snippet}

<div class={cn(PANEL_H, BNH)}><span><Icon name="target" />หาจุดเด้ง · {v.sym} {v.tfl}</span>
  <label class="chk" title="แสดงโซนบนกราฟ"><input type="checkbox" id="bn-show" checked={v.show} onchange={(e) => { S.an.bounce = (e.currentTarget as HTMLInputElement).checked; saveAn(); }}> บนกราฟ</label></div>
<div class="seg bn-seg mt-1.5 mb-1 flex"><Button variant={v.both ? 'default' : 'outline'} size="sm" data-bs="both" class={cn('flex-1 rounded-none first:rounded-l-md last:rounded-r-md', v.both && 'on border-[#2962ff] bg-[#2962ff] text-white hover:bg-[#2962ff] hover:text-white')} onclick={() => side('both')}>▲▼ ทั้งสองฝั่ง</Button><Button variant={v.mode === 'buy' ? 'up' : 'outline'} size="sm" data-bs="buy" class={cn('flex-1 rounded-none first:rounded-l-md last:rounded-r-md', v.mode === 'buy' && 'on buy border-[#26a69a] bg-[#26a69a] text-white hover:bg-[#26a69a] hover:text-white')} onclick={() => side('buy')}>▲ Buy</Button><Button variant={v.mode === 'sell' ? 'down' : 'outline'} size="sm" data-bs="sell" class={cn('flex-1 rounded-none first:rounded-l-md last:rounded-r-md', v.mode === 'sell' && 'on sell border-[#ef5350] bg-[#ef5350] text-white hover:bg-[#ef5350] hover:text-white')} onclick={() => side('sell')}>▼ Sell</Button></div>
{#if v.note && v.B}<div class={TRUST} data-trust-note><Icon name="triangle-alert" size={13} />{v.note} — สถานะ "ยืนยันแล้ว" ด้านล่างไม่ได้มาจากราคาสด</div>{/if}
{#if !v.B}<p class="muted">ต้องมีข้อมูลกราฟอย่างน้อย 60 แท่ง</p>
{:else}
  {#if v.both}
    {@const bb = v.B.buy[0]}{@const ss = v.B.sell[0]}{@const bs = bb ? bb.stars : 0}{@const sss = ss ? ss.stars : 0}
    <div class="bn-sum my-1.5 rounded-lg bg-surface px-2.5 py-2 leading-[1.6]">เทรนด์ {#if v.tr === 1}<b class="up">ขาขึ้น</b>{:else if v.tr === -1}<b class="down">ขาลง</b>{:else}<b>ไซด์เวย์</b>{/if} · Buy ดีสุด {bb ? '★' + bs + ' ที่ ' + fmt(bb.entry) : '—'} · Sell ดีสุด {ss ? '★' + sss + ' ที่ ' + fmt(ss.entry) : '—'}<br>→ {#if bs > sss}<b class="up">ฝั่ง Buy น่าสนใจกว่า</b>{:else if sss > bs}<b class="down">ฝั่ง Sell น่าสนใจกว่า</b>{:else}สองฝั่งคะแนนพอๆ กัน — รอดูว่าราคาไปแตะฝั่งไหนก่อนแล้วรอยืนยัน{/if}</div>
  {/if}
  {#each v.order as sd}
    {@const zs = v.both ? v.B[sd].slice(0, 2) : v.B[sd]}
    {#if v.both}<div class={cn('bn-sec mt-2.5 mb-0.5 font-bold', sd === 'buy' ? 'up' : 'down')}>{sd === 'buy' ? '▲ จุดเข้าซื้อ (ใต้ราคา)' : '▼ จุดเข้าขาย (เหนือราคา)'}</div>{/if}
    {#each zs as z, k}{@render card(sd, z, k)}{:else}<p class="muted">ยังไม่พบโซน{sd === 'buy' ? 'รับ' : 'ต้าน'}ที่ยังใช้ได้ในระยะ 10 ATR</p>{/each}
  {/each}
  {#if v.stRows.length}
    <div class={cn(PANEL_H, BNH, 'mt-3')}><span><Icon name="chart-column" />โซนแบบไหนเด้งดีในกราฟนี้</span></div>
    <table class={cn(STAT, 'bn-st [&_td]:px-1 [&_td]:py-[3px] [&_td]:text-[11.5px] [&_th]:px-1 [&_th]:py-[3px] [&_th]:text-[11.5px] [&_td:nth-child(n+3)]:text-right [&_th:nth-child(n+3)]:text-right')}><thead><tr><th>ฝั่ง</th><th>แบบ</th><th>n</th><th>ถึง 1R</th><th>ถึง 2R</th></tr></thead><tbody>
      {#each v.stRows as [sd, t, x]}{@const c1 = BT.wrCell(x.w1, x.n)}{@const c2 = BT.wrCell(x.w2, x.n)}<tr class={c1.small ? 'small' : ''}><td class={sd === 'buy' ? 'up' : 'down'}>{sd === 'buy' ? '▲' : '▼'}</td><td>{TYPE[t][sd === 'buy' ? 'name' : 'sname']}{#if c1.small}<small class={SMALL} title={BT.SMALL_TEXT}>n&lt;{BT.SMALL_N}</small>{/if}</td><td>{x.n}</td><td class={cellCls(x.wr1)}>{pct(x.wr1)}<br><span class={WRCI}>{c1.ci}</span></td><td class={cellCls(x.wr2)}>{pct(x.wr2)}<br><span class={WRCI}>{c2.ci}</span></td></tr>{/each}
    </tbody></table>
    <p class="muted bn-note mt-2 text-xs">วัดแบบเดินหน้า (ใช้ข้อมูล ณ ตอนนั้นเท่านั้น): ตั้ง Limit ที่ขอบโซนตอนราคาแตะครั้งแรก SL ใต้โซน · แท่งที่แตะโซนไม่นับเป็นชนะ (ไม่รู้ว่าราคาขึ้นก่อนหรือหลังได้ราคา) · ใต้ตัวเลข = ช่วงความเชื่อมั่น 95% · ใช้เทียบว่าแบบไหนเข้ากับ symbol/TF นี้ ไม่ได้รับประกันอนาคต</p>
  {/if}
  {#if v.B.trades}<BacktestStats trades={v.order.flatMap((sd: string) => v.B.trades[sd])} nBars={v.n} digits={S.digits[S.symbol] ?? 2} symbol={v.sym} label="ทุกโซน{v.both ? '' : v.mode === 'buy' ? ' ฝั่ง Buy' : ' ฝั่ง Sell'}: Limit ที่ขอบโซน ถือถึง 2R / SL / หมดเวลา" />{/if}
  {#if v.B.liq}
    {@const L = v.B.liq}
    <div class={cn(PANEL_H, BNH, 'mt-3')}><span><Icon name="coins" />จุดที่มีเงิน (SL เม่ากองอยู่)</span>
      <label class="chk"><input type="checkbox" id="lq-show" checked={v.liq} onchange={(e) => { S.an.liquidity = (e.currentTarget as HTMLInputElement).checked; saveAn(); }}> บนกราฟ</label></div>
    <table class={cn(STAT, 'lq [&_td]:px-1 [&_td]:py-[3px] [&_td:last-child]:text-right [&_td:last-child]:tracking-[1px] [&_td:last-child]:text-warn-fg')}><tbody>
      {#each L.highs.slice(0, 3).reverse() as p}<tr><td><span class="down">▲</span> <b>{fmt(p.price)}</b></td><td>{BOUNCE.poolName(p, false)}</td><td>{'$'.repeat(Math.min(3, p.strength))}</td></tr>{/each}
      <tr class="lq-now [&_td]:border-y [&_td]:border-dashed [&_td]:text-center! [&_td]:text-xs [&_td]:tracking-normal! [&_td]:text-muted-foreground!"><td colspan="3">— ราคาปัจจุบัน —</td></tr>
      {#each L.lows.slice(0, 3) as p}<tr><td><span class="up">▼</span> <b>{fmt(p.price)}</b></td><td>{BOUNCE.poolName(p, false)}</td><td>{'$'.repeat(Math.min(3, p.strength))}</td></tr>{/each}
    </tbody></table>
    {#if L.sweeps.length}<ul class="bn-why mt-1.5 mb-1 pl-[18px] text-sm [&>li]:my-px">{#each L.sweeps.slice(0, 3) as x}<li><Icon name="brush-cleaning" size={14} />กวาด SL {x.side === 'low' ? 'ใต้' : 'เหนือ'} {fmt(x.price)} แล้วปิดกลับ · {v.n ? v.n - 1 - x.j : '?'} แท่งก่อน → {#if x.side === 'low'}<span class="up">มักเด้งขึ้น</span>{:else}<span class="down">มักร่วงลง</span>{/if}</li>{/each}</ul>{/if}
    <p class="muted bn-note mt-2 text-xs">▲ เหนือ Swing High / Equal Highs = SL ของคนที่ Sell กองอยู่ · ▼ ใต้ Swing Low / Equal Lows = SL ของคนที่ Buy · ยิ่ง $ มาก (ยอดเท่ากันหลายจุด, PDH/PDL) ยิ่งมีเงินเยอะ ราคามักวิ่งไปกวาดก่อนกลับตัว — อย่าวาง SL ตรงนั้นพอดี และใช้เป็นเป้า TP ได้</p>
  {/if}
  <p class="muted bn-note mt-2 text-xs">วิธีใช้: ตั้ง Limit ที่ Entry หรือรอให้สถานะเป็น <Icon name="circle-check" size={13} /> (แท่งเทียนกลับตัวในโซน) แล้วค่อยเข้า · ★ มาก = เหตุผลซ้อนกันมาก + ตามเทรนด์ · ไม่ใช่คำแนะนำการลงทุน</p>
{/if}
