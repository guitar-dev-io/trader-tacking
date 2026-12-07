<script lang="ts">
  import { MODAL, MODAL_BOX, MODAL_H } from '../chrome/dialog';
  // Settings of ONE indicator instance: inputs (with ranges), per-line colour / width / shown, levels (e.g. 70 / 30),
  // pane (own pane or shared with another indicator), visibility; "save as default for this indicator".
  // Works on a copy: nothing changes until ตกลง. Opened from the legend (gear) — src/chart/ind-chart.ts.
  import { untrack } from 'svelte';
  import Icon from '../Icon.svelte';
  import type { SettingsApi } from '../../chart/ind-chart';
  let { api }: { api: SettingsApi } = $props();
  const d = $derived(api.def);
  let draft = $state(untrack(() => JSON.parse(JSON.stringify(api.ind))));
  draft.colors ??= {}; draft.widths ??= {}; draft.off ??= {};
  let levels = $state(untrack(() => api.levels.join(', ')));
  let saved = $state(false);
  const color = (k: string) => draft.colors[k] || api.color(k);
  const width = (k: string) => draft.widths[k] || api.width(k);
  const shown = (k: string) => (k in draft.off ? !draft.off[k] : api.shown(k));
  function result() {
    const out = JSON.parse(JSON.stringify(draft));
    const lv = levels.split(/[,\s]+/).map((x) => parseFloat(x)).filter((x) => Number.isFinite(x));
    if (d && (d.placement === 'pane' || api.isCustom)) out.levels = lv;
    return out;
  }
  const ok = () => api.apply(result());
  const reset = () => { draft.params = api.defaultParams(); draft.colors = {}; draft.widths = {}; draft.off = {}; levels = (d?.levels || []).join(', '); };
  const asDefault = () => { api.saveTypeDefault(result()); saved = true; };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') api.cancel(); else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') ok(); };
  const isoLocal = (v: unknown) => (typeof v === 'string' ? v.replace('Z', '').slice(0, 16) : '');
  import { Button } from '../../lib/components/ui/button';
</script>

