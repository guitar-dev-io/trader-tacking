<script lang="ts">
  // Economic calendar of the week (data: extras.ts NEWS.week, from Forex Factory's public weekly file).
  // Clicking an event opens that day on Forex Factory (its own page; nothing is copied).
  import Icon from '../../ui/Icon.svelte';
  import { store } from '../../state';
  import { NEWS } from '../../app/extras';
  import { calendarFeatures } from '../../app/calendar-source';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  const HEAD = 'np-cal-h mb-2.5 flex flex-wrap items-center justify-between gap-2 [&>b]:flex [&>b]:items-center [&>b]:gap-1.5';
  const SEG_BTN = 'h-auto rounded-none px-2.5 py-1 text-sm font-normal text-muted-foreground';
  const SEG_ON = 'on bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground';

  let { version = 0, openFF }: { version?: number; openFF: (url: string) => void } = $props();
  type Ev = { t: number; impact: string; ccy: string; title: string; when: string; forecast?: string; previous?: string };

  const FF = 'https://www.forexfactory.com/';
  const ny = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleString('en-US', { ...o, timeZone: 'America/New_York' });
  const ffDay = (t: number) => { const d = new Date(t * 1000); return FF + 'calendar?day=' + ny(d, { month: 'short' }).toLowerCase() + ny(d, { day: 'numeric' }) + '.' + ny(d, { year: 'numeric' }); };
  const dayName = (t: number) => new Date(t * 1000).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'short' });

  // provider terms: the week's events are only fetched/shown after the user opts in (calendar-source.ts)
  let on = $state(calendarFeatures.on());
  calendarFeatures.onChange((v) => { on = v; });
  let calAll = $state(store.get('np.calAll', false));
  function setAll(v: boolean) { calAll = v; store.set('np.calAll', v); }

  const data = $derived.by(() => {
    void version;                                   // re-read when the page asks (open / 30 s timer)
    if (typeof NEWS === 'undefined' || !NEWS.week) return null;
    const now = Date.now() / 1000;
    const list: Ev[] = NEWS.week(!calAll).filter((e: Ev) => e.impact !== 'Holiday' && (calAll || e.impact !== 'Low'));
    const days = new Map<string, Ev[]>();
    for (const e of list) { const k = new Date(e.t * 1000).toDateString(); if (!days.has(k)) days.set(k, []); days.get(k)!.push(e); }
    return { now, list, days: [...days.values()], next: list.find((e) => e.t > now), ccys: (NEWS.ccys ? NEWS.ccys() : []).join('/') };
  });
  const imp = (i: string) => (i === 'High' ? 'hi' : i === 'Medium' ? 'md' : 'lo');
</script>

{#if !on}
<div class={HEAD}><b><Icon name="calendar-days" size={16} />ปฏิทินเศรษฐกิจ</b></div>
<div class="np-optin grid gap-2.5 rounded-[10px] border bg-panel p-3 [&_p]:m-0" data-cal-optin>
  <p>ปฏิทินเศรษฐกิจดูได้บนเว็บ Forex Factory โดยตรง แอปไม่ได้ดึงข้อมูลปฏิทินมาแสดงจนกว่าคุณจะเลือกเปิดใช้</p>
  <Button class="btn primary justify-self-start" data-ff="calendar-open" onclick={() => openFF(FF + 'calendar')}><Icon name="external-link" size={14} />เปิดปฏิทิน Forex Factory</Button>
  <label class="np-optin-l flex items-start gap-2 text-base"><input type="checkbox" data-cal-enable onchange={(e) => calendarFeatures.set((e.currentTarget as HTMLInputElement).checked)} /> {calendarFeatures.label()}</label>
  <p class="muted">ข้อมูลเป็นของผู้ให้บริการภายนอก ตรวจเงื่อนไขการใช้งานของเว็บนั้นก่อนเปิดใช้</p>
</div>
{:else if data}
<div class={HEAD}><b><Icon name="calendar-days" size={16} />ปฏิทินเศรษฐกิจสัปดาห์นี้</b>
  <div class="np-seg flex overflow-hidden rounded-lg border"><Button variant="ghost" data-ca="0" class={cn(SEG_BTN, !calAll && SEG_ON)} onclick={() => setAll(false)}>{data.ccys} สำคัญ</Button><Button variant="ghost" data-ca="1" class={cn(SEG_BTN, calAll && SEG_ON)} onclick={() => setAll(true)}>ทั้งหมด</Button></div></div>
{#if data.next}<div class={cn('np-next mb-2.5 flex flex-col rounded-[10px] bg-surface px-3 py-2.5', data.next.impact === 'High' && 'hi shadow-[inset_3px_0_var(--down)]')}><small class="text-xs text-muted-foreground">ถัดไป</small><b>{data.next.ccy} {data.next.title}</b><span class="text-[12.5px] text-text-2">{data.next.when}{data.next.forecast ? ' · คาด ' + data.next.forecast : ''}</span></div>{/if}
{#if data.list.length}{#each data.days as es}<div class="np-day"><div class="np-dh sticky -top-3.5 border-b bg-panel pt-2 pb-1 text-[12.5px] font-semibold text-text-2">{dayName(es[0].t)}</div>
  {#each es as e}<div class={cn('np-ev grid cursor-pointer grid-cols-[10px_42px_34px_1fr_auto] items-baseline gap-1.5 border-b py-[7px] text-base hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary', e.t < data.now && 'past opacity-45', e.t > data.now && e.t - data.now < 3600 && 'soon bg-warn/15')} data-fft={e.t} title="ดูรายละเอียดบน Forex Factory" role="link" tabindex="0" onclick={() => openFF(ffDay(e.t))} onkeydown={(ev) => { if (ev.key === 'Enter') openFF(ffDay(e.t)); }}><i class="imp {imp(e.impact)}"></i>
    <span class="np-time text-muted-foreground tabular-nums">{e.when.split(' ').pop()}</span><span class="np-ccy font-bold">{e.ccy}</span><span class="np-title">{e.title}</span>
    <span class="np-fc text-right text-[11.5px] text-muted-foreground">{e.forecast ? 'คาด ' + e.forecast : ''}{#if e.previous}<small class="block">ก่อนหน้า {e.previous}</small>{/if}</span></div>{/each}</div>{/each}{:else}<p class="muted">ยังไม่มีข้อมูลปฏิทิน หรือโหลดไม่ได้</p>{/if}
<p class="muted np-src mt-2.5 text-[11.5px]">ข้อมูลจาก Forex Factory (กดที่รายการเพื่อดูบนเว็บ) · <i class="imp hi"></i> สูง <i class="imp md"></i> กลาง · เวลาตาม timezone กราฟ</p>
{/if}
