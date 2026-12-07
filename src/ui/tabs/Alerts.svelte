<script lang="ts">
  // Price alerts for the open symbol (mounted into #alerts): condition with an icon (≥ up / ≤ down), the distance
  // from the current bid, and a delete button. The symbol uses the same display as the watchlist (wl-symbols.ts).
  import Icon from '../Icon.svelte';
  import { alertView, wlView, wlMeta } from './market-view';
  import { symLabel } from './wl-symbols';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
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
  <li class={cn('al-row grid grid-cols-[22px_minmax(0,1fr)_auto_26px] items-center gap-2 border-t border-border/70 py-1.5 tabular-nums', a.fired && 'fired')} data-dir={a.dir}>
    <span class={cn('al-ic inline-flex size-[22px] items-center justify-center rounded-md', a.fired ? 'bg-muted text-muted-foreground' : a.dir === 'up' ? 'up bg-up/14 text-up' : 'down bg-down/14 text-down')} title={a.dir === 'up' ? 'แจ้งเมื่อราคาขึ้นถึง' : 'แจ้งเมื่อราคาลงถึง'}><Icon name={a.dir === 'up' ? 'arrow-up' : 'arrow-down'} size={13} bare /></span>
    <span class="al-main flex min-w-0 flex-col leading-tight"><span class="al-cond"><b class={cn('font-semibold', a.fired && 'text-muted-foreground line-through')}>{a.dir === 'up' ? '≥' : '≤'} {api.fmt(a.price)}</b></span><small class="truncate text-2xs text-muted-foreground">{lab.name}{a.fired ? ' · แจ้งแล้ว' : a.dir === 'up' ? ' · ขึ้นถึง' : ' · ลงถึง'}</small></span>
    {#if d}<span class="al-dist {d.cls} {d.cls === 'up' ? 'text-up' : 'text-down'} text-xs whitespace-nowrap" title="ห่างจากราคา Bid ตอนนี้">{d.txt}</span>{/if}
    <Button variant="ghost" size="icon-xs" class="al-del col-start-4 text-muted-foreground hover:bg-bad-bg hover:text-down" data-id={a.id} title="ลบการแจ้งเตือน" aria-label="ลบการแจ้งเตือน {lab.name} {a.dir === 'up' ? '≥' : '≤'} {api.fmt(a.price)}" onclick={() => api.rm(a.id)}><Icon name="trash-2" size={14} bare /></Button>
  </li>
{:else}
  <li class="al-empty flex items-center gap-2 rounded-lg border border-dashed bg-muted/60 px-2.5 py-2 text-xs text-muted-foreground"><Icon name="bell" size={14} />ยังไม่มีการแจ้งเตือนของ {lab.name}</li>
{/each}
