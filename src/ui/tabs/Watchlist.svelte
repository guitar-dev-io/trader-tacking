<script lang="ts">
  // Watchlist rows (mounted into #wl tbody). Bid cells flash green/red on a price change and fade out (Web Animations,
  // no re-layout per tick, nothing left behind; off with reduced motion). Clicks: row = open chart, star = menu-bar/tray
  // symbol, x = remove. Entries that resolve to one broker symbol (XAUUSD + XAUUSDBREX. → XAUUSDbrex.) show as one row
  // with the broker name underneath, plus a one-click cleanup of the extra entries.
  import Icon from '../Icon.svelte';
  import { wlView, wlMeta } from './market-view';
  import { groupSymbols, brokerOf } from './wl-symbols';
  import { toast } from '../toast';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  // cell look: row line on top, mobile (body.m2) gets bigger touch rows
  const TD = 'border-t border-[var(--row-line)] px-1 py-1.5 text-right align-middle m2:px-1.5 m2:py-2.5 m2:text-[14px]';
  const NUM = 'whitespace-nowrap tabular-nums';
  const ND = 'text-right text-xs font-normal text-muted-foreground [&>.ic]:mr-1 [&>.ic]:align-[-2px]';
  let { api }: { api: { pick: (s: string) => void; rm: (s: string) => void; star: (s: string) => void; chart: (s: string) => void; fmt: (v: number, d?: number) => string } } = $props();
  const v = $derived($wlView);
  const meta = $derived($wlMeta);
  const syms = $derived(v.symbols);   // same array between ticks: rows are regrouped only when the list changes
  const rows = $derived(groupSymbols(syms, meta.brokers));
  const dups = $derived(rows.filter((g) => g.members.length > 1));
  const quoteOf = (g: { name: string; broker: string; members: string[] }) => v.quotes[g.name] || g.members.map((m) => v.quotes[m]).find(Boolean) || v.quotes[g.broker];
  const sel = $derived(v.sel);
  const selKey = $derived(brokerOf(sel, meta.brokers).toUpperCase());
  const isSel = (g: { broker: string; members: string[] }) => g.members.includes(sel) || selKey === g.broker.toUpperCase();
  const missing = (g: { members: string[] }) => g.members.every((m) => meta.missing.includes(m));

  const FLASH_MS = 600, GAP_MS = 400;   // one flash fades out fully; frequent ticks don't keep the cell lit
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function flash(node: HTMLElement, bid: number | undefined) {
    let prev = bid, last = 0;
    return { update(b: number | undefined) {
      const now = performance.now();
      if (prev != null && b != null && b !== prev && node.animate && !reduced() && now - last >= FLASH_MS + GAP_MS) {
        last = now;
        node.dataset.flash = b > prev ? 'up' : 'down';
        const a = node.animate([{ backgroundColor: b > prev ? 'rgba(38,166,154,.32)' : 'rgba(239,83,80,.32)' }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: FLASH_MS, easing: 'ease-out', fill: 'none' });
        a.onfinish = () => { delete node.dataset.flash; };
      }
      prev = b;
    } };
  }
  function merge() {
    for (const g of dups) for (const m of g.members.slice(1)) {
      if (m === v.tray) api.star(g.name);
      if (m === sel) api.pick(g.name);
      api.rm(m);
    }
    toast('รวมแถวที่ซ้ำกันแล้ว — ใช้ชื่อเดียวต่อ symbol ของโบรกเกอร์', 'ok');
  }
</script>

{#each rows as g (g.name)}
  {@const q = quoteOf(g)}
  {@const gone = !q && missing(g)}
  {@const td = cn(TD, isSel(g) ? 'bg-info-bg' : 'group-hover/row:bg-muted')}
  <tr data-s={g.name} data-broker={g.broker !== g.name ? g.broker : undefined} class={cn('group/row cursor-pointer [&:first-child>td]:border-t-0', isSel(g) && 'sel', gone && 'invalid wl-missing')} onclick={() => api.pick(g.name)}>
    <td class={cn(td, 'text-left font-semibold')}><span class="wl-sym flex min-w-0 items-center gap-1"><Button variant="ghost" size="icon-xs" class={cn('star size-[22px] text-muted-foreground', g.members.includes(v.tray) && 'on text-[#e0a800] dark:text-[#f5c518] [&_svg]:fill-current')} data-act="star" title="แสดงบนแถบเมนู" aria-label="แสดง {g.name} บนแถบเมนู" onclick={(e: MouseEvent) => { e.stopPropagation(); api.star(g.name); }}><Icon name="star" size={14} bare /></Button><span class="wl-nm flex min-w-0 flex-col leading-tight"><b class={cn('truncate font-semibold', gone && 'text-muted-foreground')}>{g.name}</b>{#if g.broker !== g.name}<small class="truncate text-2xs font-normal text-muted-foreground" title="ชื่อ symbol ในโบรกเกอร์ (MT5)">{g.broker}</small>{/if}</span></span></td>
    {#if q}
      <td class={cn(td, NUM, 'b')} use:flash={q.bid}>{api.fmt(q.bid, q.digits)}</td><td class={cn(td, NUM, 'a')}>{api.fmt(q.ask, q.digits)}</td>
      <td class={cn(td, NUM, 'p', q.changePct != null && (q.changePct >= 0 ? 'up text-up' : 'down text-down'))}>{q.changePct != null ? (q.changePct >= 0 ? '+' : '') + q.changePct.toFixed(2) : ''}</td>
    {:else if gone}
      <td colspan="3" class={cn(td, ND)} data-nd="missing" title="ไม่พบ {g.name} ในรายชื่อ symbol ของโบรกเกอร์ — ลองชื่อที่มีคำต่อท้าย เช่น {g.name}m / {g.name}.x หรือกด × เพื่อลบ"><Icon name="circle-dashed" size={12} />ไม่มีในโบรกเกอร์</td>
    {:else}
      <td colspan="3" class={cn(td, ND)} data-nd="wait" title="ยังไม่ได้ราคาจากแหล่งข้อมูล">รอข้อมูล…</td>
    {/if}
    <td class={cn(td, 'whitespace-nowrap')}><Button variant="ghost" size="icon-xs" class="wl-ch size-[22px] text-muted-foreground" data-act="chart" title="เปิดกราฟแยก (แดชบอร์ด)" aria-label="เปิดกราฟ {g.name} แยกในแดชบอร์ด" onclick={(e: MouseEvent) => { e.stopPropagation(); api.chart(g.name); }}><Icon name="chart-candlestick" size={14} bare /></Button><Button variant="ghost" size="icon-xs" class="x size-[22px] text-muted-foreground hover:text-down" data-act="rm" title="ลบ" aria-label="ลบ {g.name}" onclick={(e: MouseEvent) => { e.stopPropagation(); for (const m of g.members) api.rm(m); }}><Icon name="x" size={14} bare /></Button></td>
  </tr>
{/each}
{#if dups.length}
  <tr class="wl-dup cursor-default"><td colspan="5" class="rounded-md bg-info-bg px-2 py-1.5 text-left text-xs font-normal text-text-2 [&>.ic]:mr-1.5 [&>.ic]:align-[-2px] [&>.ic]:text-link"><Icon name="copy" size={12} /><span>{dups.map((g) => g.members.join(' = ')).join(' · ')} คือ symbol เดียวกันในโบรกเกอร์</span><Button variant="outline" size="xs" class="float-right ml-2 h-5 border-primary/50 px-2" data-act="merge" onclick={(e: MouseEvent) => { e.stopPropagation(); merge(); }}>รวมแถว</Button></td></tr>
{/if}
