<script lang="ts">
  // Widget settings popover: symbol, timeframe, symbol list, news filter, size, height, duplicate, remove.
  import { onMount } from 'svelte';
  import { S, connStatus } from '../../state';
  import { TFS } from '../../app/app-core';
  import { IC, svg } from './icons';
  import { mobile, TYPES, layout, save } from './model.svelte';
  import { hub } from '../../chart/link';
  import { normGroup } from '../../core/mtf-link';
  import { accountsNow, accLabel } from '../../app/accounts';

  // changing symbol / timeframe rebuilds the widget body by itself (Widget.svelte keys it on those options)
  let { id, anchor, rootEl, onclose, ondup, onrm }: {
    id: string; anchor: DOMRect; rootEl: HTMLElement; onclose: () => void; ondup: (id: string) => void; onrm: (id: string) => void;
  } = $props();

  const w = $derived(layout().find((x) => x.id === id));
  let el: HTMLElement | undefined = $state();
  let symIn: HTMLInputElement | undefined = $state(), symsIn: HTMLInputElement | undefined = $state(), relIn: HTMLInputElement | undefined = $state();
  let symList = $state([...new Set([...(S.symbols || []), ...(((connStatus || {}).mt5 || {}).symbols || []), 'XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'BTCUSD', 'ETHUSD'])]);
  // MT5: every symbol the broker offers (EA ≥ 1.09), with its description as the option label
  let desc: Record<string, string> = $state({});
  onMount(() => {
    if (S.source !== 'mt5' || typeof vcg.mt5Symbols !== 'function') return;
    vcg.mt5Symbols((w && w.opts.acc) || undefined).then((c) => {   // the account that feeds this widget
      if (!c || !Array.isArray(c.list)) return;
      const d: Record<string, string> = {}; for (const e of c.list) if (e.d) d[e.s] = e.d;
      desc = d; symList = [...new Set([...symList, ...c.list.map((e) => e.s)])];
    }, () => { /* keep the built-in list */ });
  });
  let top = $state(0), left = $state(0);
  // multi-account: which MT5 account feeds this widget ('' = the first connected account)
  const accList = accountsNow().list.filter((a) => a.enabled);
  $effect(() => {
    void id;
    if (!el) return;
    const rr = rootEl.getBoundingClientRect();
    top = Math.min(anchor.bottom - rr.top + 4, rr.height - el.offsetHeight - 8);
    left = Math.max(8, Math.min(anchor.right - rr.left - el.offsetWidth, rr.width - el.offsetWidth - 8));
  });
  function apply() {
    if (!w) return;
    const o = w.opts, before = JSON.stringify(w);
    if (symIn && symIn.value.trim()) o.symbol = symIn.value.trim().toUpperCase().replace(/\s+/g, '');
    if (symsIn) o.symbols = symsIn.value.trim().toUpperCase();
    if (relIn) o.relevant = relIn.checked;
    const sym0 = JSON.parse(before).opts.symbol;
    if (JSON.stringify(w) !== before) save();
    if (o.symbol && o.symbol !== sym0 && normGroup(o.link)) hub.send(normGroup(o.link), { kind: 'symbol', symbol: o.symbol }, w.id);   // linked: the group follows
  }
  const ok = () => { apply(); onclose(); };
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter') ok(); };
  // widths: S M L XL full (12-column grid); heights: 1–3 rows
  const SIZES: [string, number][] = [['S', 3], ['M', 4], ['L', 6], ['XL', 8], ['เต็ม', 12]];
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  import { IB } from './ui';
  const SEG = 'seg flex flex-wrap gap-1';
  const SEGB = 'cursor-pointer rounded-md border bg-background px-[9px] py-1 text-sm text-foreground';
  const SEGON = 'on border-primary bg-primary text-primary-foreground';
</script>

{#if w}{@const T = TYPES[w.type]}{@const o = w.opts}<div class="wd-pop absolute z-60 flex w-[300px] flex-col gap-2.5 rounded-[10px] border bg-panel p-3 text-[12.5px] shadow-[0_12px_36px_rgba(0,0,0,.35)] mobile:left-2.5! mobile:right-2.5 mobile:w-auto [&_label]:flex [&_label]:flex-col [&_label]:gap-[5px] [&_label]:text-muted-foreground [&_label.chk]:flex-row [&_label.chk]:items-center [&_label.chk]:text-foreground [&_input:not([type])]:rounded-md [&_input:not([type])]:px-2 [&_input:not([type])]:py-1.5 [&_input:not([type])]:text-foreground" data-id={id} bind:this={el} style:top="{top}px" style:left="{left}px"><div class="pop-h flex items-center gap-2 [&>b]:flex-1">{@html svg(T.icon, 15)}<b>{T.name}</b><button data-slot="button" class={cn(IB, 'pop-close')} onclick={ok}>{@html svg(IC.x, 14)}</button></div>
      {#if 'symbol' in o}<label>Symbol<input class="p-sym" list="dash-syms" value={o.symbol} bind:this={symIn} onkeydown={enter}></label><datalist id="dash-syms">{#each symList as s}<option value={s} label={desc[s] || undefined}></option>{/each}</datalist>{/if}
      {#if 'tf' in o}<label>Timeframe<span class={SEG}>{#each TFS as t}<button data-slot="button" data-tf={t.type} class={cn(SEGB, +o.tf === t.type && SEGON)} onclick={() => { o.tf = t.type; save(); }}>{t.label}</button>{/each}</span></label>{/if}
      {#if accList.length > 1 && (w.type === 'chart' || w.type === 'bounce' || w.type === 'positions')}<label>บัญชี MT5<select class="p-acc" value={o.acc || ''} onchange={(e) => { o.acc = (e.currentTarget as HTMLSelectElement).value; save(); }}><option value="">อัตโนมัติ (บัญชีแรกที่เชื่อมต่อ)</option>{#each accList as a (a.id)}<option value={a.id}>{accLabel(a)}</option>{/each}</select></label>{/if}
      {#if w.type === 'chart' || w.type === 'bounce'}<label title="กราฟในกลุ่มเดียวกันซิงก์ symbol, การเลื่อน/ซูมเวลา และ crosshair (TF ต่างกันได้) — รวมกราฟหลัก">ลิงก์กลุ่ม<span class={cn(SEG, 'p-link')}>{#each ['', 'A', 'B', 'C'] as g}<button data-slot="button" data-link={g} class={cn(SEGB, (o.link || '') === g && SEGON)} onclick={() => { o.link = g; save(); if (g && o.symbol) hub.send(normGroup(g), { kind: 'symbol', symbol: o.symbol }, id); }}>{g || 'ไม่ลิงก์'}</button>{/each}</span></label>{/if}
      {#if w.type === 'chart'}<label class="chk" title="โซนแนวรับ/ต้าน + Swing/BOS ล่าสุดของ TF ใหญ่ถัดไป (เช่น 4H บนกราฟ 15m) เป็นเส้นจาง ๆ พร้อมป้าย"><input type="checkbox" class="p-htf" checked={!!o.htf} onchange={(e) => { o.htf = (e.currentTarget as HTMLInputElement).checked; save(); }}> แสดงโซน TF ใหญ่ (HTF)</label>{/if}
      {#if 'symbols' in o}<label>Symbols (คั่นด้วย ,)<input class="p-syms" value={o.symbols} placeholder="ว่าง = ใช้ watchlist" bind:this={symsIn} onkeydown={enter}></label>{/if}
      {#if 'relevant' in o}<label class="chk"><input type="checkbox" class="p-rel" checked={o.relevant} bind:this={relIn} onkeydown={enter}> เฉพาะข่าวที่เกี่ยวกับ symbol ปัจจุบัน</label>{/if}
      {#if !mobile}<label>ขนาด<span class={SEG}>{#each SIZES as [n, v]}<button data-slot="button" data-w={v} class={cn(SEGB, w.w === v && SEGON)} onclick={() => { w.w = v; save(); }}>{n}</button>{/each}</span></label>{/if}
      <label>ความสูง<span class={SEG}>{#each [1, 2, 3] as v}<button data-slot="button" data-h={v} class={cn(SEGB, w.h === v && SEGON)} onclick={() => { w.h = v; save(); }}>{v === 1 ? 'เตี้ย' : v === 2 ? 'กลาง' : 'สูง'}</button>{/each}</span></label>
      <div class="pop-act flex items-center gap-1.5 border-t pt-2.5"><Button variant="outline" size="xs" class="p-dup gap-[5px]" onclick={() => { const wid = id; onclose(); ondup(wid); }}>{@html svg(IC.copy, 14)}ทำซ้ำ</Button><Button variant="outline" size="xs" class="p-rm danger gap-[5px] hover:border-down hover:text-down" onclick={() => { const wid = id; onclose(); onrm(wid); }}>{@html svg(IC.trash, 14)}ลบ</Button><span class="grow flex-1"></span><Button size="xs" class="p-ok primary gap-[5px]" onclick={ok}>{@html svg(IC.check, 14)}ตกลง</Button></div></div>{/if}
