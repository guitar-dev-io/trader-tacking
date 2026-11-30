<script lang="ts">
  // "ข่าวและปฏิทิน" page: market headlines (news.ts renders them into the legacy #newsfeed element, moved in here)
  // and the economic calendar — which is Forex Factory's own website in its own window: their terms forbid
  // redistributing their feed, so the app shows none of its data here (calendar-source.ts openCalendarSite).
  import Icon from '../../ui/Icon.svelte';
  import { CALENDAR_SITE, openCalendarSite } from '../../app/calendar-source';

  let { mobile, feed, onclose }: { mobile: boolean; feed: HTMLElement; onclose: () => void } = $props();
  /** kept for the page module (index.ts calls it on open and every 30 s); nothing to re-read here any more */
  export function refresh() { /* the headlines re-render themselves (news.ts) */ }

  const FF = 'https://www.forexfactory.com/';
  // Forex Factory: its own pages (in-app window on desktop, system browser on phone/web)
  const openFF = (u: string) => openCalendarSite(u);
  function adopt(node: HTMLElement) { node.appendChild(feed); }
</script>

<div class="np-top">{#if mobile}<button class="np-close ib" aria-label="ปิด" onclick={onclose}><Icon name="arrow-left" size={18} /></button>{/if}<h1><Icon name="newspaper" size={20} />ข่าวและปฏิทินเศรษฐกิจ</h1>
      <div class="np-ff"><button data-ff="news" onclick={() => openFF(FF + 'news')}><Icon name="external-link" size={14} />ข่าว Forex Factory</button><button data-ff="calendar" onclick={() => openFF(CALENDAR_SITE)}><Icon name="calendar-days" size={14} />ปฏิทิน Forex Factory</button></div></div>
    <div class="np-cols"><section class="np-news" use:adopt></section><aside class="np-cal np-ffcal">
      <div class="np-cal-h"><b><Icon name="calendar-days" size={16} />ปฏิทินเศรษฐกิจ</b></div>
      <p>ปฏิทินข่าวเศรษฐกิจ (เวลา ผลกระทบ ตัวเลขคาดการณ์) เปิดในหน้าเว็บของ Forex Factory เอง{mobile ? ' ในเบราว์เซอร์' : ' ในหน้าต่างแยก'}</p>
      <button class="primary np-ffcal-open" data-cal="open" onclick={() => openFF(CALENDAR_SITE)}><Icon name="external-link" size={15} />เปิดปฏิทิน Forex Factory</button>
      <p class="muted np-src">แอปไม่ดึงข้อมูลปฏิทินของ Forex Factory มาแสดงในแอป เพราะเงื่อนไขของเขาไม่อนุญาตให้นำข้อมูลไปเผยแพร่ต่อ · เส้นข่าวบนกราฟและการเตือนก่อนข่าวเปิดเองได้ที่ "การแจ้งเตือน" (ปิดไว้เป็นค่าเริ่มต้น)</p>
    </aside></div>
