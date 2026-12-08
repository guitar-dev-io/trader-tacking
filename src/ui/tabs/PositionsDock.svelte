<script lang="ts">
  // "ออเดอร์" dock under the chart (like MT5's Trade tab): every open position and pending order of the shown account in
  // one table, with live price and P/L. It shows itself only while there is something open. The data is the same
  // snapshot the side panel (Positions.svelte) gets from positions.ts. Closing a row only opens the confirmation window
  // (app/trading.ts), nothing is sent from here.
  import Icon from '../Icon.svelte';
  import { posView } from './positions-view';
  import { fmtMoney, signCls } from '../../core/money';
  import { ui } from '../registry';
  import { tradeCfg, tradeSel } from '../trade/trade-store';
  import { store } from '../../app/app-core';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';

  let { onRow }: { onRow: (sym: string) => void } = $props();
  const ORD: Record<string, string> = { buy_limit: 'Buy Limit', sell_limit: 'Sell Limit', buy_stop: 'Buy Stop', sell_stop: 'Sell Stop', buy_stop_limit: 'Buy Stop Limit', sell_stop_limit: 'Sell Stop Limit' };
  const v = $derived($posView);
  const pos = $derived((v.data && v.data.positions) || []);
  const ord = $derived((v.data && v.data.orders) || []);
  const C = $derived((v.m && v.m.cur) || (v.data && v.data.acct && v.data.acct.currency) || 'USD');
  const tOn = $derived(!!$tradeCfg && $tradeCfg.enabled && !!v.trade);
  const total = $derived(pos.reduce((s: number, p: any) => s + p.profit + p.swap, 0));
  const lots = $derived(+pos.reduce((s: number, p: any) => s + p.vol, 0).toFixed(2));
  let open = $state(!!store.get('posDockOpen', true));
  const toggle = () => { open = !open; store.set('posDockOpen', open); };
  // height of the open dock: drag the top edge (the chart above shrinks or grows with it), double-click resets
  const H0 = 180, minH = 90, maxH = () => Math.max(minH, Math.round(window.innerHeight * 0.6));
  const clampH = (h: number) => Math.min(maxH(), Math.max(minH, Math.round(h)));
  let h = $state(clampH(+store.get('posDockH', H0) || H0)), dragging = $state(false);
  function drag(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault(); dragging = true;
    const el = e.currentTarget as HTMLElement, y0 = e.clientY, h0 = h;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { h = clampH(h0 + (y0 - ev.clientY)); };
    const up = () => { dragging = false; el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); store.set('posDockH', h); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  const resetH = () => { h = H0; store.set('posDockH', h); };

  const cls = (x: number) => { const c = signCls(x); return c === 'up' ? 'text-up' : c === 'down' ? 'text-down' : ''; };
  const px = (x: number, dg?: number) => (x > 0 ? (dg != null ? x.toFixed(dg) : String(x)) : '—');
  const pts = (p: any) => { if (p.dg == null) return null; const d = (p.side === 'buy' ? p.price - p.open : p.open - p.price) * 10 ** p.dg; return Math.round(d); };
  const age = (t: number) => { const m = Math.max(0, Math.floor((Date.now() / 1000 - t) / 60)); return m < 60 ? m + ' น.' : m < 1440 ? Math.floor(m / 60) + ' ชม.' : Math.floor(m / 1440) + ' วัน'; };
  const close = (e: MouseEvent, ticket: number) => { e.stopPropagation(); tradeSel.set([ticket]); ui.trading?.closeSelected(); };

  const TH = 'px-2 py-1 text-left font-normal text-muted-foreground whitespace-nowrap';
  const TD = 'px-2 py-[3px] whitespace-nowrap tabular-nums';
</script>

{#if pos.length || ord.length}
  <div class="pos-dock relative flex flex-col border-t border-border bg-card text-[12px]" data-open={open} style={open ? `height:${h}px` : ''}>
    {#if open}<div class={cn('absolute inset-x-0 -top-[3px] z-10 h-[6px] cursor-row-resize hover:bg-primary/40', dragging && 'bg-primary/60')} role="separator" aria-orientation="horizontal" aria-label="ลากเพื่อปรับความสูง" title="ลากเพื่อปรับความสูง · ดับเบิลคลิกเพื่อคืนค่าเดิม" onpointerdown={drag} ondblclick={resetH}></div>{/if}
    <button type="button" class="flex shrink-0 items-center gap-2 px-2 py-1 text-left hover:bg-hover" onclick={toggle} aria-expanded={open}>
      <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
      <b class="font-semibold">ออเดอร์</b>
      <span class="text-muted-foreground">{pos.length} ไม้{#if lots} · {lots} lot{/if}{#if ord.length} · รอ {ord.length}{/if}</span>
      <span class="ml-auto tabular-nums font-semibold {cls(total)}" title="กำไร/ขาดทุนลอยตัวรวม (profit + swap)">{fmtMoney(total, C, { sign: true })}</span>
    </button>
    {#if open}
      <div class="min-h-0 flex-1 overflow-auto">
        <table class="w-full border-collapse">
          <thead class="sticky top-0 bg-card"><tr class="border-b border-border">
            <th class={TH}>Symbol</th><th class={TH}>#</th><th class={TH}>เวลา</th><th class={TH}>ประเภท</th><th class="{TH} text-right">Lot</th>
            <th class="{TH} text-right">ราคาเปิด</th><th class="{TH} text-right">SL</th><th class="{TH} text-right">TP</th><th class="{TH} text-right">ราคาตอนนี้</th>
            <th class="{TH} text-right">Swap</th><th class="{TH} text-right">กำไร</th><th class="{TH} text-right">pts</th>{#if tOn}<th class={TH}></th>{/if}
          </tr></thead>
          <tbody>
            {#each pos as p (p.ticket)}{@const n = p.profit + p.swap}{@const d = pts(p)}
              <tr class={cn('pos-dock-row cursor-pointer border-b border-border/50 hover:bg-hover', v.same(p.s) && 'bg-muted')} data-ticket={p.ticket} onclick={() => onRow(p.s)}>
                <td class="{TD} font-medium">{p.s}</td><td class="{TD} text-muted-foreground">{p.ticket}</td><td class="{TD} text-muted-foreground">{age(p.time)}</td>
                <td class="{TD} font-medium {p.side === 'buy' ? 'text-up' : 'text-down'}">{p.side === 'buy' ? 'Buy' : 'Sell'}</td>
                <td class="{TD} text-right">{p.vol}</td><td class="{TD} text-right">{px(p.open, p.dg)}</td>
                <td class="{TD} text-right {p.sl > 0 ? '' : 'text-warn'}" title={p.sl > 0 ? '' : 'ไม่ได้ตั้ง Stop Loss'}>{px(p.sl, p.dg)}</td><td class="{TD} text-right">{px(p.tp, p.dg)}</td>
                <td class="{TD} text-right">{px(p.price, p.dg)}</td><td class="{TD} text-right text-muted-foreground">{p.swap ? fmtMoney(p.swap, C) : '—'}</td>
                <td class="{TD} text-right font-semibold {cls(n)}">{fmtMoney(n, C, { sign: true })}</td><td class="{TD} text-right {cls(d ?? 0)}">{d ?? '—'}</td>
                {#if tOn}<td class="{TD} w-[1%]"><Button size="xs" variant="ghost" class="h-5 px-1.5 text-muted-foreground hover:text-down" title="ปิดไม้นี้ (ต้องยืนยันก่อนส่ง)" aria-label={`ปิด ${p.s} #${p.ticket}`} onclick={(e: MouseEvent) => close(e, p.ticket)}><Icon name="x" size={12} /></Button></td>{/if}
              </tr>
            {/each}
            {#each ord as o (o.ticket)}
              <tr class={cn('pos-dock-row cursor-pointer border-b border-border/50 text-muted-foreground hover:bg-hover', v.same(o.s) && 'bg-muted')} data-ticket={o.ticket} onclick={() => onRow(o.s)}>
                <td class="{TD} font-medium text-foreground">{o.s}</td><td class={TD}>{o.ticket}</td><td class={TD}>{age(o.time)}</td>
                <td class="{TD} {/^buy/.test(o.type) ? 'text-up' : 'text-down'}">{ORD[o.type] || o.type}</td>
                <td class="{TD} text-right">{o.vol}</td><td class="{TD} text-right">{o.price}</td><td class="{TD} text-right">{o.sl > 0 ? o.sl : '—'}</td><td class="{TD} text-right">{o.tp > 0 ? o.tp : '—'}</td>
                <td class="{TD} text-right" colspan="4">รอเข้าราคา</td>
                {#if tOn}<td class="{TD} w-[1%]"><Button size="xs" variant="ghost" class="h-5 px-1.5 hover:text-down" title="ยกเลิกออเดอร์นี้ (ต้องยืนยันก่อนส่ง)" aria-label={`ยกเลิก ${o.s} #${o.ticket}`} onclick={(e: MouseEvent) => close(e, o.ticket)}><Icon name="x" size={12} /></Button></td>{/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
{/if}
