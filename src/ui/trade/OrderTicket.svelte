<script lang="ts">
  // Order ticket: open one order, or several at once (N orders, optionally a ladder: each next pending order N points
  // further from the market). Shows every order it would send and the reason when one is not allowed (>10 lots, >20 orders,
  // SL/TP on the wrong side, pending price on the wrong side of the market). "ตรวจและส่ง" only opens the confirmation window.
  import Icon from '../Icon.svelte';
  import { posView, eaSpecs } from '../tabs/positions-view';
  import { tradeCfg } from './trade-store';
  import { ui } from '../registry';
  import { S, mt5Like } from '../../state';
  import { MAX_BATCH, MAX_LOTS, TRADE_NOTICE, validateBatch } from '../../core/mt5-trade';
  import type { OpenType, TradeItem } from '../../core/mt5-trade';
  import { Badge } from '../../lib/components/ui/badge';
  import { Button } from '../../lib/components/ui/button';
  import { Input } from '../../lib/components/ui/input';
  import { NativeSelect } from '../../lib/components/ui/native-select';
  let f = $state({ symbol: '', side: 'buy' as 'buy' | 'sell', type: 'market' as OpenType, vol: '0.01', price: '', sl: '', tp: '', n: '1', step: '' });
  const v = $derived($posView), cfg = $derived($tradeCfg);
  const show = $derived(!!cfg && cfg.enabled && !!v.trade && mt5Like());
  const sym = $derived((f.symbol || S.symbol || '').trim());
  // text inputs keep what was typed ("1000.00" tells how many decimals the price has); blank = 0
  const nz = (s: string): number => { const t = String(s ?? '').trim(); return t === '' ? 0 : Number(t); };
  const decimals = (s: string): number => { const m = /\.(\d+)$/.exec(String(s).trim()); return m ? m[1].length : 0; };
  // S is not reactive: the panel pushes a new snapshot every second, which refreshes the quote too
  const quote = $derived.by(() => { void v; return (S.quotes || {})[sym] as { bid?: number; ask?: number } | undefined; });
  /** the orders the form describes (also when invalid: validation tells why) */
  const built = $derived.by(() => {
    const n = Math.floor(nz(f.n)), vol = nz(f.vol), price = nz(f.price), step = nz(f.step), sl = nz(f.sl), tp = nz(f.tp);
    const out: { item: TradeItem; text: string }[] = [];
    if (!(n >= 1)) return { out, err: 'จำนวนออเดอร์ต้องมีอย่างน้อย 1' };
    if (n > MAX_BATCH) return { out, err: `สั่งได้ไม่เกิน ${MAX_BATCH} ออเดอร์ต่อครั้ง (ใส่ ${n})` };
    if (![vol, price, step, sl, tp].every(Number.isFinite)) return { out, err: 'ตัวเลขไม่ถูกต้อง' };
    const dg = eaSpecs.find(sym)?.dg ?? decimals(f.price), pt = Math.pow(10, -dg);
    // buy limit and sell stop wait below the market: the ladder goes down, otherwise up
    const dir = (f.side === 'buy') === (f.type === 'limit') ? -1 : 1;
    const ref = quote ? (f.side === 'buy' ? quote.ask : quote.bid) || 0 : 0;
    for (let i = 0; i < n; i++) {
      const p = f.type === 'market' ? 0 : Number((price + dir * i * step * pt).toFixed(dg));
      out.push({ item: { op: 'open', symbol: sym, side: f.side, type: f.type, vol, price: p, sl, tp, comment: 'PT', ref: ref || undefined }, text: `${f.side === 'buy' ? 'Buy' : 'Sell'} ${f.type === 'market' ? 'Market' : f.type === 'limit' ? 'Limit' : 'Stop'} ${sym} ${vol} lot${p ? ' @ ' + p : ''}${sl ? ' · SL ' + sl : ''}${tp ? ' · TP ' + tp : ''}` });
    }
    return { out, err: '' };
  });
  /** the first problem, shown under the form; the send button stays off until there is none */
  const problem = $derived.by(() => {
    if (!sym) return 'ใส่ชื่อ symbol';
    if (built.err) return built.err;
    const c = validateBatch(built.out.map((x) => x.item));
    return c.errors.find(Boolean) || c.error || '';
  });
  const lots = $derived(Math.round(built.out.reduce((a, x) => a + (x.item.op === 'open' ? x.item.vol : 0), 0) * 100) / 100);
  const go = () => { if (!problem) ui.trading?.open(built.out.map((x) => x.item), built.out.map((x) => x.text)); };
  const FIELD = 'flex min-w-0 flex-col gap-1 text-xs text-muted-foreground';
