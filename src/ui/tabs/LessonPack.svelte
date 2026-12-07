<script lang="ts">
  import { PANEL_H } from '../../ui/chrome/panel';
  // Lesson packs: export the drawings + a note for the current symbol, or import someone else's pack.
  import { lessonView } from './practice-view';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  import { Input } from '../../lib/components/ui/input';
  let { api }: { api: any } = $props();
  const v = $derived($lessonView);
  let note = $state(''), showImport = $state(false), text = $state('');
  let area: HTMLTextAreaElement | undefined = $state();
  function importClick() { if (!showImport) { showImport = true; queueMicrotask(() => area?.focus()); } else api.importPack(text); }
</script>

{#if v}
  <div class={PANEL_H}>แพ็กบทเรียน (แชร์รูปวาด)</div>
  <p class="mb-2 text-xs leading-relaxed text-muted-foreground">ส่งออกโซน/เส้นที่วาดบน {v.symbol} พร้อมโน้ต ให้คนอื่นนำเข้าแล้วเห็นบนกราฟจุดเดียวกัน (ถ้าอยู่ใน Replay จะจำจุดเริ่มไว้ด้วย)</p>
  <Input id="lp-note" placeholder="โน้ตสำหรับผู้เรียน เช่น ดูการย่อมาแตะ Demand H1" bind:value={note} />
  <div class="btns mt-2 grid grid-cols-2 gap-1.5"><Button variant="secondary" size="sm" id="lp-export" onclick={() => api.exportPack(note)}>ส่งออก / คัดลอก</Button><Button variant="outline" size="sm" id="lp-import-btn" onclick={importClick}>นำเข้า</Button></div>
  <textarea id="lp-import" data-slot="textarea" class={cn('mt-2 h-20 w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30', !showImport && 'hidden')} placeholder="วางข้อความบทเรียนที่นี่ แล้วกด นำเข้า อีกครั้ง" bind:this={area} bind:value={text}></textarea>
{/if}
