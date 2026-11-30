<script lang="ts">
  // Journal v2 insights: results by my setup tags, emotion before entry, mistakes and whether I followed the plan
  // (trades in the selected range). Small samples (< 10 trades) are flagged.
  import Icon from '../../ui/Icon.svelte';
  import type { Trade } from '../../core/journal';
  import * as JI from '../../core/journal-insights';
  import type { IGroup } from '../../core/journal-insights';
  import { money, pct, cls } from './model.svelte';
  import { nt, setTags, setShotsOn } from './notes.svelte';

  let { trades, desktop, onpick }: { trades: Trade[]; desktop: boolean; onpick: (pos: number) => void } = $props();

  const ins = $derived(nt.v ? JI.insights(trades, nt.v.notes, nt.v.plans) : null);
  let tab = $state<'setup' | 'emotion' | 'mistake' | 'plan'>('setup');
  let editTags = $state(false), tagText = $state('');
  const rows = $derived(!ins ? [] : tab === 'setup' ? ins.bySetup : tab === 'emotion' ? ins.byEmotion : tab === 'mistake' ? ins.byMistake : ins.byPlan);
  const pf = (g: IGroup) => (g.pf === Infinity ? '∞' : g.pf ? g.pf.toFixed(2) : '—');
  const rr = (v: number | null) => (v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + 'R');
  // the latest closed trade without a note: quick way into the drawer
  const untagged = $derived(nt.v ? trades.filter((t) => t.closed && !JI.hasContent(nt.v!.notes[String(t.pos)])).sort((a, b) => (b.close || 0) - (a.close || 0)) : []);
  function openTags() { tagText = (nt.v ? nt.v.tags : JI.SETUPS).join('\n'); editTags = true; }
  async function saveTags() { await setTags(tagText.split('\n').map((x) => x.trim()).filter(Boolean)); editTags = false; }
</script>

