<script lang="ts">
  import { PANEL_H_MKT } from '../../ui/chrome/panel';
  import { cn } from '../../lib/utils';
  // "ข่าวล่าสุด" — 3 headlines in the ราคา tab, with a link to the full news page.
  import Icon from '../../ui/Icon.svelte';
  import { HEADLINES } from '../../app/news';
  import { Button } from '../../lib/components/ui/button';

  let { onall }: { onall: () => void } = $props();
  let version = $state(0);
  export function refresh() { version++; }
  type H = { link: string; title: string; src: string; ago: string };
  const list = $derived.by((): H[] => { void version; return HEADLINES.latest ? HEADLINES.latest(3) : []; });
</script>

<div class={cn(PANEL_H_MKT, 'nt-h justify-between [&_.ic]:m-0')}><span class="inline-flex items-center gap-1.5"><Icon name="newspaper" size={15} />ข่าวล่าสุด</span><Button variant="link" size="xs" class="nt-all ml-auto h-auto gap-0.5 rounded px-1 py-0.5 text-[11.5px] font-medium text-link hover:underline" onclick={onall}>ดูทั้งหมด <Icon name="chevron-right" size={13} /></Button></div>
      {#if list.length}{#each list as x}<a class="nt-item group block border-t border-[var(--row-line)] py-2 text-[12.5px] leading-[1.45] text-foreground no-underline" href={x.link} target="_blank" rel="noopener noreferrer"><span class="line-clamp-2 group-hover:text-link">{x.title}</span><small class="mt-0.5 block text-xs text-muted-foreground">{x.src} · {x.ago}</small></a>{/each}{:else}<p class="muted">ยังไม่มีข่าว</p>{/if}
