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
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="ip" onclick={(e) => e.stopPropagation()}>
  <div class="ip-h">
    <b><Icon name="activity" /> อินดิเคเตอร์ <small>({api.all.length})</small></b>
    <button class="ip-x" aria-label="ปิด" onclick={api.close}><Icon name="x" /></button>
  </div>
  <label class="ip-search"><Icon name="search" size={14} /><input bind:this={input} bind:value={q} onkeydown={onKey} placeholder="ค้นหา เช่น RSI, ค่าเฉลี่ย, โบลลิงเจอร์…" aria-label="ค้นหาอินดิเคเตอร์" data-ip="search"></label>
  {#if !q.trim()}
    <div class="ip-tabs" role="tablist">
      <button role="tab" class:on={tab === 'fav'} aria-selected={tab === 'fav'} data-tab="fav" onclick={() => (tab = 'fav')}><Icon name="star" size={13} /> โปรด ({favs.length})</button>
      <button role="tab" class:on={tab === 'recent'} aria-selected={tab === 'recent'} data-tab="recent" onclick={() => (tab = 'recent')}><Icon name="clock" size={13} /> ล่าสุด</button>
      <button role="tab" class:on={tab === 'all'} aria-selected={tab === 'all'} data-tab="all" onclick={() => (tab = 'all')}>ทั้งหมด</button>
      {#each api.categories as c}<button role="tab" class:on={tab === c.id} aria-selected={tab === c.id} data-tab={c.id} title={c.name} onclick={() => (tab = c.id)}>{c.nameTh}</button>{/each}
      <button role="tab" class:on={tab === 'scripts'} aria-selected={tab === 'scripts'} data-tab="scripts" onclick={() => (tab = 'scripts')}><Icon name="code" size={13} /> สคริปต์ของฉัน</button>
    </div>
  {/if}
  <div class="ip-list" role="list">
    {#if tab === 'scripts' && !q.trim()}
      {#each api.scripts() as s (s.id)}
        <div class="ip-row" role="listitem" data-script={s.id}>
          <button class="ip-main" onclick={() => api.addScript(s.id)}><span class="ip-n">{s.name}</span></button>
          <button class="ip-btn" onclick={() => api.editScript(s.id)}>แก้โค้ด</button>
        </div>
      {/each}
      <div class="ip-row" role="listitem"><button class="ip-main" data-new onclick={api.newScript}><span class="ip-n"><Icon name="pencil" size={14} /> เขียน indicator ใหม่…</span></button></div>
    {:else}
      {#each list as d (d.id)}
        <div class="ip-row" role="listitem" data-type={d.id}>
          <button class="ip-main" onclick={() => add(d)} title={d.desc}>
            <span class="ip-n">{d.name}
              {#if d.repaints}<span class="ip-badge warn" title="ค่าย้อนหลังเปลี่ยนได้เมื่อมีแท่งใหม่">วาดใหม่</span>{/if}
              {#if d.volume}<span class="ip-badge" title="ใช้วอลุ่ม (MT5 = tick volume)">วอลุ่ม</span>{/if}
              {#if d.placement === 'pane'}<span class="ip-badge muted">หน้าต่างแยก</span>{/if}</span>
            <span class="ip-th">{d.nameTh}</span>
            <span class="ip-d">{d.desc}</span>
          </button>
          <button class="ip-fav" class:on={favs.includes(d.id)} aria-label={favs.includes(d.id) ? 'เอาออกจากรายการโปรด' : 'เพิ่มในรายการโปรด'} aria-pressed={favs.includes(d.id)} onclick={(e) => fav(e, d)}><Icon name="star" size={15} /></button>
        </div>
      {:else}
        <p class="ip-empty">{tab === 'fav' && !q.trim() ? 'ยังไม่มีรายการโปรด — กดดาวข้างชื่ออินดิเคเตอร์' : tab === 'recent' && !q.trim() ? 'ยังไม่ได้ใช้อินดิเคเตอร์' : 'ไม่พบ — ลองคำอื่น เช่น "ค่าเฉลี่ย" หรือ "macd"'}</p>
      {/each}
    {/if}
  </div>
  <div class="ip-f">
    <span class="ip-on">บนกราฟ {api.count()} ตัว · {api.symbol()}</span>
    <button data-act="save-default" title="symbol ที่ยังไม่เคยตั้งค่าจะเริ่มด้วยชุดนี้" onclick={api.saveDefault}><Icon name="save" size={13} /> ใช้ชุดนี้เป็นค่าเริ่มต้น</button>
    <button data-act="load-default" onclick={api.loadDefault}><Icon name="rotate-ccw" size={13} /> กลับไปชุดค่าเริ่มต้น</button>
  </div>
</div>

<style>
  .ip { width: min(560px, 92vw); display: flex; flex-direction: column; max-height: min(72vh, 640px); }
  .ip-h { display: flex; align-items: center; justify-content: space-between; padding: 2px 4px 8px; }
  .ip-h small { color: var(--muted); font-weight: 400; }
  .ip-x { background: none; border: none; padding: 2px 4px; }
  .ip-search { display: flex; align-items: center; gap: 6px; border: 1px solid var(--line); border-radius: 6px; padding: 0 8px; background: var(--surface); }
  .ip-search input { flex: 1; border: none; background: transparent; padding: 7px 0; outline: none; min-width: 0; }
  .ip-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0 4px; }
  .ip-tabs button { font-size: 12px; padding: 3px 8px; border-radius: 12px; background: var(--surface-2); }
  .ip-tabs button.on { background: var(--accent); color: #fff; border-color: var(--accent); }
  .ip-list { overflow-y: auto; flex: 1; min-height: 120px; margin-top: 4px; }
  .ip-row { display: flex; align-items: stretch; gap: 4px; border-radius: 6px; }
  .ip-row:hover { background: var(--surface); }
  .ip-main { flex: 1; text-align: left; background: none; border: none; padding: 6px 8px; display: grid; gap: 1px; cursor: pointer; min-width: 0; }
  .ip-n { font-weight: 600; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .ip-th { color: var(--text-2); font-size: 12px; }
  .ip-d { color: var(--muted); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ip-badge { font-size: 10px; font-weight: 500; padding: 0 5px; border-radius: 8px; background: var(--info-bg); color: var(--link); }
  .ip-badge.warn { background: var(--warn-bg); color: var(--warn-fg); }
  .ip-badge.muted { background: var(--tint); color: var(--muted); }
  .ip-fav { background: none; border: none; color: var(--muted); padding: 0 8px; }
  .ip-fav.on { color: var(--warn); }
  .ip-fav.on :global(svg) { fill: currentColor; }
  .ip-btn { align-self: center; font-size: 11px; padding: 2px 8px; }
  .ip-empty { color: var(--muted); padding: 16px 8px; text-align: center; }
  .ip-f { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; border-top: 1px solid var(--line); padding-top: 8px; margin-top: 6px; }
  .ip-f .ip-on { color: var(--muted); font-size: 12px; margin-right: auto; }
  .ip-f button { font-size: 12px; padding: 3px 8px; }
  :global(body.mobile) .ip { width: 100%; max-height: none; }
  :global(body.mobile) .ip-d { white-space: normal; }
</style>
