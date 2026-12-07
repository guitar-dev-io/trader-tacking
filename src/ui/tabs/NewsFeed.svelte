<script lang="ts">
  import { PANEL, PANEL_H } from '../../ui/chrome/panel';
  // Headline list (news page): filter chips, short calendar, the list, sources. news.ts fetches/merges the RSS
  // feeds and pushes a snapshot into `newsView`.
  import Icon from '../Icon.svelte';
  import { newsView } from './news-view';
  let { onFilter, onRefresh }: { onFilter: (k: string) => void; onRefresh: () => void } = $props();
  const v = $derived($newsView);
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
</script>

<div class={cn(PANEL, 'nw-head')}><div class={PANEL_H}><span><Icon name="newspaper" />ข่าวตลาด</span><Button variant="ghost" size="icon-xs" id="nw-refresh" class="ib" title="โหลดใหม่" aria-label="โหลดใหม่" onclick={onRefresh}><Icon name={v.loading ? 'loader-circle' : 'refresh-cw'} bare /></Button></div>
  <div class="nw-chips mt-1.5 flex flex-wrap gap-1">{#each v.chips as [k, n]}<Button variant={v.filter === k ? 'default' : 'outline'} size="xs" data-nf={k} class={cn('rounded-full px-2.5 text-[11.5px]', v.filter === k && 'on border-[#2962ff] bg-[#2962ff] text-white hover:bg-[#2962ff] hover:text-white')} onclick={() => onFilter(k)}>{n}</Button>{/each}</div>
  {#if v.cal.length}<div class="nw-cal mt-2 rounded-md bg-surface px-2 py-1.5 text-sm leading-[1.6]">{#each v.cal as e}<div><i class="imp {e.impact === 'High' ? 'hi' : 'md'}"></i><b>{e.when}</b> {e.ccy} {e.title}</div>{/each}<small class="muted">ปฏิทินเศรษฐกิจ (Forex Factory)</small></div>{/if}
</div>
<div class="nw-list flex flex-col">
  {#each v.list as x}
    <a class={cn('nw-item flex flex-col gap-[3px] border-b px-1 py-[9px] text-foreground no-underline hover:bg-[var(--tint)] m2:py-3', x.kind, x.t > v.seenAt && 'new [&_.nw-t]:before:text-[#2962ff] [&_.nw-t]:before:content-[\'●_\']', x.kind === 'official' && '[&_.nw-m_b]:font-semibold [&_.nw-m_b]:text-warn-fg')} href={x.link} target="_blank" rel="noopener noreferrer"><span class="nw-t text-base leading-[1.4] m2:text-[15px]">{x.title}</span><span class="nw-m text-xs text-muted-foreground">{x.src} · {x.ago}{#if x.kind === 'official'} · <b>ทางการ</b>{/if}</span></a>
  {:else}
    <p class="muted">{v.loading ? 'กำลังโหลดข่าว…' : v.total ? 'ไม่มีข่าวในหมวดนี้' : 'ยังโหลดข่าวไม่ได้ — ตรวจอินเทอร์เน็ตแล้วกดปุ่มโหลดใหม่'}</p>
  {/each}
</div>
<p class="muted nw-foot mt-2 text-xs">แหล่ง: {#each v.feeds as f, i}{#if i}{' · '}{/if}{f.name}{#if f.err}{' '}<Icon name="triangle-alert" size={12} cls="warn" />{/if}{/each} · แตะหัวข้อเพื่ออ่านที่เว็บต้นทาง · อัปเดตทุก 5 นาที{v.updated ? ' · ล่าสุด ' + v.updated : ''}</p>
