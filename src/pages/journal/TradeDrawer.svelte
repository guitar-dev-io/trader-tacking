<script lang="ts">
  // Trade detail drawer (journal v2): entry/exit screenshots, timeline of the deals, P/L and R multiple,
  // and my notes for this trade (setup, reason, emotions, followed the plan, mistakes, rating, lesson), plus my own
  // pictures: paste (Ctrl/⌘+V), drop or pick an image, or capture the chart now. Everything stays on this computer.
  import Icon from '../../ui/Icon.svelte';
  import { toast } from '../../ui/toast';
  import type { Trade } from '../../core/journal';
  import * as JI from '../../core/journal-insights';
  import type { Annotation } from '../../core/journal-insights';
  import { money, cls, dur, tz } from './model.svelte';
  import { nt, annotate, setTags, shot, noteOf, planOf, addShot, delShot, readImage, canCapture } from './notes.svelte';

  let { trade, deals, mobile, onclose, onchart, oncapture }: {
    trade: Trade; deals: { time: number; entry: string; price: number; vol: number; profit: number; commission: number; swap: number }[];
    mobile: boolean; onclose: () => void; onchart: (t: Trade) => void; oncapture?: (pos: number) => Promise<void>;
  } = $props();

  // ------------------------------------------------------------ my own pictures
  const extra = $derived((nt.v && nt.v.shots[String(trade.pos)]?.extra) || []);
  $effect(() => { for (const id of extra) if (!((trade.pos + ':' + id) in nt.img)) void shot(trade.pos, id); });
  let busy = $state(false), over = $state(false), fileEl: HTMLInputElement | undefined = $state();
  async function addImages(files: Blob[]) {
    const imgs = files.filter((x) => /^image\//.test(x.type));
    if (!imgs.length) { toast('รองรับเฉพาะไฟล์รูปภาพ', 'warn'); return; }
    busy = true;
    try { for (const x of imgs) await addShot(trade.pos, await readImage(x)); toast(imgs.length > 1 ? `เพิ่มรูปแล้ว ${imgs.length} รูป` : 'เพิ่มรูปแล้ว', 'ok', 2000); }
    catch (e) { toast('เพิ่มรูปไม่สำเร็จ: ' + (e as Error).message, 'warn'); }
    busy = false;
  }
  function paste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.items || [])].filter((i) => i.kind === 'file' && /^image\//.test(i.type)).map((i) => i.getAsFile()).filter((x): x is File => !!x);
    if (!files.length) return;          // text → let the textarea have it
    e.preventDefault(); void addImages(files);
  }
  function drop(e: DragEvent) { e.preventDefault(); over = false; const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) void addImages(fs); }
  function dragOver(e: DragEvent) { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); over = true; } }
  async function capture() {
    if (!oncapture) return;
    busy = true;
    try { await oncapture(trade.pos); toast('จับภาพกราฟแล้ว', 'ok', 2000); } catch (e) { toast('จับภาพไม่สำเร็จ: ' + (e as Error).message, 'warn'); }
    busy = false;
  }
  async function removeShot(id: string) { try { await delShot(trade.pos, id); } catch (e) { toast('ลบรูปไม่สำเร็จ: ' + (e as Error).message, 'warn'); } }

  const plan = $derived(planOf(trade.pos));
  const r = $derived(JI.rMultiple(trade, plan));
  // the form edits a copy; "บันทึก" sends it to the store
  let f: Annotation = $state(JI.emptyNote());
  let dirty = $state(false), saving = $state(false), newTag = $state('');
  let entryImg: string | null = $state(null), exitImg: string | null = $state(null), zoom: string | null = $state(null);
  $effect(() => {
    const pos = trade.pos;
    const n = noteOf(pos);
    f = { ...JI.emptyNote(), ...(n ? JSON.parse(JSON.stringify(n)) : {}) };
    dirty = false; entryImg = null; exitImg = null;
    void shot(pos, 'entry').then((u) => { if (trade.pos === pos) entryImg = u; });
    void shot(pos, 'exit').then((u) => { if (trade.pos === pos) exitImg = u; });
  });

  const when = (t: number | null) => (t == null ? '—' : new Date((t + tz()) * 1000).toISOString().slice(0, 16).replace('T', ' '));
  const px = (v: number | null | undefined) => (v == null || !v ? '—' : String(+v.toFixed(5)));
  const timeline = $derived.by(() => {
    const ds = deals.slice().sort((a, b) => a.time - b.time);
    const outs = ds.filter((d) => d.entry !== 'in');
    return ds.map((d) => ({ ...d, label: d.entry === 'in' ? 'เปิด' : outs[outs.length - 1] === d ? 'ปิด' : 'ปิดบางส่วน', net: d.profit + d.commission + d.swap }));
  });

  function toggle(list: 'setups' | 'mistakes', k: string) {
    const cur = f[list] || [];
    f[list] = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    dirty = true;
  }
  function set<K extends keyof Annotation>(k: K, v: Annotation[K]) { f[k] = v; dirty = true; }
  async function save() {
    saving = true;
    try { await annotate(trade.pos, $state.snapshot(f) as Annotation); dirty = false; toast('บันทึกไม้นี้แล้ว', 'ok', 2500); }
    catch (e) { toast('บันทึกไม่สำเร็จ: ' + (e as Error).message, 'warn'); }
    saving = false;
  }
  async function clearNote() { await annotate(trade.pos, null); f = JI.emptyNote(); dirty = false; }
  async function addTag() {
    const t = newTag.trim(); if (!t || !nt.v) return;
    if (!nt.v.tags.includes(t)) await setTags([...nt.v.tags, t]);
    if (!f.setups.includes(t)) toggle('setups', t);
    newTag = '';
  }
  function key(e: KeyboardEvent) { if (e.key === 'Escape') { if (zoom) zoom = null; else onclose(); } }
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  import { SEG, side } from './ui';
  const HINT = 'jr-dr-hint m-0 flex items-center gap-1.5 text-sm text-muted-foreground';
  const SHOTS = 'jr-dr-shots grid grid-cols-2 gap-2 [&_figure]:m-0 [&_figure]:flex [&_figure]:flex-col [&_figure]:gap-1 [&_figcaption]:text-center [&_figcaption]:text-xs [&_figcaption]:text-muted-foreground';
  const SHOT = 'jr-shot block aspect-[16/10] w-full cursor-zoom-in overflow-hidden rounded-lg border bg-surface p-0 [&_img]:block [&_img]:size-full [&_img]:object-cover';
  const SEC = 'jr-dr-sec mt-2 flex items-center gap-1.5 text-base font-semibold [&>svg]:text-primary';
  const CHIPS = 'jr-chips flex flex-wrap gap-1.5 [&>button]:cursor-pointer [&>button]:rounded-full [&>button]:border [&>button]:bg-surface [&>button]:px-2.5 [&>button]:py-1 [&>button]:text-sm [&>button]:text-foreground [&>button.on]:border-primary [&>button.on]:bg-primary/16 [&>button.on]:text-primary';
  const TEXT = 'w-full rounded-lg border bg-surface px-2 py-1.5 text-base text-foreground';
