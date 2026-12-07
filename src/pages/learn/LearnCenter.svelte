<script lang="ts">
  // Learning center ("ศูนย์การเรียนรู้"): category list on the left, one lesson at a time in a readable column,
  // progress, a beginner path and the practice tools. Clicks on [data-v] buttons (also inside the lesson HTML)
  // are handled by one delegated listener on the page root (index.ts), as before.
  import Icon from '../../ui/Icon.svelte';
  import { store } from '../../state';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';

  // list (left)
  const ITEM = 'lc-item flex w-full cursor-pointer items-center justify-start gap-2 rounded-[7px] px-2.5 py-[7px] text-left text-base leading-[1.35] text-text-2 hover:bg-hover hover:text-foreground mobile:p-2.5 mobile:text-[14px] [&>span:not(.ic)]:min-w-0 [&>span:not(.ic)]:flex-1 [&>span:not(.ic)]:text-left [&_small]:text-xs [&_small]:text-muted-foreground [&_.lc-st]:flex-none [&_.lc-st]:text-muted-foreground [&_.lc-st]:opacity-70';
  const ITEM_ON = 'on bg-primary/14 font-semibold text-foreground';
  const CAT_H = 'lc-cat-h flex w-full items-center justify-start gap-2 rounded-[7px] px-2.5 py-2 text-left text-base font-semibold text-foreground [&>span:not(.ic)]:flex-1 [&>span:not(.ic)]:text-left [&_small]:text-xs [&_small]:font-normal [&_small]:text-muted-foreground';
  const CAT_B = 'lc-cat-b ml-[17px] border-l pb-1.5 pl-3.5';
  // reading column (right)
  const DOC = 'lc-doc mx-auto max-w-[760px] px-8 pt-7 pb-[60px] mobile:px-4 mobile:pt-3 mobile:pb-[90px] [&>h1]:mt-1.5 [&>h1]:mb-2 [&>h1]:text-[26px] [&>h1]:leading-[1.3] [&>h1]:tracking-[-.01em] mobile:[&>h1]:text-[21px] [&>h2]:mt-7 [&>h2]:mb-3 [&>h2]:flex [&>h2]:items-center [&>h2]:gap-2 [&>h2]:text-[17px] [&>h2_svg]:text-primary';
  const CRUMB = 'lc-crumb flex items-center gap-1 text-[12.5px] text-muted-foreground';
  const LINK = 'cursor-pointer text-[12.5px] text-link hover:underline';
  const META = 'lc-meta mb-[18px] flex flex-wrap items-center gap-1.5 border-b pb-4 text-base text-muted-foreground';
  const PN = 'flex min-w-0 cursor-pointer items-center gap-2.5 rounded-[10px] border bg-panel px-3.5 py-3 text-left text-foreground hover:border-primary';
  const DISC = 'lc-disc mt-7 text-[12.5px] text-muted-foreground';
  const BAR = 'lc-bar h-[5px] overflow-hidden rounded bg-surface';
  const TILE = 'flex cursor-pointer items-center rounded-[10px] border bg-panel text-left text-foreground hover:border-primary';
  const CARDS = 'lc-cards grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3 mobile:grid-cols-2';
  const CARD = 'lc-card flex cursor-pointer flex-col items-start gap-1.5 rounded-xl border bg-panel p-4 text-left text-foreground hover:-translate-y-px hover:border-primary [&>b]:text-[14.5px] [&>small]:text-[12.5px] [&>small]:leading-normal [&>small]:text-muted-foreground';
  const CI = 'lc-ci grid size-9 place-items-center rounded-[9px] bg-primary/14 text-primary';
  import { lc, all, byId, cats, catOf, PRACTICE, PATH, read, openCats, progress, firstUnread, type Lesson, type Practice } from './model.svelte';

  let { mobile, onclose, onback, refs }: {
    mobile: boolean; onclose: () => void; onback: () => void;
    refs: { main?: HTMLElement; doc?: HTMLElement; q?: HTMLInputElement; nav?: HTMLElement };
  } = $props();

  const match = (l: Lesson) => !lc.term || l.q.includes(lc.term);
  const navCats = $derived(cats.map((c) => ({ c, ls: all.filter((l) => l.c === c.id && match(l)) })).filter((x) => x.ls.length));
  const hits = $derived(navCats.reduce((s, x) => s + x.ls.length, 0));
  const total = $derived(progress());
  const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

  const lesson = $derived(byId.get(lc.view));
  const practice = $derived(PRACTICE.find((x) => x.id === lc.view));
  // home: where to continue
  const homeNext = $derived.by(() => {
    void read.size;
    const last = byId.get(store.get('lc.last', '')), next = last && !read.has(last.id) ? last : all.find((l) => !read.has(l.id));
    return { last, next };
  });
  const nb = (l: Lesson) => { const i = all.indexOf(l); return { prev: all[i - 1], next: all[i + 1] }; };
