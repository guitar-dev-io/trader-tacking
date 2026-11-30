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
</script>

<svelte:window onkeydown={key} onpaste={paste} />
<div class="jr-dr-back" role="presentation" onclick={onclose}></div>
<aside class="jr-drawer {mobile ? 'm' : ''} {over ? 'over' : ''}" id="jr-drawer" data-pos={trade.pos} aria-label="รายละเอียดเทรด" ondragover={dragOver} ondragleave={(e) => { if (e.currentTarget === e.target) over = false; }} ondrop={drop}>
  <div class="jr-dr-head">
    <div><b class="sym">{trade.s}</b> <span class="jr-side {trade.side}">{trade.side === 'buy' ? 'Buy' : 'Sell'}</span> <small class="muted">{trade.vol.toFixed(2)} lot · #{trade.pos}</small></div>
    <button class="ib" data-a="close-drawer" aria-label="ปิด" onclick={onclose}><Icon name="x" size={18} /></button>
  </div>
  <div class="jr-dr-body">
    <div class="jr-dr-kpis">
      <div><small>สุทธิ</small><b class={cls(trade.net)}>{money(trade.net)}</b></div>
      <div><small>R multiple</small><b class={r == null ? '' : cls(r)} data-r>{r == null ? '—' : (r > 0 ? '+' : '') + r.toFixed(2) + 'R'}</b></div>
      <div><small>ถือ</small><b>{dur(trade.duration)}</b></div>
      <div><small>SL / TP ตอนเปิด</small><b class="px">{plan ? `${px(plan.sl)} / ${px(plan.tp)}` : '—'}</b></div>
    </div>
    {#if !plan}<p class="jr-dr-hint"><Icon name="info" size={13} />R คำนวณจาก SL ที่แอปเห็นตอนไม้เปิดอยู่ — ไม้นี้ไม่มีข้อมูล SL</p>{:else if !(plan.sl > 0)}<p class="jr-dr-hint warn"><Icon name="triangle-alert" size={13} />ไม้นี้เปิดโดยไม่มี SL</p>{:else if plan.slMoved}<p class="jr-dr-hint warn"><Icon name="triangle-alert" size={13} />มีการขยับ SL หนีราคา</p>{/if}

    <div class="jr-dr-shots">
      {#each [['entry', 'ตอนเข้า', entryImg], ['exit', 'ตอนออก', exitImg]] as [k, l, u]}
        <figure data-shot={k}>{#if u}<button class="jr-shot" onclick={() => { zoom = u as string; }}><img src={u as string} alt={'กราฟ' + l} /></button>{:else}<div class="jr-shot none"><Icon name="camera" size={20} /><small>{nt.v && !nt.v.shotsOn ? 'ปิดการจับภาพอยู่' : 'ไม่มีภาพ'}</small></div>{/if}<figcaption>{l}</figcaption></figure>
      {/each}
    </div>

    <div class="jr-dr-sec"><Icon name="camera" size={14} />รูปของฉัน{#if extra.length}<small class="muted">{extra.length}</small>{/if}</div>
    {#if extra.length}<div class="jr-dr-shots jr-mine">{#each extra as id (id)}{@const u = nt.img[trade.pos + ':' + id]}<figure data-mine={id}>{#if u}<button class="jr-shot" onclick={() => { zoom = u; }}><img src={u} alt="รูปของฉัน" /></button>{:else}<div class="jr-shot none"><Icon name="loader-circle" size={18} cls="spin" /></div>{/if}<button class="jr-shot-del" data-a="del-shot" aria-label="ลบรูปนี้" title="ลบรูปนี้" onclick={() => void removeShot(id)}><Icon name="trash-2" size={13} /></button></figure>{/each}</div>{/if}
    <div class="jr-drop" data-a="drop">
      <span><Icon name="clipboard-copy" size={14} />วางรูป (Ctrl/⌘+V) หรือลากรูปมาวางที่นี่</span>
      <div class="jr-drop-b">
        <button data-a="pick-shot" disabled={busy} onclick={() => fileEl?.click()}><Icon name="folder-open" size={14} />เลือกรูป</button>
        {#if oncapture && canCapture()}<button data-a="capture" disabled={busy} title="สลับไปที่กราฟ จับภาพ แล้วกลับมาที่นี่" onclick={() => void capture()}><Icon name="camera" size={14} />จับภาพกราฟตอนนี้</button>{/if}
      </div>
      <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden bind:this={fileEl} onchange={(e) => { const fs = [...(e.currentTarget.files || [])]; e.currentTarget.value = ''; if (fs.length) void addImages(fs); }} />
    </div>
    <p class="jr-dr-hint"><Icon name="shield-check" size={13} />บันทึกและรูปเก็บไว้ในเครื่องนี้เท่านั้น ไม่ได้ส่งขึ้นเซิร์ฟเวอร์</p>

    <div class="jr-dr-sec"><Icon name="clock" size={14} />ไทม์ไลน์</div>
    <ol class="jr-tl">{#each timeline as d}<li class={d.entry === 'in' ? 'in' : 'out'}><span class="t">{when(d.time)}</span><b>{d.label}</b><span class="px">{px(d.price)} · {d.vol.toFixed(2)}</span>{#if d.entry !== 'in'}<span class={cls(d.net)}>{money(d.net)}</span>{/if}</li>{:else}<li class="muted">—</li>{/each}</ol>

    <div class="jr-dr-sec"><Icon name="pencil" size={14} />บันทึกไม้นี้</div>
    <div class="jr-fl">Setup</div>
    <div class="jr-chips" data-f="setups">{#each (nt.v ? nt.v.tags : JI.SETUPS) as t}<button class={f.setups.includes(t) ? 'on' : ''} data-tag={t} onclick={() => toggle('setups', t)}>{t}</button>{/each}
      {#each f.setups.filter((t) => !(nt.v ? nt.v.tags : JI.SETUPS).includes(t)) as t}<button class="on" data-tag={t} onclick={() => toggle('setups', t)}>{t}</button>{/each}</div>
    <div class="jr-addtag"><input placeholder="เพิ่มแท็กของฉัน" bind:value={newTag} onkeydown={(e) => { if (e.key === 'Enter') void addTag(); }} /><button onclick={() => void addTag()} aria-label="เพิ่มแท็ก"><Icon name="plus" size={14} /></button></div>
    <div class="jr-fl">เหตุผลที่เข้า</div>
    <textarea data-f="reason" rows="2" value={f.reason || ''} oninput={(e) => set('reason', e.currentTarget.value)} placeholder="เช่น ราคาแตะ demand H1 + มี CHoCH ใน M5"></textarea>
    <div class="jr-fl2">
      <div><div class="jr-fl">อารมณ์ก่อนเข้า</div><div class="jr-chips" data-f="emoBefore">{#each JI.EMOTIONS as e}<button class={f.emoBefore === e.k ? 'on' : ''} data-emo={e.k} onclick={() => set('emoBefore', f.emoBefore === e.k ? '' : e.k)}>{e.l}</button>{/each}</div></div>
      <div><div class="jr-fl">อารมณ์หลังปิด</div><div class="jr-chips" data-f="emoAfter">{#each JI.EMOTIONS as e}<button class={f.emoAfter === e.k ? 'on' : ''} data-emo={e.k} onclick={() => set('emoAfter', f.emoAfter === e.k ? '' : e.k)}>{e.l}</button>{/each}</div></div>
    </div>
    <div class="jr-fl">ทำตามแผนไหม</div>
    <div class="jr-seg jr-yn" data-f="followed"><button data-v="yes" class={f.followed === true ? 'on' : ''} onclick={() => set('followed', f.followed === true ? null : true)}><Icon name="check" size={14} />ทำตามแผน</button><button data-v="no" class={f.followed === false ? 'on' : ''} onclick={() => set('followed', f.followed === false ? null : false)}><Icon name="x" size={14} />ไม่ได้ทำตาม</button></div>
    <div class="jr-fl">ข้อผิดพลาด</div>
    <div class="jr-chips bad" data-f="mistakes">{#each JI.MISTAKES as m}<button class={f.mistakes.includes(m.k) ? 'on' : ''} data-mk={m.k} onclick={() => toggle('mistakes', m.k)}>{m.l}</button>{/each}</div>
    <div class="jr-fl">ให้คะแนนไม้นี้</div>
    <div class="jr-stars" data-f="rating">{#each [1, 2, 3, 4, 5] as n}<button class={(f.rating || 0) >= n ? 'on' : ''} data-star={n} aria-label={n + ' ดาว'} onclick={() => set('rating', f.rating === n ? 0 : n)}><Icon name="star" size={18} /></button>{/each}</div>
    <div class="jr-fl">บทเรียน</div>
    <textarea data-f="lesson" rows="2" value={f.lesson || ''} oninput={(e) => set('lesson', e.currentTarget.value)} placeholder="ครั้งหน้าจะทำอะไรต่างไป"></textarea>
  </div>
  <div class="jr-dr-foot">
    <button data-a="chart" onclick={() => onchart(trade)}><Icon name="chart-candlestick" size={15} />ดูบนกราฟ</button>
    {#if noteOf(trade.pos)}<button data-a="clear-note" class="ghost" onclick={() => void clearNote()} aria-label="ลบบันทึก"><Icon name="trash-2" size={15} /></button>{/if}
    <button data-a="save-note" class="primary" disabled={saving} onclick={() => void save()}><Icon name="save" size={15} />{!dirty && noteOf(trade.pos) ? 'บันทึกแล้ว' : 'บันทึก'}</button>
  </div>
</aside>
{#if zoom}<div class="jr-zoom" role="presentation" onclick={() => { zoom = null; }}><img src={zoom} alt="กราฟ" /></div>{/if}
