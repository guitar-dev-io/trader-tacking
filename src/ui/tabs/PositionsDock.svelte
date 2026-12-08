<script lang="ts">
  // "ออเดอร์" dock under the chart (like MT5's Trade tab): every open position and pending order of the shown account in
  // one table, with live price and P/L. Always shown with the MT5 source; with nothing open it is one short line. The data is the same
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
  import * as Table from '../../lib/components/ui/table';

  let { onRow }: { onRow: (sym: string) => void } = $props();
  const ORD: Record<string, string> = { buy_limit: 'Buy Limit', sell_limit: 'Sell Limit', buy_stop: 'Buy Stop', sell_stop: 'Sell Stop', buy_stop_limit: 'Buy Stop Limit', sell_stop_limit: 'Sell Stop Limit' };
  const v = $derived($posView);
  const pos = $derived((v.data && v.data.positions) || []);
  const ord = $derived((v.data && v.data.orders) || []);
  const C = $derived((v.m && v.m.cur) || (v.data && v.data.acct && v.data.acct.currency) || 'USD');
  const tOn = $derived(!!$tradeCfg && $tradeCfg.enabled && !!v.trade);
  const total = $derived(pos.reduce((s: number, p: any) => s + p.profit + p.swap, 0));
  const lots = $derived(+pos.reduce((s: number, p: any) => s + p.vol, 0).toFixed(2));
  const any = $derived(pos.length + ord.length > 0);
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
  // "เวลาเปิด": the clock time it opened (day/month too when not today) and how long ago, e.g. "16:38 · 8 นาที"
  const ago = (t: number) => { const m = Math.max(0, Math.floor((Date.now() / 1000 - t) / 60)); return m < 1 ? 'เพิ่งเปิด' : m < 60 ? m + ' นาที' : m < 1440 ? Math.floor(m / 60) + ' ชม.' + (m % 60 ? ' ' + (m % 60) + ' นาที' : '') : Math.floor(m / 1440) + ' วัน'; };
  const clock = (t: number) => { const d = new Date(t * 1000), hm = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? hm : `${d.getDate()}/${d.getMonth() + 1} ${hm}`; };
  const age = (t: number) => `${clock(t)} · ${ago(t)}`;
  const close = (e: MouseEvent, ticket: number) => { e.stopPropagation(); tradeSel.set([ticket]); ui.trading?.closeSelected(now()); };
  // ⚡ one-click mode (OneClick.svelte, read at the click): closing and SL/TP edits here also go at once, without the window
  const now = () => !!store.get('oneClickInstant', false);
  // SL/TP edit in place (trading on): click the cell, type a price, Enter = the usual confirmation window (app/trading.ts
  // setSltp: blank keeps the other value, 0 removes). Esc or leaving the box cancels.
  let edit: { t: number; k: 'sl' | 'tp' } | null = $state(null), val = $state('');
  const startEdit = (e: MouseEvent, t: number, k: 'sl' | 'tp', cur: number) => { if (!tOn) return; e.stopPropagation(); edit = { t, k }; val = cur > 0 ? String(cur) : ''; };
  const isEdit = (t: number, k: 'sl' | 'tp') => !!edit && edit.t === t && edit.k === k;
  function commit() {
    if (!edit) return;
    const { t, k } = edit, x = val.trim(); edit = null;
    if (!x) return;
    tradeSel.set([t]);
    ui.trading?.setSltp({ sl: k === 'sl' ? x : '', tp: k === 'tp' ? x : '', mode: 'abs' }, now());
  }
  const keys = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') { e.preventDefault(); edit = null; } };
  const focus = (el: HTMLInputElement) => { el.focus(); el.select(); };
  const EDIT_TIP = 'คลิกเพื่อแก้ · Enter = ยืนยันก่อนส่ง · 0 = ลบ · Esc = ยกเลิก';

  const TH = 'h-6 px-2 text-[11px] font-normal';
  const TD = 'px-2 py-[3px]';
</script>

