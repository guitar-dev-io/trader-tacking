<script lang="ts">
  // Price alerts for the open symbol (mounted into #alerts): condition with an icon (≥ up / ≤ down), the distance
  // from the current bid, and a delete button. The symbol uses the same display as the watchlist (wl-symbols.ts).
  import Icon from '../Icon.svelte';
  import { alertView, wlView, wlMeta } from './market-view';
  import { symLabel } from './wl-symbols';
  let { api }: { api: { rm: (id: number) => void; fmt: (v: number) => string } } = $props();
  const v = $derived($alertView);
  const w = $derived($wlView);
  const meta = $derived($wlMeta);
  const syms = $derived(w.symbols);   // same array between ticks: the label is not recomputed per tick
  const lab = $derived(symLabel(v.symbol, syms, meta.brokers));
  const bid = $derived.by(() => { const q = w.quotes[v.symbol] || w.quotes[lab.name] || (lab.broker ? w.quotes[lab.broker] : undefined); return q ? q.bid : null; });
  function dist(p: number): { txt: string; cls: string } | null {
    if (bid == null || !bid) return null;
    const d = p - bid, pct = (d / bid) * 100;
    return { txt: `${d >= 0 ? '+' : '−'}${api.fmt(Math.abs(d))} (${Math.abs(pct) < 0.01 ? '<0.01' : Math.abs(pct).toFixed(2)}%)`, cls: d >= 0 ? 'up' : 'down' };
  }
</script>

{#each v.list as a (a.id)}
  {@const d = a.fired ? null : dist(a.price)}
  <li class="al-row {a.fired ? 'fired' : ''}" data-dir={a.dir}>
    <span class="al-ic {a.dir === 'up' ? 'up' : 'down'}" title={a.dir === 'up' ? 'แจ้งเมื่อราคาขึ้นถึง' : 'แจ้งเมื่อราคาลงถึง'}><Icon name={a.dir === 'up' ? 'arrow-up' : 'arrow-down'} size={13} bare /></span>
    <span class="al-main"><span class="al-cond"><b>{a.dir === 'up' ? '≥' : '≤'} {api.fmt(a.price)}</b></span><small>{lab.name}{a.fired ? ' · แจ้งแล้ว' : a.dir === 'up' ? ' · ขึ้นถึง' : ' · ลงถึง'}</small></span>
    {#if d}<span class="al-dist {d.cls}" title="ห่างจากราคา Bid ตอนนี้">{d.txt}</span>{/if}
    <button class="al-del" data-id={a.id} title="ลบการแจ้งเตือน" aria-label="ลบการแจ้งเตือน {lab.name} {a.dir === 'up' ? '≥' : '≤'} {api.fmt(a.price)}" onclick={() => api.rm(a.id)}><Icon name="trash-2" size={14} bare /></button>
  </li>
{:else}
  <li class="muted al-empty"><Icon name="bell" size={14} />ยังไม่มีการแจ้งเตือนของ {lab.name}</li>
{/each}
