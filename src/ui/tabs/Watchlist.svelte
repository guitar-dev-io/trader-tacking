<script lang="ts">
  // Watchlist rows (mounted into #wl tbody). Bid cells flash green/red on a price change and fade out (Web Animations,
  // no re-layout per tick, nothing left behind; off with reduced motion). Clicks: row = open chart, star = menu-bar/tray
  // symbol, x = remove. Entries that resolve to one broker symbol (XAUUSD + XAUUSDBREX. → XAUUSDbrex.) show as one row
  // with the broker name underneath, plus a one-click cleanup of the extra entries.
  import Icon from '../Icon.svelte';
  import { wlView, wlMeta } from './market-view';
  import { groupSymbols, brokerOf } from './wl-symbols';
  import { toast } from '../toast';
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
  <tr data-s={g.name} data-broker={g.broker !== g.name ? g.broker : undefined} class="{isSel(g) ? 'sel' : ''}{gone ? ' invalid wl-missing' : ''}" onclick={() => api.pick(g.name)}>
    <td><span class="wl-sym"><button class="star {g.members.includes(v.tray) ? 'on' : ''}" data-act="star" title="แสดงบนแถบเมนู" aria-label="แสดง {g.name} บนแถบเมนู" onclick={(e) => { e.stopPropagation(); api.star(g.name); }}><Icon name="star" size={14} bare /></button><span class="wl-nm"><b>{g.name}</b>{#if g.broker !== g.name}<small title="ชื่อ symbol ในโบรกเกอร์ (MT5)">{g.broker}</small>{/if}</span></span></td>
    {#if q}
      <td class="b" use:flash={q.bid}>{api.fmt(q.bid, q.digits)}</td><td class="a">{api.fmt(q.ask, q.digits)}</td>
      <td class="p {q.changePct != null ? (q.changePct >= 0 ? 'up' : 'down') : ''}">{q.changePct != null ? (q.changePct >= 0 ? '+' : '') + q.changePct.toFixed(2) : ''}</td>
    {:else if gone}
      <td colspan="3" class="wl-nd" data-nd="missing" title="ไม่พบ {g.name} ในรายชื่อ symbol ของโบรกเกอร์ — ลองชื่อที่มีคำต่อท้าย เช่น {g.name}m / {g.name}.x หรือกด × เพื่อลบ"><Icon name="circle-dashed" size={12} />ไม่มีในโบรกเกอร์</td>
    {:else}
      <td colspan="3" class="wl-nd" data-nd="wait" title="ยังไม่ได้ราคาจากแหล่งข้อมูล">รอข้อมูล…</td>
    {/if}
    <td><button class="wl-ch" data-act="chart" title="เปิดกราฟแยก (แดชบอร์ด)" aria-label="เปิดกราฟ {g.name} แยกในแดชบอร์ด" onclick={(e) => { e.stopPropagation(); api.chart(g.name); }}><Icon name="chart-candlestick" size={14} bare /></button><button class="x" data-act="rm" title="ลบ" aria-label="ลบ {g.name}" onclick={(e) => { e.stopPropagation(); for (const m of g.members) api.rm(m); }}><Icon name="x" size={14} bare /></button></td>
  </tr>
{/each}
{#if dups.length}
  <tr class="wl-dup"><td colspan="5"><Icon name="copy" size={12} /><span>{dups.map((g) => g.members.join(' = ')).join(' · ')} คือ symbol เดียวกันในโบรกเกอร์</span><button data-act="merge" onclick={(e) => { e.stopPropagation(); merge(); }}>รวมแถว</button></td></tr>
{/if}