</script>

<svelte:window onkeydown={key} onpaste={paste} />
<div class="jr-dr-back fixed inset-0 z-60 bg-black/35" role="presentation" onclick={onclose}></div>
<aside class={cn('jr-drawer fixed inset-y-0 right-0 z-61 flex w-[min(460px,100vw)] animate-[jr-dr-in_.16s_ease-out] flex-col border-l bg-background text-foreground shadow-[-12px_0_30px_rgba(0,0,0,.25)]', mobile && 'm w-screen border-l-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]', over && 'over outline-2 -outline-offset-[6px] outline-dashed outline-primary')} id="jr-drawer" data-pos={trade.pos} aria-label="รายละเอียดเทรด" ondragover={dragOver} ondragleave={(e) => { if (e.currentTarget === e.target) over = false; }} ondrop={drop}>
  <div class="jr-dr-head flex items-center justify-between gap-2 border-b px-4 py-3">
    <div><b class="sym text-base">{trade.s}</b> <span class={side(trade.side)}>{trade.side === 'buy' ? 'Buy' : 'Sell'}</span> <small class="muted">{trade.vol.toFixed(2)} lot · #{trade.pos}</small></div>
    <Button variant="ghost" size="icon-sm" class="ib" data-a="close-drawer" aria-label="ปิด" onclick={onclose}><Icon name="x" size={18} /></Button>
  </div>
  <div class="jr-dr-body flex flex-1 flex-col gap-2 overflow-auto px-4 pt-3 pb-4">
    <div class="jr-dr-kpis grid grid-cols-2 gap-2 [&>div]:flex [&>div]:flex-col [&>div]:gap-0.5 [&>div]:rounded-[10px] [&>div]:border [&>div]:bg-surface [&>div]:px-2.5 [&>div]:py-2 [&_small]:text-xs [&_small]:text-muted-foreground [&_b]:text-[15px] [&_b]:tabular-nums [&_b.px]:text-base">
      <div><small>สุทธิ</small><b class={cls(trade.net)}>{money(trade.net)}</b></div>
      <div><small>R multiple</small><b class={r == null ? '' : cls(r)} data-r>{r == null ? '—' : (r > 0 ? '+' : '') + r.toFixed(2) + 'R'}</b></div>
      <div><small>ถือ</small><b>{dur(trade.duration)}</b></div>
      <div><small>SL / TP ตอนเปิด</small><b class="px">{plan ? `${px(plan.sl)} / ${px(plan.tp)}` : '—'}</b></div>
    </div>
    {#if !plan}<p class={HINT}><Icon name="info" size={13} />R คำนวณจาก SL ที่แอปเห็นตอนไม้เปิดอยู่ — ไม้นี้ไม่มีข้อมูล SL</p>{:else if !(plan.sl > 0)}<p class={cn(HINT, 'warn text-warn')}><Icon name="triangle-alert" size={13} />ไม้นี้เปิดโดยไม่มี SL</p>{:else if plan.slMoved}<p class={cn(HINT, 'warn text-warn')}><Icon name="triangle-alert" size={13} />มีการขยับ SL หนีราคา</p>{/if}

    <div class={SHOTS}>
      {#each [['entry', 'ตอนเข้า', entryImg], ['exit', 'ตอนออก', exitImg]] as [k, l, u]}
        <figure data-shot={k}>{#if u}<button data-slot="button" class={SHOT} onclick={() => { zoom = u as string; }}><img src={u as string} alt={'กราฟ' + l} /></button>{:else}<div class={cn(SHOT, 'none flex cursor-default flex-col items-center justify-center gap-1 text-muted-foreground')}><Icon name="camera" size={20} /><small>{nt.v && !nt.v.shotsOn ? 'ปิดการจับภาพอยู่' : 'ไม่มีภาพ'}</small></div>{/if}<figcaption>{l}</figcaption></figure>
      {/each}
    </div>

    <div class={SEC}><Icon name="camera" size={14} />รูปของฉัน{#if extra.length}<small class="muted">{extra.length}</small>{/if}</div>
    {#if extra.length}<div class={cn(SHOTS, 'jr-mine [&_figure]:relative')}>{#each extra as id (id)}{@const u = nt.img[trade.pos + ':' + id]}<figure data-mine={id}>{#if u}<button data-slot="button" class={SHOT} onclick={() => { zoom = u; }}><img src={u} alt="รูปของฉัน" /></button>{:else}<div class={cn(SHOT, 'none flex cursor-default flex-col items-center justify-center gap-1 text-muted-foreground')}><Icon name="loader-circle" size={18} cls="spin" /></div>{/if}<button data-slot="button" class="jr-shot-del absolute top-1 right-1 inline-flex cursor-pointer rounded-md bg-black/55 p-1 text-white" data-a="del-shot" aria-label="ลบรูปนี้" title="ลบรูปนี้" onclick={() => void removeShot(id)}><Icon name="trash-2" size={13} /></button></figure>{/each}</div>{/if}
    <div class="jr-drop flex flex-wrap items-center gap-2 rounded-[10px] border border-dashed px-3 py-2.5 text-sm text-muted-foreground" data-a="drop">
      <span class="inline-flex items-center gap-1.5"><Icon name="clipboard-copy" size={14} />วางรูป (Ctrl/⌘+V) หรือลากรูปมาวางที่นี่</span>
      <div class="jr-drop-b ml-auto flex flex-wrap gap-1.5">
        <Button variant="outline" size="xs" data-a="pick-shot" disabled={busy} onclick={() => fileEl?.click()}><Icon name="folder-open" size={14} />เลือกรูป</Button>
        {#if oncapture && canCapture()}<Button variant="outline" size="xs" data-a="capture" disabled={busy} title="สลับไปที่กราฟ จับภาพ แล้วกลับมาที่นี่" onclick={() => void capture()}><Icon name="camera" size={14} />จับภาพกราฟตอนนี้</Button>{/if}
      </div>
      <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden bind:this={fileEl} onchange={(e) => { const fs = [...(e.currentTarget.files || [])]; e.currentTarget.value = ''; if (fs.length) void addImages(fs); }} />
    </div>
    <p class={HINT}><Icon name="shield-check" size={13} />บันทึกและรูปเก็บไว้ในเครื่องนี้เท่านั้น ไม่ได้ส่งขึ้นเซิร์ฟเวอร์</p>

    <div class={SEC}><Icon name="clock" size={14} />ไทม์ไลน์</div>
    <ol class="jr-tl m-0 flex list-none flex-col gap-1.5 border-l-2 py-0 pr-0 pl-3 text-sm [&_.t]:text-muted-foreground [&_.t]:tabular-nums [&_.px]:tabular-nums [&>li]:relative [&>li]:flex [&>li]:flex-wrap [&>li]:items-baseline [&>li]:gap-x-2.5 [&>li]:gap-y-1 [&>li]:before:absolute [&>li]:before:top-1 [&>li]:before:-left-[17px] [&>li]:before:size-2 [&>li]:before:rounded-full [&>li]:before:bg-muted-foreground [&>li]:before:content-[''] [&>li.in]:before:bg-primary">{#each timeline as d}<li class={d.entry === 'in' ? 'in' : 'out'}><span class="t">{when(d.time)}</span><b>{d.label}</b><span class="px">{px(d.price)} · {d.vol.toFixed(2)}</span>{#if d.entry !== 'in'}<span class={cls(d.net)}>{money(d.net)}</span>{/if}</li>{:else}<li class="muted">—</li>{/each}</ol>

    <div class={SEC}><Icon name="pencil" size={14} />บันทึกไม้นี้</div>
    <div class="jr-fl mt-1 text-sm text-muted-foreground">Setup</div>
    <div class={CHIPS} data-f="setups">{#each (nt.v ? nt.v.tags : JI.SETUPS) as t}<button class={f.setups.includes(t) ? 'on' : ''} data-tag={t} onclick={() => toggle('setups', t)}>{t}</button>{/each}
      {#each f.setups.filter((t) => !(nt.v ? nt.v.tags : JI.SETUPS).includes(t)) as t}<button class="on" data-tag={t} onclick={() => toggle('setups', t)}>{t}</button>{/each}</div>
    <div class="jr-addtag flex gap-1.5"><input class={cn(TEXT, 'min-w-0 flex-1')} placeholder="เพิ่มแท็กของฉัน" bind:value={newTag} onkeydown={(e) => { if (e.key === 'Enter') void addTag(); }} /><Button variant="outline" size="icon-sm" onclick={() => void addTag()} aria-label="เพิ่มแท็ก"><Icon name="plus" size={14} /></Button></div>
    <div class="jr-fl mt-1 text-sm text-muted-foreground">เหตุผลที่เข้า</div>
    <textarea class={TEXT} data-f="reason" rows="2" value={f.reason || ''} oninput={(e) => set('reason', e.currentTarget.value)} placeholder="เช่น ราคาแตะ demand H1 + มี CHoCH ใน M5"></textarea>
    <div class="jr-fl2 grid grid-cols-2 gap-2 max-[720px]:grid-cols-1">
      <div><div class="jr-fl mt-1 text-sm text-muted-foreground">อารมณ์ก่อนเข้า</div><div class={CHIPS} data-f="emoBefore">{#each JI.EMOTIONS as e}<button class={f.emoBefore === e.k ? 'on' : ''} data-emo={e.k} onclick={() => set('emoBefore', f.emoBefore === e.k ? '' : e.k)}>{e.l}</button>{/each}</div></div>
      <div><div class="jr-fl mt-1 text-sm text-muted-foreground">อารมณ์หลังปิด</div><div class={CHIPS} data-f="emoAfter">{#each JI.EMOTIONS as e}<button class={f.emoAfter === e.k ? 'on' : ''} data-emo={e.k} onclick={() => set('emoAfter', f.emoAfter === e.k ? '' : e.k)}>{e.l}</button>{/each}</div></div>
    </div>
    <div class="jr-fl mt-1 text-sm text-muted-foreground">ทำตามแผนไหม</div>
    <div class={cn(SEG, 'jr-yn [&>button]:inline-flex [&>button]:items-center [&>button]:gap-1')} data-f="followed"><button data-v="yes" class={f.followed === true ? 'on' : ''} onclick={() => set('followed', f.followed === true ? null : true)}><Icon name="check" size={14} />ทำตามแผน</button><button data-v="no" class={f.followed === false ? 'on' : ''} onclick={() => set('followed', f.followed === false ? null : false)}><Icon name="x" size={14} />ไม่ได้ทำตาม</button></div>
    <div class="jr-fl mt-1 text-sm text-muted-foreground">ข้อผิดพลาด</div>
    <div class={cn(CHIPS, 'bad [&>button.on]:border-down [&>button.on]:bg-down/14 [&>button.on]:text-down')} data-f="mistakes">{#each JI.MISTAKES as m}<button class={f.mistakes.includes(m.k) ? 'on' : ''} data-mk={m.k} onclick={() => toggle('mistakes', m.k)}>{m.l}</button>{/each}</div>
    <div class="jr-fl mt-1 text-sm text-muted-foreground">ให้คะแนนไม้นี้</div>
    <div class="jr-stars flex gap-0.5 [&>button]:cursor-pointer [&>button]:p-0.5 [&>button]:text-muted-foreground [&>button.on]:text-[#f5b301] [&>button.on_svg]:fill-current" data-f="rating">{#each [1, 2, 3, 4, 5] as n}<button data-slot="button" class={(f.rating || 0) >= n ? 'on' : ''} data-star={n} aria-label={n + ' ดาว'} onclick={() => set('rating', f.rating === n ? 0 : n)}><Icon name="star" size={18} /></button>{/each}</div>
    <div class="jr-fl mt-1 text-sm text-muted-foreground">บทเรียน</div>
    <textarea class={TEXT} data-f="lesson" rows="2" value={f.lesson || ''} oninput={(e) => set('lesson', e.currentTarget.value)} placeholder="ครั้งหน้าจะทำอะไรต่างไป"></textarea>
  </div>
  <div class="jr-dr-foot flex gap-2 border-t px-4 py-2.5">
    <Button variant="outline" data-a="chart" onclick={() => onchart(trade)}><Icon name="chart-candlestick" size={15} />ดูบนกราฟ</Button>
    {#if noteOf(trade.pos)}<Button variant="ghost" size="icon" data-a="clear-note" class="ghost" onclick={() => void clearNote()} aria-label="ลบบันทึก"><Icon name="trash-2" size={15} /></Button>{/if}
    <Button data-a="save-note" class="primary ml-auto" disabled={saving} onclick={() => void save()}><Icon name="save" size={15} />{!dirty && noteOf(trade.pos) ? 'บันทึกแล้ว' : 'บันทึก'}</Button>
  </div>
</aside>
{#if zoom}<div class="jr-zoom fixed inset-0 z-62 flex cursor-zoom-out items-center justify-center bg-black/80 p-5 [&_img]:max-h-full [&_img]:max-w-full [&_img]:rounded-lg" role="presentation" onclick={() => { zoom = null; }}><img src={zoom} alt="กราฟ" /></div>{/if}