{#if ins}
<div class="jr-card jr-ins" id="jr-insights">
  <div class="jr-ch"><b><Icon name="brain" size={15} />Insights จากบันทึกของฉัน</b>
    <span class="muted jr-ins-cov">บันทึกแล้ว {ins.annotated} / {ins.total} ไม้{ins.avgR != null ? ` · R เฉลี่ย ${rr(ins.avgR)}` : ''}</span>
    <div class="jr-ins-tools">
      {#if untagged.length}<button data-a="tag-next" onclick={() => onpick(untagged[0]!.pos)} title="เปิดไม้ล่าสุดที่ยังไม่ได้บันทึก"><Icon name="pencil" size={14} /><span class="lbl">บันทึกไม้ล่าสุด ({untagged.length})</span></button>{/if}
      <button data-a="edit-tags" onclick={openTags} title="แก้ไขรายการ setup"><Icon name="list-checks" size={14} /><span class="lbl">แท็ก setup</span></button>
      {#if desktop && nt.v}<label class="jr-switch" title="จับภาพกราฟอัตโนมัติตอนเปิดและปิดไม้ (เมื่อหน้าต่างเปิดอยู่และแสดง symbol นั้น)"><input type="checkbox" data-a="shots-on" checked={nt.v.shotsOn} onchange={(e) => void setShotsOn(e.currentTarget.checked)} /><Icon name="camera" size={14} />จับภาพอัตโนมัติ</label>{/if}
    </div>
  </div>
  {#if editTags}
    <div class="jr-tags-edit"><textarea rows="6" bind:value={tagText} data-f="tags"></textarea><small class="muted">หนึ่งแท็กต่อบรรทัด — ปล่อยว่างเพื่อใช้ค่าเริ่มต้น</small>
      <div><button onclick={() => { editTags = false; }}>ยกเลิก</button> <button class="primary" data-a="save-tags" onclick={() => void saveTags()}><Icon name="save" size={14} />บันทึกแท็ก</button></div></div>
  {/if}
  {#if !ins.annotated}
    <div class="jr-ins-empty"><Icon name="pencil" size={22} /><div><b>ยังไม่มีบันทึกในช่วงนี้</b><p>กดที่รายการเทรดด้านล่างเพื่อใส่ setup, อารมณ์ และข้อผิดพลาด — แล้วแอปจะสรุปว่า setup ไหนทำเงิน อันไหนควรเลิก</p></div></div>
  {:else}
    <div class="jr-callouts">
      <div class="jr-co good" data-co="best"><Icon name="trophy" size={18} /><div><small>Setup ที่ทำเงินที่สุด</small>{#if ins.best}<b>{ins.best.label}</b><span class="pos">{money(ins.best.net)}</span><span>{ins.best.n} ไม้ · win {pct(ins.best.winRate, 0)} · PF {pf(ins.best)}</span>{#if ins.best.small}<em><Icon name="triangle-alert" size={12} />ตัวอย่างน้อย ({ins.best.n} ไม้) ยังสรุปไม่ได้</em>{/if}{:else}<b>—</b><span>ยังไม่มี setup ที่กำไร</span>{/if}</div></div>
      <div class="jr-co bad" data-co="worst"><Icon name="octagon-x" size={18} /><div><small>ควรเลิก / ทบทวน</small>{#if ins.worst}<b>{ins.worst.label}</b><span class="neg">{money(ins.worst.net)}</span><span>{ins.worst.n} ไม้ · win {pct(ins.worst.winRate, 0)} · PF {pf(ins.worst)}</span>{#if ins.worst.small}<em><Icon name="triangle-alert" size={12} />ตัวอย่างน้อย ({ins.worst.n} ไม้) ยังสรุปไม่ได้</em>{/if}{:else}<b>—</b><span>ยังไม่มี setup ที่ขาดทุน</span>{/if}</div></div>
      {#if ins.byMistake.length}{@const m = ins.byMistake.slice().sort((a, b) => a.net - b.net)[0]!}<div class="jr-co warn" data-co="mistake"><Icon name="triangle-alert" size={18} /><div><small>ข้อผิดพลาดที่แพงที่สุด</small><b>{m.label}</b><span class={cls(m.net)}>{money(m.net)}</span><span>{m.n} ไม้</span></div></div>{/if}
      {#if ins.noSl}<div class="jr-co warn" data-co="nosl"><Icon name="shield" size={18} /><div><small>เปิดไม้โดยไม่มี SL</small><b>{ins.noSl.n} ไม้</b><span class={cls(ins.noSl.net)}>{money(ins.noSl.net)}</span><span>win {pct(ins.noSl.winRate, 0)}</span></div></div>{/if}
    </div>
    <div class="jr-seg jr-ins-tabs">{#each [['setup', 'Setup'], ['emotion', 'อารมณ์ก่อนเข้า'], ['mistake', 'ข้อผิดพลาด'], ['plan', 'ทำตามแผน']] as [k, l]}<button data-it={k} class={tab === k ? 'on' : ''} onclick={() => { tab = k as typeof tab; }}>{l}</button>{/each}</div>
    <div class="jr-tw"><table class="jr-tbl sm jr-ins-tbl"><thead><tr><th></th><th>ไม้</th><th>Win rate</th><th title="กำไร/ขาดทุนเฉลี่ยต่อไม้">Expectancy</th><th title="R multiple เฉลี่ย (จาก SL ตอนเปิดไม้)">R เฉลี่ย</th><th>PF</th><th>สุทธิ</th></tr></thead><tbody>
      {#each rows as g}<tr data-g={g.key} class={g.small ? 'small' : ''}><td><b>{g.label}</b>{#if g.small} <small class="jr-small" title="น้อยกว่า {JI.MIN_SAMPLE} ไม้ — ผลยังไม่น่าเชื่อถือ"><Icon name="triangle-alert" size={11} />n&lt;{JI.MIN_SAMPLE}</small>{/if}</td><td>{g.n}</td><td data-c="win">{pct(g.winRate, 0)}</td><td data-c="exp" class={cls(g.exp)}>{money(g.exp)}</td><td data-c="r" class={g.avgR == null ? '' : cls(g.avgR)}>{rr(g.avgR)}</td><td>{pf(g)}</td><td class={cls(g.net)}><b>{money(g.net)}</b></td></tr>{:else}<tr><td colspan="7" class="muted">ยังไม่มีข้อมูลหมวดนี้</td></tr>{/each}
    </tbody></table></div>
  {/if}
</div>
{/if}
