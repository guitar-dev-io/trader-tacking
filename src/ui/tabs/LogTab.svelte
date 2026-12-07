<script lang="ts">
  import { PANEL } from '../../ui/chrome/panel';
  import Icon from '../Icon.svelte';
  import { logs, LV, copyText } from './log';
  const vcg = (window as any).vcg;
  let level = $state(''), q = $state('');
  const rows = $derived.by(() => {
    const min = level === 'error' ? 3 : level === 'warn' ? 2 : level === 'info' ? 1 : 0, s = q.toLowerCase();
    return $logs.filter((e) => LV[e.level] >= min && (!s || (e.msg + ' ' + (e.data || '') + ' ' + e.source).toLowerCase().includes(s))).slice(-250).reverse();
  });
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
</script>

<div class={cn(PANEL, 'log-tools sticky top-0 z-1 flex gap-1.5 bg-background')}>
  <select id="log-level" bind:value={level}><option value="">ทุกระดับ</option><option value="error">error</option><option value="warn">warn+</option><option value="info">info+</option></select>
  <input id="log-search" class="min-w-0 flex-1" placeholder="ค้นหา…" bind:value={q}>
  <Button variant="outline" size="icon-sm" id="log-file" title="เปิดไฟล์ log" aria-label="เปิดไฟล์ log" onclick={() => vcg.openLogFile()}><Icon name="file-text" /></Button>
  <Button variant="outline" size="icon-sm" id="log-folder" title="เปิดโฟลเดอร์ log" aria-label="เปิดโฟลเดอร์ log" onclick={() => vcg.openLogFolder()}><Icon name="folder-open" /></Button>
  <Button variant="outline" size="icon-sm" id="log-copy" title="คัดลอก log" aria-label="คัดลอก log" onclick={() => navigator.clipboard.writeText(copyText())}><Icon name="clipboard-copy" /></Button>
</div>
<div id="log-list" class="px-2 pb-2 font-mono text-[11px] [&_.t]:text-muted-foreground [&_.s]:text-link">
  {#each rows as e, i (i)}
    <div class={cn('le border-b px-1 py-[3px] break-words', e.level, e.level === 'error' && 'text-bad-fg', e.level === 'warn' && 'text-warn-fg', e.level === 'debug' && 'text-muted-foreground')}><span class="t">{new Date(e.t).toLocaleTimeString()}</span> <span class="s">{e.source}</span> {e.msg}{#if e.data} <span class="t">{e.data}</span>{/if}</div>
  {:else}
    <p class="muted p-2">ไม่มี log</p>
  {/each}
</div>
