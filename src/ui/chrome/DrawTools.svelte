<script lang="ts">
  // The left drawing toolbar (#tools): one button per tool group (the last-used tool of the group shows; the corner
  // mark opens the group's flyout), then magnet / lock / hide-all / object tree / export-import / clear.
  // State comes from draw.ts (drawTools store); #t-io-g gets its menu from drawings-transfer.ts.
  import { cn } from '../../lib/utils';
  import { ICON } from '../../app/icons';
  import { drawTools, drawFly, FLY, FLY_ITEM, type DrawToolsApi } from './draw-tools';
  let { api }: { api: DrawToolsApi } = $props();
  const s = $derived($drawTools);
  const tip = (t: string) => { const d = s.tools[t]; return d ? d.name + (d.key ? ' (' + d.key + ')' : '') : t; };
  const BTN = 'inline-flex h-[34px] w-9 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 text-text-2 hover:bg-surface hover:text-[var(--strong)] mobile:size-10';
  const ON = 'on text-[#2962ff] hover:text-[#2962ff]';
  const ACTIVE = 'active bg-primary text-white [--icon-bg:var(--accent)] hover:bg-primary hover:text-white';
  const HIDE_TIP = 'ซ่อนรูปวาดทั้งหมด';
  const TG = 'tg relative flex items-center';
</script>

{#each s.groups as g, gi (gi)}
  {@const cur = s.sel[gi]}
  <div class={TG} data-g={gi}>
    <button data-slot="button" data-tool={cur} class={cn(BTN, s.tool === cur && ACTIVE)} title={tip(cur)}
      onclick={(e) => { e.stopPropagation(); if (g.length === 1) { api.setTool(g[0]); return; } drawFly.set($drawFly === gi ? null : gi); }}>{@html ICON.svg(s.tools[cur]?.icon || cur)}</button>
    {#if g.length > 1}<span class="more pointer-events-none absolute -right-[3px] bottom-[3px] size-0 -rotate-45 border-t-4 border-l-4 border-t-[#787b86] border-l-transparent"></span>{/if}
    {#if $drawFly === gi}
      <div class={FLY} role="menu">
        {#each g as t (t)}
          <button data-slot="button" data-t={t} role="menuitem" class={FLY_ITEM}
            onclick={(e) => { e.stopPropagation(); drawFly.set(null); api.pick(gi, t); }}>{@html ICON.svg(s.tools[t]?.icon || t, 18)} {s.tools[t]?.name}<small>{s.tools[t]?.key || ''}</small></button>
        {/each}
      </div>
    {/if}
  </div>
{/each}
<div class="sep my-1 h-px w-6 bg-[var(--line)] mobile:mx-1 mobile:my-0 mobile:h-6 mobile:w-px"></div>
<div class={TG}><button data-slot="button" id="t-magnet" class={cn(BTN, s.magnet && ON)} title="Magnet: ดูดเข้าราคา OHLC" onclick={api.magnet}>{@html ICON.svg('magnet')}</button></div>
<div class={TG}><button data-slot="button" id="t-lock" class={cn(BTN, s.locked && ON)} title="ล็อกรูปวาด (กันลาก/ลบโดยไม่ตั้งใจ)" onclick={api.lock}>{@html ICON.svg(s.locked ? 'lock' : 'unlock')}</button></div>
<div class={TG}><button data-slot="button" id="t-hide" class={cn(BTN, s.hidden && ON)} aria-pressed={s.hidden ? 'true' : 'false'} title={s.hidden ? 'แสดงรูปวาดทั้งหมด (ตอนนี้ซ่อนอยู่)' : HIDE_TIP} onclick={api.hide}>{@html ICON.svg(s.hidden ? 'eyeOff' : 'eye')}</button></div>
<div class={TG}><button data-slot="button" id="t-layers" class={BTN} title="รายการรูปวาด (Object tree)" onclick={(e) => { e.stopPropagation(); api.layers(); }}>{@html ICON.svg('layers')}</button></div>
<div class={TG} id="t-io-g"><button data-slot="button" id="t-io" class={BTN} title="ส่งออก / นำเข้าเส้น · TradingView (Export / Import drawings)" aria-haspopup="menu">{@html ICON.svg('file-braces')}</button></div>
<div class={TG}><button data-slot="button" id="t-clear" class={BTN} title="ลบรูปวาดทั้งหมด" onclick={api.clear}>{@html ICON.svg('trash')}</button></div>
