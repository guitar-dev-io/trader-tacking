<script lang="ts">
  // "ข่าวและปฏิทิน" page: market headlines (news.ts renders them into the legacy #newsfeed element, moved in here)
  // next to the full economic calendar of the week.
  import Icon from '../../ui/Icon.svelte';
  import { cn } from '../../lib/utils';
  import NewsCalendar from './NewsCalendar.svelte';
  import { Button } from '../../lib/components/ui/button';
  // the two boxes; on the phone page (body.mobile) the page scrolls instead of each box
  const BOX = 'min-h-0 overflow-auto rounded-xl border bg-panel max-[1000px]:overflow-visible mobile:overflow-visible';

  let { mobile, feed, onclose }: { mobile: boolean; feed: HTMLElement; onclose: () => void } = $props();
  let version = $state(0);
  /** re-read the calendar (called by the page on open and every 30 s) */
  export function refresh() { version++; }

  const FF = 'https://www.forexfactory.com/';
  // Forex Factory: its own pages (in-app window on desktop, browser on phone/web)
  function openFF(u: string) { const v = (window as any).vcg; if (v && v.openSite) v.openSite(u); else window.open(u, '_blank', 'noopener'); }
  function adopt(node: HTMLElement) { node.appendChild(feed); }
</script>

<div class="np-top flex items-center gap-2.5 px-7 pt-[18px] pb-1.5 mobile:px-3 mobile:py-2.5 [&_.ic]:m-0">{#if mobile}<Button variant="ghost" size="icon-sm" class="np-close" aria-label="ปิด" onclick={onclose}><Icon name="arrow-left" size={18} /></Button>{/if}<h1 class="m-0 flex items-center gap-2.5 text-[22px] mobile:text-[18px] [&_svg]:text-primary"><Icon name="newspaper" size={20} />ข่าวและปฏิทินเศรษฐกิจ</h1>
      <div class="np-ff ml-auto flex flex-wrap gap-2 mobile:mt-1.5 mobile:ml-0 mobile:w-full"><Button variant="outline" data-ff="news" onclick={() => openFF(FF + 'news')}><Icon name="external-link" size={14} />ข่าว Forex Factory</Button><Button variant="outline" data-ff="calendar" onclick={() => openFF(FF + 'calendar')}><Icon name="calendar-days" size={14} />ปฏิทิน Forex Factory</Button></div></div>
    <div class="np-cols mx-auto grid min-h-0 w-full max-w-[1400px] flex-1 grid-cols-[minmax(0,1fr)_380px] gap-5 px-7 pt-2.5 pb-6 max-[1000px]:grid-cols-1 max-[1000px]:overflow-auto mobile:flex mobile:flex-col mobile:px-2.5 mobile:pt-1.5 mobile:pb-5"><section class={cn(BOX, 'np-news [&_.ic]:m-0 [&_#newsfeed_.panel]:border-none [&_.nw-list]:px-1.5 [&_.nw-item]:rounded-lg [&_.nw-item]:px-2.5 [&_.nw-item]:py-3 [&_.nw-item:hover]:bg-hover [&_.nw-t]:text-[14.5px] [&_.nw-t]:leading-normal')} use:adopt></section><aside class={cn(BOX, 'np-cal px-4 py-3.5 [&_.ic]:m-0')}><NewsCalendar {version} {openFF} /></aside></div>
