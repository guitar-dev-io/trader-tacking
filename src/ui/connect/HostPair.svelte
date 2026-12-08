<script lang="ts">
  // Phone / web side of "เชื่อมมือถือ": paste the link from the computer's QR (Settings → มือถือ → เชื่อมมือถือ) to pair, or
  // forget the pairing on this device. Scanning the QR with the phone camera pairs by itself (src/app/extras.ts, #pair=…).
  // The link holds a one-time code: it is sent only inside the encrypted handshake and is never stored or logged.
  import Icon from '../Icon.svelte';
  import { cn } from '../../lib/utils';
  let { info, compact = false }: { info: Record<string, any> | null | undefined; compact?: boolean } = $props();
  const vcg = (window as any).vcg;
  let code = $state(''), busy = $state(false), msg = $state(''), ok = $state('');
  async function pair() {
    if (busy || !code.trim()) return;
    busy = true; msg = ''; ok = '';
    try {
      const r = await vcg.remotePair(code.trim());
      if (r.ok) { code = ''; ok = 'จับคู่แล้ว — กำลังรับข้อมูลจากคอม'; } else msg = r.error;
    } catch (e: any) { msg = 'จับคู่ไม่สำเร็จ: ' + (e?.message || e); }
    finally { busy = false; }
  }
  async function forget() { await vcg.remoteForget(); msg = ''; ok = ''; }
  const paired = $derived(!!info?.paired && info?.state !== 'revoked');
</script>

<div class={cn('host-pair', compact ? 'mt-1' : 'mt-2')} data-host-pair>
  {#if !paired}
    <ol class="cn-steps mt-1 mb-2 list-none p-0 text-sm text-muted-foreground [&>li]:py-0.5">
      <li>1. บนคอม: ตั้งค่า → <b>มือถือ</b> → กด <b>เชื่อมมือถือ</b></li>
      <li>2. สแกน QR ด้วยกล้อง หรือคัดลอกลิงก์มาวางด้านล่าง (ใช้ได้ 2 นาที ครั้งเดียว)</li>
      <li>3. มือถือกับคอมต้องอยู่ใน Wi-Fi เดียวกัน</li>
    </ol>
    <textarea class="cn-code w-full rounded-lg border bg-surface p-2 text-sm" id="cn-code" rows="2" placeholder="วางลิงก์จับคู่จากคอม (http://…/app/#pair=…)" autocomplete="off" autocapitalize="off" spellcheck="false" bind:value={code}></textarea>
    <button data-slot="button" class="cn-primary mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-[#2962ff] p-[11px] text-[15px] font-bold text-white disabled:opacity-60" data-cn="pair" disabled={busy || !code.trim()} onclick={pair}><Icon name="link" size={16} />{busy ? 'กำลังจับคู่…' : 'จับคู่กับคอม'}</button>
  {:else}
    <p class="m-0 text-sm text-muted-foreground" data-cn="paired">จับคู่แล้ว{info?.broker ? ` · ${info.broker}` : ''}{info?.login ? ` #${info.login}` : ''}</p>
    <button data-slot="button" class="cn-link mt-1 inline-flex cursor-pointer items-center gap-1 px-1.5 py-1 text-sm text-link hover:underline" data-cn="forget" onclick={forget}><Icon name="x" size={14} />ยกเลิกการจับคู่บนเครื่องนี้</button>
  {/if}
  {#if msg}<div class="cn-status bad mt-2 rounded-[10px] bg-[var(--bad-bg)] px-3 py-2 text-sm text-bad-fg" data-cn="pair-error">{msg}</div>{/if}
  {#if ok}<div class="mt-2 text-sm text-up" data-cn="pair-ok">{ok}</div>{/if}
</div>
