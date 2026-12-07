<script lang="ts">
  import { PANEL_H } from '../../ui/chrome/panel';
  // "ฝึกด้วย Replay" panel: pick a start bar, random exercise, skip/exit, results. learn.ts QUIZ/REPLAY own the logic.
  import Icon from '../Icon.svelte';
  import { quizView } from './practice-view';
  import { Button } from '../../lib/components/ui/button';
  let { api }: { api: any } = $props();
  const v = $derived($quizView);
</script>

{#if v}
  <div class={PANEL_H}>ฝึกด้วย Replay</div>
  <p class="mb-2 text-xs leading-relaxed text-muted-foreground">ย้อนกราฟแล้วเล่นทีละแท่ง โดยไม่เห็นอนาคต — ฝึกตีโซน วางจุดเข้า SL TP แล้วดูผล</p>
  <div class="btns grid grid-cols-2 gap-1.5"><Button variant="secondary" size="sm" id="rp-pick" onclick={() => api.pick()}><Icon name="rewind" size={14} />เลือกจุดเริ่มบนกราฟ</Button><Button size="sm" id="rp-quiz" class="primary" onclick={() => api.start()}><Icon name="target" size={14} />สุ่มโจทย์</Button>{#if v.canSkip}<Button variant="outline" size="sm" id="rp-skip" onclick={() => api.skip()}>ข้าม (ไม่เข้า)</Button>{/if}{#if v.inReplay}<Button variant="outline" size="sm" id="rp-exit" onclick={() => api.exit()}>ออกจาก Replay</Button>{/if}</div>
  <div class="sum mt-2.5 grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1 rounded-lg border bg-muted px-2.5 py-2 tabular-nums [&>span]:text-muted-foreground [&>b]:text-right"><span>โจทย์ที่ทำ</span><b>{v.done} (ข้าม {v.skipped})</b><span>ถูกทาง</span><b>{v.win}</b><span>R เฉลี่ย</span><b>{v.avgR}</b></div>
  <p class="mt-2 text-2xs text-muted-foreground">คีย์ลัด: <kbd class="rounded border bg-muted px-1">Space</kbd> = เล่น/หยุด · <kbd class="rounded border bg-muted px-1">→</kbd> = 1 แท่ง · <kbd class="rounded border bg-muted px-1">Shift+→</kbd> = 10 แท่ง · <kbd class="rounded border bg-muted px-1">←</kbd> = ถอย</p>
{/if}
