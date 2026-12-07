<script lang="ts">
  // "ดึงประวัติทั้งหมดตั้งแต่เปิดบัญชี" in the journal header (desktop): asks the main process to page back through the
  // user's MT5 deal history one month per EA request (src/main/journal-import.ts) — progress + cancel. READ-ONLY.
  import Icon from '../Icon.svelte';
  import { toast } from '../toast';

  type Progress = { state: 'running' | 'done' | 'cancelled' | 'error'; windows: number; added: number; reached: number; msg: string };
  const vcg = (window as any).vcg;
  const can = !!(vcg && vcg.journalImportAll);
  let run: Progress | null = $state(null), cancelling = $state(false);
  if (can && vcg.onJournalImport) vcg.onJournalImport((p: Progress) => { if (p.state === 'running') run = p; });

  async function start(): Promise<void> {
    if (run) return;
    run = { state: 'running', windows: 0, added: 0, reached: 0, msg: 'กำลังเริ่ม…' }; cancelling = false;
    try {
      const r: Progress = await vcg.journalImportAll();
      toast(r.msg, r.state === 'error' ? 'warn' : 'ok', 8000);
    } catch (e) { toast('ดึงประวัติไม่สำเร็จ: ' + (e as Error).message, 'warn'); }
    run = null; cancelling = false;
  }
  async function cancel(): Promise<void> { cancelling = true; try { await vcg.journalImportCancel(); } catch (_) { /* finishes anyway */ } }
  import { Button } from '../../lib/components/ui/button';
</script>

{#if can}
  {#if run}
    <span class="jr-imp inline-flex items-center gap-1.5 text-sm text-muted-foreground" role="status" aria-live="polite"><Icon name="loader-circle" size={14} cls="spin" />{run.msg}
      <Button variant="outline" size="sm" class="ml-1" data-a="import-cancel" disabled={cancelling} onclick={cancel}><Icon name="x" size={14} /><span class="lbl">{cancelling ? 'กำลังยกเลิก…' : 'ยกเลิก'}</span></Button></span>
  {:else}
    <Button variant="outline" size="sm" data-a="import-all" title="ดึงประวัติการเทรดทั้งหมดจาก MT5 ทีละเดือน จนถึงการฝากเงินครั้งแรก (อ่านอย่างเดียว เก็บไว้ในเครื่องนี้)" onclick={start}><Icon name="clock" size={15} /><span class="lbl">ดึงประวัติทั้งหมดตั้งแต่เปิดบัญชี</span></Button>
  {/if}
{/if}

