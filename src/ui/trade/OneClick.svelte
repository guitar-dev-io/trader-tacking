<script lang="ts">
  // One-click Buy | Sell on the chart (like MT5's one-click panel): SELL at bid, lot box, BUY at ask, for the chart's symbol,
  // through the MT5 bridge (app/trading.ts → mt5-trade). Shown only while trading is on for the shown account.
  // ⚡ off (default): a click opens the usual confirmation window (one click / Enter there).
  // ⚡ on: a click sends at once; the same checks still run and a blocked or failed order opens the window with the reason.
  import { posView } from '../tabs/positions-view';
  import { tradeCfg } from './trade-store';
  import { ui } from '../registry';
  import { S } from '../../state';
  import { store } from '../../app/app-core';
  import { MAX_LOTS } from '../../core/mt5-trade';
  import type { TradeItem } from '../../core/mt5-trade';
  import { cn } from '../../lib/utils';

  const v = $derived($posView), cfg = $derived($tradeCfg);
  const show = $derived(!!cfg && cfg.enabled && !!v.trade && S.source === 'mt5');
  let lot = $state(String(store.get('oneClickLot', '0.01'))), instant = $state(!!store.get('oneClickInstant', false));
  // live bid/ask of the chart's symbol (S is not reactive: read it a few times a second while shown)
  let q = $state<{ sym: string; bid: number; ask: number; dg: number } | null>(null);
  $effect(() => {
    if (!show) return;
    const read = () => { const x = (S.quotes || {})[S.symbol] as { bid?: number; ask?: number; digits?: number } | undefined; q = x && x.bid && x.ask ? { sym: S.symbol, bid: x.bid, ask: x.ask, dg: x.digits ?? 2 } : null; };
    read(); const t = setInterval(read, 250); return () => clearInterval(t);
  });
  const vol = $derived(Number(String(lot).trim()));
  const bad = $derived(!(vol > 0) ? 'ใส่ lot' : vol > MAX_LOTS ? `lot ไม่เกิน ${MAX_LOTS}` : Math.abs(vol * 100 - Math.round(vol * 100)) > 1e-9 ? 'lot ทีละ 0.01' : '');
  // only a lot number can be typed: digits and one point, at most 2 decimals (a comma counts as the point)
  const clean = (t: string) => { t = t.replace(/,/g, '.').replace(/[^\d.]/g, ''); const i = t.indexOf('.'); if (i >= 0) t = t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, '').slice(0, 2); return t.slice(0, 6); };
  let good = $state(String(store.get('oneClickLot', '0.01')));   // last valid lot: restored when the box is left empty or wrong
  const setLot = (s: string) => { lot = s; const n = Number(s); if (n > 0 && n <= MAX_LOTS && Math.abs(n * 100 - Math.round(n * 100)) < 1e-9) { good = s; store.set('oneClickLot', s); } };
  function typed(e: Event) { const el = e.currentTarget as HTMLInputElement, c = clean(el.value); if (c !== el.value) el.value = c; setLot(c); }
  function left() { if (bad) lot = good; else setLot(vol.toFixed(2)); }
  function keys(e: KeyboardEvent) { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(e.key === 'ArrowUp' ? 0.01 : -0.01); } else if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); }
  let min = $state(!!store.get('oneClickMin', false));   // folded to a small "B|S" tab on the chart
  const fold = (x: boolean) => { min = x; store.set('oneClickMin', x); };
  const step = (d: number) => { const n = Math.max(0.01, Math.round(((vol > 0 ? vol : 0) + d) * 100) / 100); setLot(n.toFixed(2)); };
  function toggleInstant() {
    if (!instant && !window.confirm(`เปิดโหมดคลิกเดียว (⚡)?\n\nกด BUY / SELL แล้วออเดอร์จะส่งไป MT5 ทันที ไม่มีหน้าต่างยืนยัน\nบัญชีนี้: ${v.trade?.demo ? 'DEMO' : 'บัญชีจริง (LIVE)'}`)) return;
    instant = !instant; store.set('oneClickInstant', instant);
  }
  function go(side: 'buy' | 'sell') {
    if (bad || !S.symbol) return;
    const ref = q ? (side === 'buy' ? q.ask : q.bid) : 0;
    const item: TradeItem = { op: 'open', symbol: S.symbol, side, type: 'market', vol, price: 0, sl: 0, tp: 0, comment: 'PT', ref: ref || undefined };
    ui.trading?.open([item], [`${side === 'buy' ? 'Buy' : 'Sell'} Market ${S.symbol} ${vol} lot${ref ? ' @ ~' + ref : ''}`], instant);
  }
  const px = (x: number | undefined, dg: number) => (x ? x.toFixed(dg) : '—');
  const BTN = 'flex min-w-[78px] flex-col items-center rounded-md px-2 py-1 leading-tight text-white shadow-sm transition-[filter] hover:brightness-110 active:brightness-95 disabled:opacity-50';