</script>

{#snippet bar(n: number, of: number, cls = '')}<div class={cn(BAR, cls)}><i class="block h-full rounded bg-up" style="width:{pct(n, of)}%"></i></div>{/snippet}

{#snippet lessonView(l: Lesson)}
  {@const p = nb(l)}
  {@const c = catOf(l.c)}
  {@const isRead = read.has(l.id)}
  {@const pr = progress(l.c)}
  <div class={CRUMB}><button data-slot="button" class={LINK} data-v="home">ศูนย์การเรียนรู้</button><Icon name="chevron-right" size={12} /><button data-slot="button" class={LINK} data-v={firstUnread(l.c)!.id} data-cat-open={l.c}>{c.name}</button></div>
      <h1>{l.title}</h1>
      <div class={META}><Icon name={c.icon || 'book-open'} size={14} />{c.name} · บทที่ {all.filter((x) => x.c === l.c).indexOf(l) + 1}/{pr.of} · <Icon name="clock" size={14} />อ่าน ~{l.min} นาที{#if isRead} · <span class="lc-readtag inline-flex items-center gap-1 text-up"><Icon name="circle-check" size={14} />อ่านแล้ว</span>{/if}</div>
      <article class="lc-body" id="lessons">{@html l.b}</article>
      <div class="lc-mark mt-7 mb-4 flex justify-center"><button data-slot="button" class={cn('lc-markbtn inline-flex cursor-pointer items-center gap-2 rounded-full border bg-surface px-[18px] py-[9px] text-[14px] text-text-2 hover:border-up hover:text-foreground', isRead && 'on border-up bg-up/12 text-up hover:text-up')} data-mark={l.id}><Icon name={isRead ? 'circle-check' : 'circle-dashed'} size={16} />{isRead ? 'อ่านแล้ว' : 'ทำเครื่องหมายว่าอ่านแล้ว'}</button></div>
      <div class="lc-pn grid grid-cols-2 gap-3 mobile:sticky mobile:bottom-0 mobile:bg-background mobile:py-2.5 [&_b]:truncate [&_b]:text-[14px] mobile:[&_b]:text-base [&_small]:text-sm [&_small]:text-muted-foreground [&_span:not(.ic)]:flex [&_span:not(.ic)]:min-w-0 [&_span:not(.ic)]:flex-1 [&_span:not(.ic)]:flex-col">{#if p.prev}<button data-slot="button" class={cn(PN, 'lc-prev')} data-v={p.prev.id}><Icon name="chevron-left" size={18} /><span><small>ก่อนหน้า</small><b>{p.prev.title}</b></span></button>{:else}<span></span>{/if}
        {#if p.next}<button data-slot="button" class={cn(PN, 'lc-next justify-end text-right')} data-v={p.next.id} data-readnext={l.id}><span><small>ถัดไป{p.next.c !== l.c ? ' · ' + catOf(p.next.c).name : ''}</small><b>{p.next.title}</b></span><Icon name="chevron-right" size={18} /></button>{:else}<span></span>{/if}</div>
{/snippet}

{#snippet practiceView(p: Practice)}
  <div class={CRUMB}><button data-slot="button" class={LINK} data-v="home">ศูนย์การเรียนรู้</button><Icon name="chevron-right" size={12} /><span>ฝึก</span></div>
      <h1>{p.title}</h1><div class={META}><Icon name={p.icon} size={14} />{p.sub}</div><div class="lc-body lc-prac-body [&_.mm-widget]:mt-1" id="lessons">{#if p.id === 'p:mmquiz'}<div class="mm-widget" data-w="quiz"></div>{:else if p.id === 'p:mmplan'}<div class="mm-widget" data-w="plan"></div>{:else}<div class="lc-replay [&_ol]:pl-5"><p>Replay ย้อนกราฟไปจุดหนึ่งในอดีตแล้วเล่นทีละแท่งโดยไม่เห็นอนาคต ฝึกอ่านโครงสร้าง ตีโซน วางคำสั่งจำลองพร้อม SL/TP แล้วดูผลจริงของกราฟ</p>
          <ol><li>กด <b>สุ่มโจทย์บนกราฟ</b> — แอปจะเปิดกราฟและย้อนไปจุดสุ่ม</li><li>วิเคราะห์แล้ววางคำสั่งจำลองในแท็บ <b>ฝึก</b> ด้านขวา (หรือกดข้าม)</li><li>แอปเล่นกราฟต่อจนรู้ผล แล้วเก็บสถิติให้</li></ol>
          <div class="lc-btns my-4 flex flex-wrap gap-2.5"><Button size="lg" class="primary gap-2 rounded-[9px] text-[14px]" data-replay="quiz"><Icon name="target" size={16} />สุ่มโจทย์บนกราฟ</Button><Button variant="outline" size="lg" class="gap-2 rounded-[9px] text-[14px]" data-replay="pick"><Icon name="rewind" size={16} />เลือกจุดเริ่มเอง</Button></div>
          <p class={DISC}>คีย์ลัดบนกราฟ: Space = เล่น/หยุด · → = 1 แท่ง · Shift+→ = 10 แท่ง · ← = ถอย</p></div>{/if}</div>
{/snippet}

{#snippet homeView()}
  {@const t = total}
  {@const next = homeNext.next}
  {@const last = homeNext.last}
  <div class="lc-hero rounded-2xl border bg-[linear-gradient(135deg,color-mix(in_srgb,var(--accent)_22%,var(--panel)),var(--panel)_70%)] px-7 py-[26px] mobile:p-[18px] [&>p]:mt-0 [&>p]:mb-4 [&>p]:text-text-2"><h1 class="mt-0 mb-1.5 text-[26px] mobile:text-[21px]">ศูนย์การเรียนรู้ Price Action</h1>
        <p>อ่านกราฟเป็นทีละขั้น ตั้งแต่แท่งเทียนจนถึงการบริหารเงิน — {all.length} บท พร้อมภาพประกอบและแบบฝึก</p>
        <div class="lc-total flex items-center gap-4"><div class="whitespace-nowrap text-text-2"><b class="mr-1 text-[22px] text-foreground">{t.n}</b><span>/ {t.of} บทที่อ่านแล้ว</span></div>{@render bar(t.n, t.of, 'h-2 flex-1')}</div></div>
      {#if next}<button data-slot="button" class="lc-continue relative mt-3.5 flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-xl border border-primary bg-panel py-4 pr-[52px] pl-[18px] text-left text-foreground hover:bg-[color-mix(in_srgb,var(--accent)_8%,var(--panel))] [&>b]:text-base [&>small]:text-muted-foreground" data-v={next.id}><span class="lc-k text-sm font-semibold tracking-[.02em] text-primary uppercase">{last && next === last ? 'อ่านต่อจากที่ค้างไว้' : t.n ? 'บทถัดไป' : 'เริ่มบทแรก'}</span>
        <b>{next.title}</b><small>{catOf(next.c).name} · อ่าน ~{next.min} นาที</small><Icon name="chevron-right" size={20} cls="lc-go absolute right-[18px] top-1/2 -translate-y-1/2 text-primary" /></button>{:else}<div class="lc-done mt-3.5 flex items-center gap-2.5 rounded-xl bg-up/12 p-4 text-up"><Icon name="trophy" size={20} /><b>อ่านครบทุกบทแล้ว — เยี่ยมมาก!</b></div>{/if}
      <h2><Icon name="route" size={18} />เส้นทางสำหรับมือใหม่</h2>
      <ol class="lc-path m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2.5 p-0 mobile:grid-cols-2">{#each PATH as p, i}{@const pr = progress(p.c)}{@const f = firstUnread(p.c)}{@const done = pr.n === pr.of}<li class={done ? 'done' : ''}><button data-slot="button" class={cn(TILE, 'h-full w-full gap-2.5 p-3 [&>span:last-child]:flex [&>span:last-child]:flex-1 [&>span:last-child]:flex-col [&_small]:text-sm [&_small]:text-muted-foreground')} data-v={f ? f.id : 'home'}>
          <span class={cn('lc-step grid size-[26px] flex-none place-items-center rounded-full text-base font-bold', done ? 'bg-up text-white' : 'bg-surface text-text-2')}>{#if done}<Icon name="check" size={14} />{:else}{i + 1}{/if}</span><span><b>{p.t}</b><small>{pr.n}/{pr.of} บท</small></span></button></li>{/each}</ol>
      <h2><Icon name="book-open" size={18} />หมวดบทเรียน</h2>
      <div class={CARDS}>{#each cats as c}{@const pr = progress(c.id)}{@const f = firstUnread(c.id)}<button data-slot="button" class={CARD} data-v={f ? f.id : 'home'}>
          <span class={CI}><Icon name={c.icon || 'book-open'} size={20} /></span><b>{c.name}</b><small>{pr.n}/{pr.of} บท</small>{@render bar(pr.n, pr.of, 'mt-auto w-full')}</button>{/each}</div>
      <h2><Icon name="target" size={18} />ฝึกทำ</h2>
      <div class={cn(CARDS, 'lc-pcards')}>{#each PRACTICE as p}<button data-slot="button" class={CARD} data-v={p.id}><span class={CI}><Icon name={p.icon} size={20} /></span><b>{p.title}</b><small>{p.sub}</small></button>{/each}</div>
      <p class={DISC}>เนื้อหาเพื่อการเรียนรู้ ไม่ใช่คำแนะนำการลงทุน — การเทรดมีความเสี่ยง</p>
{/snippet}

<aside class="lc-side flex min-h-0 w-[300px] flex-none flex-col border-r bg-panel mobile:w-full mobile:border-r-0 [.m-reading_&]:hidden">
      <div class="lc-brand flex items-center gap-2 px-4 pt-4 pb-2.5 text-[15px] [&>.ic]:text-primary"><Icon name="graduation-cap" size={20} /><b>ศูนย์การเรียนรู้</b>{#if mobile}<Button variant="ghost" size="icon-sm" class="lc-close ml-auto" aria-label="ปิด" onclick={onclose}><Icon name="x" size={18} /></Button>{/if}</div>
      <label class="lc-search mx-3 mb-2 flex h-9 items-center gap-2 rounded-[9px] border bg-surface px-2.5 text-muted-foreground focus-within:border-primary"><Icon name="search" size={15} /><input data-slot="input" class="h-[34px] min-w-0 flex-1 text-foreground" type="search" placeholder="ค้นหา เช่น hammer, demand, fibo, lot" aria-label="ค้นหาบทเรียน" bind:this={refs.q}><kbd class="rounded-sm border px-[5px] text-xs text-muted-foreground">/</kbd></label>
      <nav class="lc-nav flex-1 overflow-auto px-2 pt-1 pb-5 [scrollbar-width:thin]" bind:this={refs.nav}><button data-slot="button" class={cn(ITEM, 'lc-home mb-1.5', lc.view === 'home' && ITEM_ON)} data-v="home"><Icon name="house" size={15} /><span>หน้าแรก</span><small>{total.n}/{total.of}</small></button>{#each navCats as { c, ls }}{@const p = progress(c.id)}{@const open = !!lc.term || openCats.has(c.id) || ls.some((l) => l.id === lc.view)}<div class={cn('lc-cat mt-0.5', open && 'open')} data-cat={c.id}>
        <button data-slot="button" class={cn(CAT_H, 'cursor-pointer hover:bg-hover')} data-cat-t={c.id}><Icon name={c.icon || 'book-open'} size={15} /><span>{c.name}</span><small>{lc.term ? ls.length : p.n + '/' + p.of}</small><Icon name="chevron-right" size={14} cls={cn('lc-chev ml-0.5 text-muted-foreground transition-transform', open && 'rotate-90')} /></button>
        <div class={cn(CAT_B, !open && 'hidden')}>{#each ls as l}<button data-slot="button" class={cn(ITEM, 'lc-les', lc.view === l.id && ITEM_ON, read.has(l.id) && 'read [&_.lc-st]:text-up [&_.lc-st]:opacity-100')} data-v={l.id}><Icon name={read.has(l.id) ? 'circle-check' : 'circle-dashed'} size={14} cls="lc-st" /><span>{l.title}</span></button>{/each}</div></div>{/each}{#if lc.term && !hits}<p class="lc-empty p-2.5 text-base text-muted-foreground">ไม่พบบทเรียนที่มีคำว่า “{lc.term}”</p>{/if}{#if !lc.term}<div class="lc-cat open lc-prac mt-2.5 border-t pt-2"><div class={cn(CAT_H, 'static')}><Icon name="target" size={15} /><span>ฝึก</span></div>
      <div class={CAT_B}>{#each PRACTICE as p}<button data-slot="button" class={cn(ITEM, lc.view === p.id && ITEM_ON)} data-v={p.id}><Icon name={p.icon} size={14} cls="lc-st" /><span>{p.title}</span></button>{/each}</div></div>{/if}</nav>
    </aside>
    <main class="lc-main min-w-0 flex-1 overflow-auto scroll-smooth mobile:hidden [.m-reading_&]:block" bind:this={refs.main}>{#if mobile}<div class="lc-mbar sticky top-0 z-[2] flex items-center border-b bg-background/90 px-2.5 py-2 backdrop-blur-sm"><button data-slot="button" class="lc-back inline-flex items-center gap-1.5 px-1.5 py-1 text-[14px] text-link" aria-label="กลับ" onclick={onback}><Icon name="arrow-left" size={18} /><span>บทเรียนทั้งหมด</span></button></div>{/if}<div class={cn(DOC, lesson ? 'lesson' : practice ? 'practice' : 'home max-w-[980px]')} bind:this={refs.doc}>{#if lesson}{@render lessonView(lesson)}{:else if practice}{@render practiceView(practice)}{:else}{@render homeView()}{/if}</div></main>