</script>
{#if show}
  <div class="ot border-b px-3 py-2.5 text-sm" data-order-ticket>
    <div class="ot-h mb-2 flex items-center gap-1.5 [&>.ic]:text-muted-foreground"><Icon name="plus" size={14} /><b class="mr-auto text-base font-semibold">เปิดออเดอร์ใหม่</b><Badge variant={v.trade && v.trade.demo ? 'warn' : 'destructive'} class="ot-acc {v.trade && v.trade.demo ? 'demo' : 'live'}">{v.trade ? v.trade.name : ''} · {v.trade && v.trade.demo ? 'DEMO' : 'LIVE'}</Badge></div>
    <div class="ot-g grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
      <label class={FIELD}>Symbol<Input data-f="symbol" type="text" placeholder={S.symbol || 'XAUUSD'} bind:value={f.symbol} autocomplete="off" /></label>
      <label class={FIELD}>ทิศทาง<NativeSelect data-f="side" wrapClass="w-full" class="text-foreground" bind:value={f.side}><option value="buy">Buy</option><option value="sell">Sell</option></NativeSelect></label>
      <label class={FIELD}>ชนิด<NativeSelect data-f="type" wrapClass="w-full" class="text-foreground" bind:value={f.type}><option value="market">Market</option><option value="limit">Limit</option><option value="stop">Stop</option></NativeSelect></label>
      <label class={FIELD}>Lot (≤ {MAX_LOTS})<Input data-f="vol" type="text" inputmode="decimal" bind:value={f.vol} /></label>
      <label class={FIELD}>ราคา<Input data-f="price" type="text" inputmode="decimal" disabled={f.type === 'market'} placeholder={f.type === 'market' ? 'ราคาตลาด' : ''} bind:value={f.price} /></label>
      <label class={FIELD}>SL<Input data-f="sl" type="text" inputmode="decimal" placeholder="ไม่ตั้ง" bind:value={f.sl} /></label>
      <label class={FIELD}>TP<Input data-f="tp" type="text" inputmode="decimal" placeholder="ไม่ตั้ง" bind:value={f.tp} /></label>
      <label class={FIELD}>สั่งหลายไม้ (1–{MAX_BATCH})<Input data-f="n" type="text" inputmode="numeric" bind:value={f.n} /></label>
      <label class={FIELD}>ระยะห่างแต่ละไม้ (points)<Input data-f="step" type="text" inputmode="decimal" disabled={f.type === 'market'} placeholder="0" bind:value={f.step} /></label>
    </div>
    {#if built.out.length}<ul class="ot-prev mt-2 mb-1 max-h-[120px] list-none overflow-y-auto rounded-md border bg-muted p-1.5 pl-2 text-xs text-muted-foreground tabular-nums" data-preview>{#each built.out as x, i (i)}<li>{i + 1}. {x.text}</li>{/each}</ul>{/if}
    <div class="ot-f mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5"><span class="ot-sum mr-auto text-muted-foreground">{built.out.length} ออเดอร์ · รวม {lots} lot</span>{#if problem}<span class="ot-err order-3 basis-full text-bad-fg" role="alert" data-ticket-err>{problem}</span>{/if}
      <Button class="primary" data-act="ticket-send" disabled={!!problem} onclick={go}>ตรวจและส่ง…</Button></div>
    <small class="ot-notice mt-2 block text-2xs leading-snug text-muted-foreground" data-notice>{TRADE_NOTICE}</small>
  </div>
{/if}