</script>

{#if show && min}
  <button type="button" class="pointer-events-auto absolute left-2 top-14 z-20 flex items-center gap-1 rounded-md border border-border bg-card/90 px-2 py-1 text-[11px] font-semibold text-muted-foreground shadow-md backdrop-blur hover:text-foreground" data-act="oc-open" title="แสดงปุ่ม Buy | Sell" onclick={() => fold(false)}>
    <span class="text-down">S</span>|<span class="text-[#2962ff]">B</span> ▸
  </button>
{:else if show}
  <div class="one-click pointer-events-auto absolute left-2 top-14 z-20 flex select-none items-stretch gap-1 rounded-lg border border-border bg-card/90 p-1 text-[12px] shadow-md backdrop-blur" data-one-click data-instant={instant}>
    <button type="button" class={cn(BTN, 'bg-down')} data-act="oc-sell" disabled={!!bad} title={instant ? 'ขาย (ส่งทันที)' : 'ขาย — เปิดหน้าต่างยืนยัน'} onclick={() => go('sell')}>
      <span class="text-[10px] font-semibold opacity-90">SELL</span><b class="tabular-nums text-[13px]">{px(q?.bid, q?.dg ?? 2)}</b>
    </button>
    <div class="flex flex-col items-center justify-center gap-0.5 px-0.5">
      <div class="flex items-center">
        <button type="button" class="h-5 w-4 rounded text-muted-foreground hover:bg-hover" aria-label="ลด lot" onclick={() => step(-0.01)}>−</button>
        <input class={cn('h-5 w-12 rounded border bg-background text-center tabular-nums text-foreground outline-none focus:border-primary', bad ? 'border-down' : 'border-border')} inputmode="decimal" aria-label="Lot" title={bad || 'Lot'} value={lot} oninput={typed} onblur={left} onkeydown={keys} />
        <button type="button" class="h-5 w-4 rounded text-muted-foreground hover:bg-hover" aria-label="เพิ่ม lot" onclick={() => step(0.01)}>+</button>
      </div>
      <button type="button" class={cn('rounded px-1.5 text-[10px] leading-4', instant ? 'bg-warn/20 font-semibold text-warn' : 'text-muted-foreground hover:bg-hover')} data-act="oc-instant" aria-pressed={instant} title={instant ? 'คลิกเดียว: ส่งทันทีไม่ถาม (กดเพื่อปิด)' : 'ถามยืนยันก่อนส่ง (กดเพื่อเปิดโหมดคลิกเดียว)'} onclick={toggleInstant}>{instant ? '⚡ คลิกเดียว' : 'ยืนยันก่อน'}</button>
    </div>
    <button type="button" class={cn(BTN, 'bg-[#2962ff]')} data-act="oc-buy" disabled={!!bad} title={instant ? 'ซื้อ (ส่งทันที)' : 'ซื้อ — เปิดหน้าต่างยืนยัน'} onclick={() => go('buy')}>
      <span class="text-[10px] font-semibold opacity-90">BUY</span><b class="tabular-nums text-[13px]">{px(q?.ask, q?.dg ?? 2)}</b>
    </button>
    <button type="button" class="-my-1 -mr-1 w-4 rounded-r-lg text-[11px] text-muted-foreground hover:bg-hover hover:text-foreground" data-act="oc-fold" aria-label="ย่อปุ่ม Buy | Sell" title="ย่อ" onclick={() => fold(true)}>◂</button>
  </div>
{/if}
