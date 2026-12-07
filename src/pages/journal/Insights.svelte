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
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  import { SEG, CARD, CH, TBL, TBL_SM, TW } from './ui';
  const CO = 'jr-co flex items-start gap-2.5 rounded-[10px] border px-3 py-2.5 [&>div]:flex [&>div]:min-w-0 [&>div]:flex-col [&>div]:gap-0.5 [&_small]:text-xs [&_small]:text-muted-foreground [&_span]:text-sm [&_span]:text-muted-foreground [&_span.pos]:text-[14px] [&_span.pos]:font-semibold [&_span.pos]:text-up [&_span.neg]:text-[14px] [&_span.neg]:font-semibold [&_span.neg]:text-down [&_em]:inline-flex [&_em]:items-center [&_em]:gap-1 [&_em]:text-xs [&_em]:not-italic [&_em]:text-warn';
  const TEXT = 'w-full rounded-lg border bg-surface px-2 py-1.5 text-base text-foreground';
</script>

{#if ins}
<div class={cn(CARD, 'jr-ins')} id="jr-insights">
  <div class={cn(CH, 'gap-2')}><b><Icon name="brain" size={15} />Insights จากบันทึกของฉัน</b>
    <span class="muted jr-ins-cov text-sm">บันทึกแล้ว {ins.annotated} / {ins.total} ไม้{ins.avgR != null ? ` · R เฉลี่ย ${rr(ins.avgR)}` : ''}</span>
    <div class="jr-ins-tools ml-auto flex flex-wrap items-center gap-1.5 max-[720px]:[&_.lbl]:[display:none]">
      {#if untagged.length}<Button variant="outline" size="sm" class="gap-1" data-a="tag-next" onclick={() => onpick(untagged[0]!.pos)} title="เปิดไม้ล่าสุดที่ยังไม่ได้บันทึก"><Icon name="pencil" size={14} /><span class="lbl">บันทึกไม้ล่าสุด ({untagged.length})</span></Button>{/if}
      <Button variant="outline" size="sm" class="gap-1" data-a="edit-tags" onclick={openTags} title="แก้ไขรายการ setup"><Icon name="list-checks" size={14} /><span class="lbl">แท็ก setup</span></Button>
      {#if desktop && nt.v}<label class="jr-switch inline-flex cursor-pointer items-center gap-1 text-sm text-muted-foreground" title="จับภาพกราฟอัตโนมัติตอนเปิดและปิดไม้ (เมื่อหน้าต่างเปิดอยู่และแสดง symbol นั้น)"><input type="checkbox" data-a="shots-on" checked={nt.v.shotsOn} onchange={(e) => void setShotsOn(e.currentTarget.checked)} /><Icon name="camera" size={14} />จับภาพอัตโนมัติ</label>{/if}
    </div>
  </div>
  {#if editTags}
    <div class="jr-tags-edit my-2 flex flex-col gap-1.5"><textarea class={TEXT} rows="6" bind:value={tagText} data-f="tags"></textarea><small class="muted">หนึ่งแท็กต่อบรรทัด — ปล่อยว่างเพื่อใช้ค่าเริ่มต้น</small>
      <div class="flex gap-1.5"><Button variant="outline" size="sm" onclick={() => { editTags = false; }}>ยกเลิก</Button><Button size="sm" class="primary" data-a="save-tags" onclick={() => void saveTags()}><Icon name="save" size={14} />บันทึกแท็ก</Button></div></div>
  {/if}
  {#if !ins.annotated}
    <div class="jr-ins-empty flex items-start gap-3 py-2 text-muted-foreground [&_b]:text-foreground [&_p]:mt-1 [&_p]:mb-0 [&_p]:text-base"><Icon name="pencil" size={22} /><div><b>ยังไม่มีบันทึกในช่วงนี้</b><p>กดที่รายการเทรดด้านล่างเพื่อใส่ setup, อารมณ์ และข้อผิดพลาด — แล้วแอปจะสรุปว่า setup ไหนทำเงิน อันไหนควรเลิก</p></div></div>
  {:else}
    <div class="jr-callouts my-2.5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2.5">
      <div class={cn(CO, 'good [&>svg]:text-up')} data-co="best"><Icon name="trophy" size={18} /><div><small>Setup ที่ทำเงินที่สุด</small>{#if ins.best}<b>{ins.best.label}</b><span class="pos">{money(ins.best.net)}</span><span>{ins.best.n} ไม้ · win {pct(ins.best.winRate, 0)} · PF {pf(ins.best)}</span>{#if ins.best.small}<em><Icon name="triangle-alert" size={12} />ตัวอย่างน้อย ({ins.best.n} ไม้) ยังสรุปไม่ได้</em>{/if}{:else}<b>—</b><span>ยังไม่มี setup ที่กำไร</span>{/if}</div></div>
      <div class={cn(CO, 'bad [&>svg]:text-down')} data-co="worst"><Icon name="octagon-x" size={18} /><div><small>ควรเลิก / ทบทวน</small>{#if ins.worst}<b>{ins.worst.label}</b><span class="neg">{money(ins.worst.net)}</span><span>{ins.worst.n} ไม้ · win {pct(ins.worst.winRate, 0)} · PF {pf(ins.worst)}</span>{#if ins.worst.small}<em><Icon name="triangle-alert" size={12} />ตัวอย่างน้อย ({ins.worst.n} ไม้) ยังสรุปไม่ได้</em>{/if}{:else}<b>—</b><span>ยังไม่มี setup ที่ขาดทุน</span>{/if}</div></div>
      {#if ins.byMistake.length}{@const m = ins.byMistake.slice().sort((a, b) => a.net - b.net)[0]!}<div class={cn(CO, 'warn [&>svg]:text-warn')} data-co="mistake"><Icon name="triangle-alert" size={18} /><div><small>ข้อผิดพลาดที่แพงที่สุด</small><b>{m.label}</b><span class={cls(m.net)}>{money(m.net)}</span><span>{m.n} ไม้</span></div></div>{/if}
      {#if ins.noSl}<div class={cn(CO, 'warn [&>svg]:text-warn')} data-co="nosl"><Icon name="shield" size={18} /><div><small>เปิดไม้โดยไม่มี SL</small><b>{ins.noSl.n} ไม้</b><span class={cls(ins.noSl.net)}>{money(ins.noSl.net)}</span><span>win {pct(ins.noSl.winRate, 0)}</span></div></div>{/if}
    </div>
    <div class={cn(SEG, 'jr-ins-tabs mb-2')}>{#each [['setup', 'Setup'], ['emotion', 'อารมณ์ก่อนเข้า'], ['mistake', 'ข้อผิดพลาด'], ['plan', 'ทำตามแผน']] as [k, l]}<button data-it={k} class={tab === k ? 'on' : ''} onclick={() => { tab = k as typeof tab; }}>{l}</button>{/each}</div>
    <div class={TW}><table class={cn(TBL, TBL_SM, 'jr-ins-tbl [&_tr.small_td]:opacity-75')}><thead><tr><th></th><th>ไม้</th><th>Win rate</th><th title="กำไร/ขาดทุนเฉลี่ยต่อไม้">Expectancy</th><th title="R multiple เฉลี่ย (จาก SL ตอนเปิดไม้)">R เฉลี่ย</th><th>PF</th><th>สุทธิ</th></tr></thead><tbody>
      {#each rows as g}<tr data-g={g.key} class={g.small ? 'small' : ''}><td><b>{g.label}</b>{#if g.small} <small class="jr-small inline-flex items-center gap-0.5 text-2xs text-warn" title="น้อยกว่า {JI.MIN_SAMPLE} ไม้ — ผลยังไม่น่าเชื่อถือ"><Icon name="triangle-alert" size={11} />n&lt;{JI.MIN_SAMPLE}</small>{/if}</td><td>{g.n}</td><td data-c="win">{pct(g.winRate, 0)}</td><td data-c="exp" class={cls(g.exp)}>{money(g.exp)}</td><td data-c="r" class={g.avgR == null ? '' : cls(g.avgR)}>{rr(g.avgR)}</td><td>{pf(g)}</td><td class={cls(g.net)}><b>{money(g.net)}</b></td></tr>{:else}<tr><td colspan="7" class="muted">ยังไม่มีข้อมูลหมวดนี้</td></tr>{/each}
    </tbody></table></div>
  {/if}
</div>
{/if}