<svelte:window onkeydown={onKey} />
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="{MODAL} ind-set" onclick={(e) => { if (e.target === e.currentTarget) api.cancel(); }}>
  <div class={MODAL_BOX} role="dialog" aria-modal="true" aria-label={'ตั้งค่า ' + api.title}>
    <div class={MODAL_H}><span><Icon name="settings" /> {api.title}</span><button class="x" aria-label="ปิด" onclick={api.cancel}><Icon name="x" /></button></div>
    {#if d}<p class="is-desc -mt-1 mb-1.5 text-sm text-muted-foreground">{d.nameTh} — {d.desc}</p>{/if}
    {#if api.notes.length}<div class="is-notes [&_p]:my-1 [&_p]:rounded-md [&_p]:bg-warn-bg [&_p]:px-2 [&_p]:py-1 [&_p]:text-sm [&_p]:text-warn-fg">{#each api.notes as n}<p><Icon name="info" size={13} /> {n}</p>{/each}</div>{/if}

    {#if api.inputs.length}
      <h4>ค่าที่ใช้คำนวณ</h4>
      <div class="is-grid grid grid-cols-[minmax(120px,1fr)_minmax(110px,160px)] items-center gap-x-2.5 gap-y-1.5 mobile:grid-cols-2 [&_input[type=checkbox]]:justify-self-start [&_label]:text-text-2">
        {#each api.inputs as i (i.key)}
          <label for={'is-' + i.key}>{i.label}</label>
          {#if i.type === 'bool'}
            <input id={'is-' + i.key} data-k={i.key} type="checkbox" bind:checked={draft.params[i.key]}>
          {:else if i.type === 'select' || i.type === 'source'}
            <select id={'is-' + i.key} data-k={i.key} bind:value={draft.params[i.key]}>{#each i.options || [] as o}<option value={o.value}>{o.label}</option>{/each}</select>
          {:else if i.type === 'time'}
            <input id={'is-' + i.key} data-k={i.key} type="datetime-local" value={isoLocal(draft.params[i.key])} onchange={(e) => (draft.params[i.key] = (e.currentTarget as HTMLInputElement).value ? (e.currentTarget as HTMLInputElement).value + 'Z' : '')}>
          {:else if i.type === 'symbol'}
            <input id={'is-' + i.key} data-k={i.key} list="is-symbols" bind:value={draft.params[i.key]} autocomplete="off">
            <datalist id="is-symbols">{#each api.symbols as s}<option value={s}></option>{/each}</datalist>
          {:else}
            <input id={'is-' + i.key} data-k={i.key} type="number" min={i.min} max={i.max} step={i.step ?? (i.type === 'int' ? 1 : 'any')} bind:value={draft.params[i.key]}>
          {/if}
        {/each}
      </div>
    {/if}

    {#if d && d.outputs.some((o) => o.kind !== 'value')}
      <h4>เส้นและสี</h4>
      <div class="is-out grid grid-cols-[1fr_44px_70px] items-center gap-x-2 gap-y-1.5 [&_input[type=color]]:h-6 [&_input[type=color]]:w-10 [&_input[type=color]]:p-0">
        {#each d.outputs.filter((o) => o.kind !== 'value') as o (o.key)}
          <label class="is-o flex items-center gap-1.5"><input type="checkbox" data-show={o.key} checked={shown(o.key)} onchange={(e) => (draft.off[o.key] = !(e.currentTarget as HTMLInputElement).checked)}> {o.label}</label>
          <input type="color" data-color={o.key} aria-label={'สี ' + o.label} value={color(o.key).slice(0, 7)} oninput={(e) => (draft.colors[o.key] = (e.currentTarget as HTMLInputElement).value)}>
          {#if o.kind === 'line' || o.kind === 'step' || o.kind === 'dots'}
            <select data-width={o.key} aria-label={'ความหนา ' + o.label} value={String(width(o.key))} onchange={(e) => (draft.widths[o.key] = +(e.currentTarget as HTMLSelectElement).value)}>{#each [1, 2, 3, 4] as w}<option value={String(w)}>{w}px</option>{/each}</select>
          {:else}<span></span>{/if}
        {/each}
      </div>
    {/if}

    {#if (d && d.placement === 'pane') || api.isCustom}
      <h4>เส้นระดับ</h4>
      <input class="is-levels w-full" data-levels bind:value={levels} placeholder="เช่น 70, 30 (เว้นว่าง = ไม่มี)" aria-label="เส้นระดับ">
    {/if}
    {#if api.paneChoices.length > 1}
      <h4>หน้าต่าง</h4>
      <select class="w-full" data-pane bind:value={draft.pane} aria-label="หน้าต่าง">{#each api.paneChoices as c}<option value={c.value}>{c.label}</option>{/each}</select>
    {/if}
    <label class="is-vis mt-3 flex items-center gap-1.5"><input type="checkbox" data-visible checked={!draft.hidden} onchange={(e) => (draft.hidden = !(e.currentTarget as HTMLInputElement).checked)}> แสดงบนกราฟ</label>

    <div class="row end is-btns flex-wrap">
      {#if d}<Button variant="outline" size="sm" data-act="reset" onclick={reset}><Icon name="rotate-ccw" size={13} /> ค่าเริ่มต้น</Button>
        <Button variant="outline" size="sm" data-act="type-default" onclick={asDefault} title="ตัวใหม่ของอินดิเคเตอร์นี้จะใช้ค่าและสีชุดนี้">{saved ? 'บันทึกแล้ว' : 'บันทึกเป็นค่าเริ่มต้นของตัวนี้'}</Button>{/if}
      <span class="sp flex-1"></span>
      <Button variant="outline" size="sm" data-act="cancel" onclick={api.cancel}>ยกเลิก</Button>
      <Button size="sm" data-act="ok" class="primary" onclick={ok}>ตกลง</Button>
    </div>
  </div>
</div>

