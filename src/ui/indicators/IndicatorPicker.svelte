<script lang="ts">
  // "อินดิเคเตอร์" dialog: search (English / Thai names, aliases), categories, favourites, recently used, my scripts.
  // Clicking a row adds a NEW instance every time (several RSI or EMA lines are fine). Lives inside #ind-menu, so the
  // phone layout borrows it as a bottom sheet (src/app/mobile.ts). State: src/chart/ind-chart.ts (pickerApi).
  import { untrack } from 'svelte';
  import Icon from '../Icon.svelte';
  import type { IndicatorDef } from '../../core/indicators/index';
  import type { PickerApi } from '../../chart/ind-chart';
  let { api }: { api: PickerApi } = $props();
  let q = $state('');
  // the api object never changes for one opening of the dialog: read the start values once
  let tab = $state<string>(untrack(() => (api.favs().length ? 'fav' : 'all')));
  let favs = $state<string[]>(untrack(() => api.favs()));
  let recent = $state<string[]>(untrack(() => api.recent()));
  let input: HTMLInputElement | undefined = $state();
  const list = $derived.by((): IndicatorDef[] => {
    if (q.trim()) return api.search(q);
    if (tab === 'fav') return favs.map((id) => api.get(id)).filter((d): d is IndicatorDef => !!d);
    if (tab === 'recent') return recent.map((id) => api.get(id)).filter((d): d is IndicatorDef => !!d);
    if (tab === 'all') return api.all;
    return api.all.filter((d) => d.category === tab);
  });
  const add = (d: IndicatorDef) => { api.add(d.id); recent = api.recent(); };
  const fav = (e: Event, d: IndicatorDef) => { e.stopPropagation(); favs = api.toggleFav(d.id); };
  $effect(() => { if (input && !api.mobile) input.focus(); });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); api.close(); }
    else if (e.key === 'Enter' && list[0]) { e.preventDefault(); add(list[0]); }
  };
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  const ROW = 'ip-row flex items-stretch gap-1 rounded-md hover:bg-surface';
  const MAIN = 'ip-main grid min-w-0 flex-1 cursor-pointer gap-px px-2 py-1.5 text-left';
  const N = 'ip-n flex flex-wrap items-center gap-1.5 font-semibold';
  const BADGE = 'ip-badge rounded-lg px-[5px] text-[10px] font-medium';
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="ip flex max-h-[min(72vh,640px)] w-[min(560px,92vw)] flex-col mobile:max-h-none mobile:w-full" onclick={(e) => e.stopPropagation()}>
  <div class="ip-h flex items-center justify-between px-1 pt-0.5 pb-2 [&_small]:font-normal [&_small]:text-muted-foreground">
    <b><Icon name="activity" /> อินดิเคเตอร์ <small>({api.all.length})</small></b>
    <Button variant="ghost" size="icon-sm" class="ip-x" aria-label="ปิด" onclick={api.close}><Icon name="x" /></Button>
  </div>
  <label class="ip-search flex items-center gap-1.5 rounded-md border bg-surface px-2 [&_input]:min-w-0 [&_input]:flex-1 [&_input]:border-0 [&_input]:bg-transparent [&_input]:py-[7px] [&_input]:outline-none"><Icon name="search" size={14} /><input bind:this={input} bind:value={q} onkeydown={onKey} placeholder="ค้นหา เช่น RSI, ค่าเฉลี่ย, โบลลิงเจอร์…" aria-label="ค้นหาอินดิเคเตอร์" data-ip="search"></label>
  {#if !q.trim()}
    <div class="ip-tabs mt-2 mb-1 flex flex-wrap gap-1" role="tablist">
      <Button variant="secondary" size="xs" role="tab" class={cn('h-auto rounded-full px-2 py-[3px] text-sm', tab === 'fav' && 'on border-primary bg-primary text-white hover:bg-primary hover:text-white')} aria-selected={tab === 'fav'} data-tab="fav" onclick={() => (tab = 'fav')}><Icon name="star" size={13} /> โปรด ({favs.length})</Button>
      <Button variant="secondary" size="xs" role="tab" class={cn('h-auto rounded-full px-2 py-[3px] text-sm', tab === 'recent' && 'on border-primary bg-primary text-white hover:bg-primary hover:text-white')} aria-selected={tab === 'recent'} data-tab="recent" onclick={() => (tab = 'recent')}><Icon name="clock" size={13} /> ล่าสุด</Button>
      <Button variant="secondary" size="xs" role="tab" class={cn('h-auto rounded-full px-2 py-[3px] text-sm', tab === 'all' && 'on border-primary bg-primary text-white hover:bg-primary hover:text-white')} aria-selected={tab === 'all'} data-tab="all" onclick={() => (tab = 'all')}>ทั้งหมด</Button>
      {#each api.categories as c}<Button variant="secondary" size="xs" role="tab" class={cn('h-auto rounded-full px-2 py-[3px] text-sm', tab === c.id && 'on border-primary bg-primary text-white hover:bg-primary hover:text-white')} aria-selected={tab === c.id} data-tab={c.id} title={c.name} onclick={() => (tab = c.id)}>{c.nameTh}</Button>{/each}
      <Button variant="secondary" size="xs" role="tab" class={cn('h-auto rounded-full px-2 py-[3px] text-sm', tab === 'scripts' && 'on border-primary bg-primary text-white hover:bg-primary hover:text-white')} aria-selected={tab === 'scripts'} data-tab="scripts" onclick={() => (tab = 'scripts')}><Icon name="code" size={13} /> สคริปต์ของฉัน</Button>
    </div>
  {/if}
  <div class="ip-list mt-1 min-h-[120px] flex-1 overflow-y-auto" role="list">
    {#if tab === 'scripts' && !q.trim()}
      {#each api.scripts() as s (s.id)}
        <div class={ROW} role="listitem" data-script={s.id}>
          <button data-slot="button" class={MAIN} onclick={() => api.addScript(s.id)}><span class={N}>{s.name}</span></button>
          <Button variant="outline" size="xs" class="ip-btn self-center" onclick={() => api.editScript(s.id)}>แก้โค้ด</Button>
        </div>
      {/each}
      <div class={ROW} role="listitem"><button data-slot="button" class={MAIN} data-new onclick={api.newScript}><span class={N}><Icon name="pencil" size={14} /> เขียน indicator ใหม่…</span></button></div>
    {:else}
      {#each list as d (d.id)}
        <div class={ROW} role="listitem" data-type={d.id}>
          <button data-slot="button" class={MAIN} onclick={() => add(d)} title={d.desc}>
            <span class={N}>{d.name}
              {#if d.repaints}<span class="{BADGE} bg-warn-bg text-warn-fg" title="ค่าย้อนหลังเปลี่ยนได้เมื่อมีแท่งใหม่">วาดใหม่</span>{/if}
              {#if d.volume}<span class="{BADGE} bg-[var(--info-bg)] text-link" title="ใช้วอลุ่ม (MT5 = tick volume)">วอลุ่ม</span>{/if}
              {#if d.placement === 'pane'}<span class="{BADGE} bg-[var(--tint)] text-muted-foreground">หน้าต่างแยก</span>{/if}</span>
            <span class="ip-th text-sm text-text-2">{d.nameTh}</span>
            <span class="ip-d truncate text-[11.5px] text-muted-foreground mobile:whitespace-normal">{d.desc}</span>
          </button>
          <button data-slot="button" class={cn('ip-fav cursor-pointer px-2 text-muted-foreground', favs.includes(d.id) && 'on text-warn [&_svg]:fill-current')} aria-label={favs.includes(d.id) ? 'เอาออกจากรายการโปรด' : 'เพิ่มในรายการโปรด'} aria-pressed={favs.includes(d.id)} onclick={(e) => fav(e, d)}><Icon name="star" size={15} /></button>
        </div>
      {:else}
        <p class="ip-empty px-2 py-4 text-center text-muted-foreground">{tab === 'fav' && !q.trim() ? 'ยังไม่มีรายการโปรด — กดดาวข้างชื่ออินดิเคเตอร์' : tab === 'recent' && !q.trim() ? 'ยังไม่ได้ใช้อินดิเคเตอร์' : 'ไม่พบ — ลองคำอื่น เช่น "ค่าเฉลี่ย" หรือ "macd"'}</p>
      {/each}
    {/if}
  </div>
  <div class="ip-f mt-1.5 flex flex-wrap items-center gap-1.5 border-t pt-2">
    <span class="ip-on mr-auto text-sm text-muted-foreground" title="ชุดเดียวกันแสดงทุก symbol">บนกราฟ {api.count()} ตัว (ทุก symbol)</span>
  </div>
</div>

