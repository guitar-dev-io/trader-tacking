<script lang="ts">
  import { MODAL, MODAL_BOX, MODAL_H } from '../chrome/dialog';
  // The confirmation window every order goes through (app/trading.ts): lists each order, the account and DEMO/LIVE,
  // total lots, and only then "ยืนยัน". Cancel sends nothing. After sending it becomes the per-order result table.
  // Also the rules screen shown before trading can be switched on (accept → the main process records the version).
  import Icon from '../Icon.svelte';
  import { ui } from '../registry';
  import { TRADE_TERMS } from '../../core/mt5-trade';
  import { tradeModal, tradeRules } from './trade-store';
  import { cn } from '../../lib/utils';
  import { Badge } from '../../lib/components/ui/badge';
  import { Button } from '../../lib/components/ui/button';
  import { Input } from '../../lib/components/ui/input';
  let phrase = $state('');
  const m = $derived($tradeModal);
  const t = () => ui.trading!;
  // a new window starts with an empty typed word
  $effect(() => { if (!m || m.state === 'confirm') phrase = ''; });
  const okToSend = $derived(!!m && m.state === 'confirm' && (!m.phrase || phrase.trim() === m.phrase));
  const close = () => { if (m && m.state !== 'sending') t().cancel(); };
  // one click: Enter = "ยืนยัน" (or "ปิด" on the result), Esc = cancel; the confirm button gets the focus when the window opens
  function key(e: KeyboardEvent) {
    if (!m || e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
      if (okToSend) { e.preventDefault(); t().confirm(phrase); } else if (m.state === 'done' || m.state === 'blocked') { e.preventDefault(); close(); }
    }
  }
  $effect(() => { if (m && m.state === 'confirm') queueMicrotask(() => (document.querySelector('[data-trade-modal=confirm] [data-act=confirm]') as HTMLElement | null)?.focus()); });
</script>
<svelte:window onkeydown={key} />
{#if m}
  <div class={cn(MODAL, 'trade-modal z-[80]')} data-trade-modal={m.state}>
    <div class="{MODAL_BOX} wide" role="dialog" aria-modal="true" aria-labelledby="tc-title">
      <div class="{MODAL_H} flex-wrap gap-2"><span id="tc-title" class="flex items-center gap-1.5"><Icon name="list-checks" size={15} /> {m.title}</span>
        <Badge variant={m.demo ? 'warn' : 'destructive'} class="tc-acct {m.demo ? 'demo' : 'live'} text-xs" data-acct={m.demo ? 'demo' : 'live'}>{m.account} · {m.demo ? 'DEMO' : 'LIVE (บัญชีจริง)'}</Badge></div>
      {#if m.blocked}<div class="tc-blocked my-1.5 flex items-center gap-1.5 rounded-md bg-bad-bg px-2.5 py-1.5 text-sm text-bad-fg" role="alert" data-blocked><Icon name="triangle-alert" size={14} /> {m.blocked}</div>{/if}
      <div class="overflow-hidden rounded-lg border">
      <table class="tc-t w-full border-collapse text-sm tabular-nums max-sm:text-xs [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_tr+tr>td]:border-t [&_td:first-child]:w-[22px] [&_td:first-child]:text-muted-foreground max-sm:[&_td]:whitespace-normal"><tbody>
        {#each m.rows as r, i (i)}
          {@const st = r.error ? 'bad' : r.result ? (r.result.ok ? 'ok' : r.result.unknown ? 'unk' : 'bad') : ''}
          <tr data-row={r.key} class={cn(st, st === 'bad' && 'bg-down/6')}>
            <td>{i + 1}</td><td class={st === 'bad' ? 'text-bad-fg' : ''}>{r.text}{#if r.error}<small class="tc-err block text-xs text-bad-fg">{r.error}</small>{/if}</td>
            <td class={cn('tc-res text-right whitespace-nowrap', st === 'ok' && 'text-up', st === 'unk' && 'text-warn', st === 'bad' && 'text-down')} data-res={r.result ? (r.result.ok ? 'ok' : r.result.unknown ? 'unknown' : 'fail') : ''}>
              {#if r.result}{#if r.result.ok}<Icon name="circle-check" size={13} /> สำเร็จ{r.result.ticket ? ` #${r.result.ticket}` : ''}{:else}<Icon name="circle-x" size={13} /> {r.result.error || 'ไม่สำเร็จ'}{/if}{/if}
            </td></tr>
        {/each}
      </tbody></table></div>
      <div class="tc-sum my-2.5 text-sm text-muted-foreground">{m.rows.length} ออเดอร์{m.lots > 0 ? ` · รวม ${m.lots} lot` : ''}{#if m.state === 'done'} · <b class="text-foreground" data-summary>{m.summary}</b>{/if}</div>
      {#if m.state === 'confirm' && m.phrase}
        <div class="row"><label for="tc-phrase">บัญชีจริง</label><Input id="tc-phrase" type="text" autocomplete="off" class="border-down/60" placeholder={`พิมพ์ ${m.phrase} เพื่อยืนยัน`} bind:value={phrase} /></div>
      {/if}
      <div class="row end">
        {#if m.state === 'confirm'}
          <Button variant="outline" data-act="cancel" onclick={close}>ยกเลิก</Button><span class="flex-1"></span>
          <Button variant={m.demo ? 'default' : 'destructive'} class="primary" data-act="confirm" disabled={!okToSend} onclick={() => t().confirm(phrase)}>ยืนยัน ส่ง {m.rows.length} ออเดอร์ <kbd class="ml-1 text-[10px] opacity-70">Enter</kbd></Button>
        {:else if m.state === 'sending'}
          <span class="text-muted-foreground" role="status">กำลังส่ง… (ห้ามกดซ้ำ)</span><span class="flex-1"></span><Button disabled>ยืนยัน</Button>
        {:else}
          <span class="flex-1"></span><Button class="primary" data-act="close" onclick={close}>ปิด</Button>
        {/if}
      </div>
    </div>
  </div>
{/if}
{#if $tradeRules}
  <div class={cn(MODAL, 'trade-modal z-[80]')} data-trade-rules>
    <div class={MODAL_BOX} role="dialog" aria-modal="true" aria-labelledby="tr-title">
      <div class={MODAL_H}><span id="tr-title" class="flex items-center gap-1.5"><Icon name="shield-check" size={15} /> ข้อกำหนดการส่งออเดอร์</span></div>
      <div class="rounded-lg border bg-muted px-3 py-1">{#each TRADE_TERMS as p}<p class="tr-p my-2 text-[12.5px] leading-normal">{p}</p>{/each}</div>
      <div class="row end"><Button variant="outline" data-act="decline" onclick={() => ui.trading?.answerTerms(false)}>ไม่ยอมรับ</Button><span class="flex-1"></span>
        <Button class="primary" data-act="accept" onclick={() => ui.trading?.answerTerms(true)}>ฉันอ่านและยอมรับ</Button></div>
    </div>
  </div>
{/if}
