<script lang="ts">
  // Bar Replay controls (learn.ts REPLAY owns the logic; this only renders and forwards clicks).
  import Icon from '../Icon.svelte';
  import { rp, type ReplayActions } from './replay-view';
  let { api }: { api: ReplayActions } = $props();
  const SPEEDS: [string, string][] = [['1', '1 แท่ง/วิ'], ['2', '2/วิ'], ['5', '5/วิ'], ['10', '10/วิ'], ['25', '25/วิ']];
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
</script>

<div id="replaybar" class={cn('absolute bottom-3 left-2.5 z-8 flex items-center gap-1.5 rounded-lg border border-[#2962ff88] bg-[#151821f2] px-2 py-[5px] shadow-[0_6px_20px_rgba(0,0,0,.4)] mobile:right-1.5 mobile:bottom-[46px] mobile:left-1.5 mobile:flex-wrap m2:right-2 m2:bottom-2 m2:left-2', !$rp.visible && 'hidden')}>
  <span class="rp-title inline-flex items-center gap-1 font-semibold text-link"><Icon name="rewind" size={16} />Replay</span>
  <Button size="xs" variant="ghost" class="px-2" data-r="back" title="ถอย 1 แท่ง" aria-label="ถอย 1 แท่ง" onclick={() => api.back()}><Icon name="skip-back" size={16} bare /></Button><Button size="xs" variant="ghost" class="px-2" data-r="play" title="เล่น/หยุด (Space)" aria-label="เล่น/หยุด" onclick={() => api.play()}><Icon name={$rp.playing ? 'pause' : 'play'} size={16} bare /></Button><Button size="xs" variant="ghost" class="px-2" data-r="step" title="เดินหน้า 1 แท่ง (→)" aria-label="เดินหน้า 1 แท่ง" onclick={() => api.step()}><Icon name="skip-forward" size={16} bare /></Button>
  <select data-r="speed" title="ความเร็ว" value={String($rp.speed)} onchange={(e) => api.speed(+e.currentTarget.value)}>
    {#each SPEEDS as [v, t] (v)}<option value={v}>{t}</option>{/each}
  </select>
  <span class="rp-info text-xs text-muted-foreground tabular-nums">{$rp.info}</span><Button size="xs" variant="ghost" data-r="exit" class="rp-exit px-2 text-bad-fg" title="ออกจาก Replay" onclick={() => api.exit()}><Icon name="x" size={14} />ออก</Button>
</div>