<div class="pos-dock relative flex flex-col border-t border-border bg-card text-[12px]" data-open={open} data-empty={!any} style={open && any ? `height:${h}px` : ''}>
    {#if open && any}<div class={cn('absolute inset-x-0 -top-[3px] z-10 h-[6px] cursor-row-resize hover:bg-primary/40', dragging && 'bg-primary/60')} role="separator" aria-orientation="horizontal" aria-label="ลากเพื่อปรับความสูง" title="ลากเพื่อปรับความสูง · ดับเบิลคลิกเพื่อคืนค่าเดิม" onpointerdown={drag} ondblclick={resetH}></div>{/if}
    <button type="button" class="flex shrink-0 items-center gap-2 px-2 py-1 text-left hover:bg-hover" onclick={toggle} aria-expanded={open}>
      <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
      <b class="font-semibold">ออเดอร์</b>
      {#if any}
        <span class="text-muted-foreground">{pos.length} ไม้{#if lots} · {lots} lot{/if}{#if ord.length} · รอ {ord.length}{/if}</span>
        <span class="ml-auto tabular-nums font-semibold {cls(total)}" title="กำไร/ขาดทุนลอยตัวรวม (profit + swap)">{fmtMoney(total, C, { sign: true })}</span>
      {:else}
        <span class="text-muted-foreground">{v.data ? 'ไม่มีออเดอร์เปิดอยู่' : 'รอข้อมูลบัญชีจาก MT5…'}</span>
      {/if}
    </button>
    {#if open && any}
      <div class="min-h-0 flex-1 overflow-auto">
        <Table.Root wrap={false} class="text-[12px]">
          <Table.Header class="sticky top-0 z-1 bg-card"><Table.Row class="hover:bg-transparent">
            <Table.Head class={TH}>Symbol</Table.Head><Table.Head class={TH}>#</Table.Head><Table.Head class={TH}>เวลาเปิด</Table.Head><Table.Head class={TH}>ประเภท</Table.Head><Table.Head class="{TH} text-right">Lot</Table.Head>
            <Table.Head class="{TH} text-right">ราคาเปิด</Table.Head><Table.Head class="{TH} text-right">SL</Table.Head><Table.Head class="{TH} text-right">TP</Table.Head><Table.Head class="{TH} text-right">ราคาตอนนี้</Table.Head>
            <Table.Head class="{TH} text-right">Swap</Table.Head><Table.Head class="{TH} text-right">กำไร</Table.Head><Table.Head class="{TH} text-right">pts</Table.Head>{#if tOn}<Table.Head class={TH}></Table.Head>{/if}
          </Table.Row></Table.Header>
          <Table.Body>
            {#each pos as p (p.ticket)}{@const n = p.profit + p.swap}{@const d = pts(p)}
              <Table.Row class="pos-dock-row cursor-pointer border-border/50 hover:bg-hover" data-state={v.same(p.s) ? 'selected' : undefined} data-ticket={p.ticket} onclick={() => onRow(p.s)}>
                <Table.Cell class="{TD} font-medium">{p.s}</Table.Cell><Table.Cell class="{TD} text-muted-foreground">{p.ticket}</Table.Cell><Table.Cell class="{TD} whitespace-nowrap text-muted-foreground tabular-nums" title={new Date(p.time * 1000).toLocaleString('th-TH')}>{age(p.time)}</Table.Cell>
                <Table.Cell class="{TD} font-medium {p.side === 'buy' ? 'text-up' : 'text-down'}">{p.side === 'buy' ? 'Buy' : 'Sell'}</Table.Cell>
                <Table.Cell class="{TD} text-right">{p.vol}</Table.Cell><Table.Cell class="{TD} text-right">{px(p.open, p.dg)}</Table.Cell>
                {#each ['sl', 'tp'] as const as k}{@const cur = k === 'sl' ? p.sl : p.tp}
                  <Table.Cell class={cn(TD, 'text-right', k === 'sl' && !(p.sl > 0) && 'text-warn', tOn && 'pos-dock-edit cursor-text hover:underline hover:decoration-dotted')} data-edit={k} title={tOn ? EDIT_TIP : k === 'sl' && !(p.sl > 0) ? 'ไม่ได้ตั้ง Stop Loss' : ''} onclick={(e: MouseEvent) => startEdit(e, p.ticket, k, cur)}>
                    {#if isEdit(p.ticket, k)}<input use:focus class="h-5 w-20 rounded border border-primary bg-background px-1 text-right text-[12px] text-foreground outline-none" inputmode="decimal" placeholder={k.toUpperCase()} aria-label={`${k.toUpperCase()} ของ #${p.ticket}`} bind:value={val} onkeydown={keys} onblur={() => (edit = null)} onclick={(e) => e.stopPropagation()} />{:else}{px(cur, p.dg)}{/if}
                  </Table.Cell>
                {/each}
                <Table.Cell class="{TD} text-right">{px(p.price, p.dg)}</Table.Cell><Table.Cell class="{TD} text-right text-muted-foreground">{p.swap ? fmtMoney(p.swap, C) : '—'}</Table.Cell>
                <Table.Cell class="{TD} text-right font-semibold {cls(n)}">{fmtMoney(n, C, { sign: true })}</Table.Cell><Table.Cell class="{TD} text-right {cls(d ?? 0)}">{d ?? '—'}</Table.Cell>
                {#if tOn}<Table.Cell class="{TD} w-[1%]"><Button size="xs" variant="ghost" class="h-5 px-1.5 text-muted-foreground hover:text-down" title="ปิดไม้นี้ (ยืนยันก่อนส่ง · ถ้าเปิด ⚡ คลิกเดียว = ส่งทันที)" aria-label={`ปิด ${p.s} #${p.ticket}`} onclick={(e: MouseEvent) => close(e, p.ticket)}><Icon name="x" size={12} /></Button></Table.Cell>{/if}
              </Table.Row>
            {/each}
            {#each ord as o (o.ticket)}
              <Table.Row class="pos-dock-row cursor-pointer border-border/50 text-muted-foreground hover:bg-hover" data-state={v.same(o.s) ? 'selected' : undefined} data-ticket={o.ticket} onclick={() => onRow(o.s)}>
                <Table.Cell class="{TD} font-medium text-foreground">{o.s}</Table.Cell><Table.Cell class={TD}>{o.ticket}</Table.Cell><Table.Cell class="{TD} whitespace-nowrap tabular-nums" title={new Date(o.time * 1000).toLocaleString('th-TH')}>{age(o.time)}</Table.Cell>
                <Table.Cell class="{TD} {/^buy/.test(o.type) ? 'text-up' : 'text-down'}">{ORD[o.type] || o.type}</Table.Cell>
                <Table.Cell class="{TD} text-right">{o.vol}</Table.Cell><Table.Cell class="{TD} text-right">{o.price}</Table.Cell>{#each ['sl', 'tp'] as const as k}{@const cur = k === 'sl' ? o.sl : o.tp}
                  <Table.Cell class={cn(TD, 'text-right', tOn && 'pos-dock-edit cursor-text hover:underline hover:decoration-dotted')} data-edit={k} title={tOn ? EDIT_TIP : ''} onclick={(e: MouseEvent) => startEdit(e, o.ticket, k, cur)}>
                    {#if isEdit(o.ticket, k)}<input use:focus class="h-5 w-20 rounded border border-primary bg-background px-1 text-right text-[12px] text-foreground outline-none" inputmode="decimal" placeholder={k.toUpperCase()} aria-label={`${k.toUpperCase()} ของ #${o.ticket}`} bind:value={val} onkeydown={keys} onblur={() => (edit = null)} onclick={(e) => e.stopPropagation()} />{:else}{cur > 0 ? cur : '—'}{/if}
                  </Table.Cell>
                {/each}
                <Table.Cell class="{TD} text-right" colspan={4}>รอเข้าราคา</Table.Cell>
                {#if tOn}<Table.Cell class="{TD} w-[1%]"><Button size="xs" variant="ghost" class="h-5 px-1.5 hover:text-down" title="ยกเลิกออเดอร์นี้ (ยืนยันก่อนส่ง · ถ้าเปิด ⚡ คลิกเดียว = ส่งทันที)" aria-label={`ยกเลิก ${o.s} #${o.ticket}`} onclick={(e: MouseEvent) => close(e, o.ticket)}><Icon name="x" size={12} /></Button></Table.Cell>{/if}
              </Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      </div>
    {/if}
  </div>
