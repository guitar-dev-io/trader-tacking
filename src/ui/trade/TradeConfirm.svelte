<script lang="ts">
  // The confirmation window every order goes through (app/trading.ts): lists each order, the account and DEMO/LIVE,
  // total lots, and only then "ยืนยัน". Cancel sends nothing. After sending it becomes the per-order result table.
  // Also the rules screen shown before trading can be switched on (accept → the main process records the version).
  import Icon from '../Icon.svelte';
  import { ui } from '../registry';
  import { TRADE_TERMS } from '../../core/mt5-trade';
  import { tradeModal, tradeRules } from './trade-store';
  let phrase = $state('');
  const m = $derived($tradeModal);
  const t = () => ui.trading!;
  // a new window starts with an empty typed word
  $effect(() => { if (!m || m.state === 'confirm') phrase = ''; });
  const okToSend = $derived(!!m && m.state === 'confirm' && (!m.phrase || phrase.trim() === m.phrase));
  const close = () => { if (m && m.state !== 'sending') t().cancel(); };
</script>
{#if m}
  <div class="modal trade-modal" data-trade-modal={m.state}>
    <div class="modal-box wide" role="dialog" aria-modal="true" aria-labelledby="tc-title">
      <div class="modal-h"><span id="tc-title"><Icon name="list-checks" size={15} /> {m.title}</span>
        <span class="tc-acct {m.demo ? 'demo' : 'live'}" data-acct={m.demo ? 'demo' : 'live'}>{m.account} · {m.demo ? 'DEMO' : 'LIVE (บัญชีจริง)'}</span></div>
      {#if m.blocked}<div class="tc-blocked" role="alert" data-blocked><Icon name="triangle-alert" size={14} /> {m.blocked}</div>{/if}
      <table class="tc-t"><tbody>
        {#each m.rows as r, i (i)}
          <tr data-row={r.key} class={r.error ? 'bad' : r.result ? (r.result.ok ? 'ok' : r.result.unknown ? 'unk' : 'bad') : ''}>
            <td>{i + 1}</td><td>{r.text}{#if r.error}<small class="tc-err">{r.error}</small>{/if}</td>
            <td class="tc-res" data-res={r.result ? (r.result.ok ? 'ok' : r.result.unknown ? 'unknown' : 'fail') : ''}>
              {#if r.result}{#if r.result.ok}<Icon name="circle-check" size={13} /> สำเร็จ{r.result.ticket ? ` #${r.result.ticket}` : ''}{:else}<Icon name="circle-x" size={13} /> {r.result.error || 'ไม่สำเร็จ'}{/if}{/if}
            </td></tr>
        {/each}
      </tbody></table>
      <div class="tc-sum">{m.rows.length} ออเดอร์{m.lots > 0 ? ` · รวม ${m.lots} lot` : ''}{#if m.state === 'done'} · <b data-summary>{m.summary}</b>{/if}</div>
      {#if m.state === 'confirm' && m.phrase}
        <div class="row"><label for="tc-phrase">บัญชีจริง</label><input id="tc-phrase" type="text" autocomplete="off" placeholder={`พิมพ์ ${m.phrase} เพื่อยืนยัน`} bind:value={phrase}></div>
      {/if}
      <div class="row end">
        {#if m.state === 'confirm'}
          <button data-act="cancel" onclick={close}>ยกเลิก</button><span style="flex:1"></span>
          <button class="primary" data-act="confirm" disabled={!okToSend} onclick={() => t().confirm(phrase)}>ยืนยัน ส่ง {m.rows.length} ออเดอร์</button>
        {:else if m.state === 'sending'}
          <span class="muted" role="status">กำลังส่ง… (ห้ามกดซ้ำ)</span><span style="flex:1"></span><button disabled>ยืนยัน</button>
        {:else}
          <span style="flex:1"></span><button class="primary" data-act="close" onclick={close}>ปิด</button>
        {/if}
      </div>
    </div>
  </div>
{/if}
{#if $tradeRules}
  <div class="modal trade-modal" data-trade-rules>
    <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="tr-title">
      <div class="modal-h"><span id="tr-title"><Icon name="shield-check" size={15} /> ข้อกำหนดการส่งออเดอร์</span></div>
      {#each TRADE_TERMS as p}<p class="tr-p">{p}</p>{/each}
      <div class="row end"><button data-act="decline" onclick={() => ui.trading?.answerTerms(false)}>ไม่ยอมรับ</button><span style="flex:1"></span>
        <button class="primary" data-act="accept" onclick={() => ui.trading?.answerTerms(true)}>ฉันอ่านและยอมรับ</button></div>
    </div>
  </div>
{/if}
<style>
  .trade-modal { z-index: 80; }
  .tc-acct { font-size: 11px; padding: 1px 8px; border-radius: 8px; border: 1px solid var(--line); }
  .tc-acct.demo { color: var(--warn); border-color: var(--warn); }
  .tc-acct.live { color: #fff; background: var(--down); border-color: var(--down); }
  .tc-blocked { display: flex; gap: 6px; align-items: center; margin: 6px 0; padding: 6px 8px; border-radius: 6px; background: var(--bad-bg); color: var(--bad-fg); font-size: 12px; }
  .tc-t { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
  .tc-t td { padding: 4px 4px; border-top: 1px solid var(--line); vertical-align: top; }
  .tc-t td:first-child { width: 22px; color: var(--muted); }
  .tc-t tr.bad td:nth-child(2) { color: var(--bad-fg); }
  .tc-t tr.ok .tc-res { color: var(--up); }
  .tc-t tr.unk .tc-res { color: var(--warn); }
  .tc-t tr.bad .tc-res { color: var(--down); }
  .tc-err { display: block; color: var(--bad-fg); font-size: 11px; }
  .tc-res { text-align: right; }
  .tc-sum { margin: 8px 0; font-size: 12px; color: var(--muted); }
  .tr-p { margin: 8px 0; font-size: 12.5px; line-height: 1.5; }
  @media (max-width: 600px) { .tc-t { font-size: 11px; } .tc-t td { white-space: normal; } }
</style>
