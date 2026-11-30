<script lang="ts">
  // Status bar: one chip per MT5 account (2+ accounts) with its link state — connected / EA old / MT5 closed /
  // reconnecting / waiting for the EA. Click a chip: use it for the main chart, start its MT5, manage accounts.
  import { accounts, accLabel, setChartAccount } from '../../app/accounts';
  import { S, conn } from '../../state';
  import { ui } from '../registry';
  import { toast } from '../toast';
  import type { AccountStatus } from '../../main/types';

  const STATE_TH: Record<string, string> = { connected: 'เชื่อมต่อแล้ว', 'ea-old': 'EA รุ่นเก่า', 'mt5-closed': 'MT5 ปิดอยู่', reconnecting: 'กำลังต่อใหม่…', waiting: 'รอ EA', off: 'ปิดใช้' };
  const CLS: Record<string, string> = { connected: 'ok', 'ea-old': 'warn', 'mt5-closed': 'bad', reconnecting: 'wait', waiting: 'wait', off: 'off' };
  let open = $state<string | null>(null);
  const v = $derived($accounts);
  const show = $derived.by(() => { void $conn; return S.source === 'mt5' && v.list.length > 1; });
  const chartAcc = $derived.by(() => { void $conn; void v; return S.chartAcc || ''; });
  const tip = (a: AccountStatus) => [accLabel(a), a.server || '', 'พอร์ต ' + a.port, a.eaBuild ? 'EA ' + (a.eaBuild / 100).toFixed(2) : '', STATE_TH[a.state] || a.state, a.primary ? 'ราคาใน watchlist มาจากบัญชีนี้' : ''].filter(Boolean).join(' · ');
  function use(id: string) { setChartAccount(id); open = null; toast(id ? 'กราฟหลักใช้ข้อมูลจาก ' + accLabel(v.list.find((a) => a.id === id)) : 'กราฟหลัก: เลือกบัญชีอัตโนมัติ (บัญชีแรกที่เชื่อมต่อ)', 'info'); }
  async function launch(a: AccountStatus) { open = null; await vcg.mt5AccountsSet({ op: 'launch', id: a.id }); toast(`กำลังเปิด MT5 ของ "${a.nickname}" — login ใน MT5 เอง`, 'info', 6000); }
  function manage() { open = null; void ui.settings?.open('accounts'); }
  function onDoc(e: MouseEvent) { if (open && !(e.target as HTMLElement).closest('#acc-bar')) open = null; }
</script>

<svelte:document onclick={onDoc} />
{#if show}
  <div class="acc-chips" role="list" aria-label="บัญชี MT5">
    {#each v.list as a (a.id)}
      <span class="acc-chip-wrap" role="listitem">
        <button class="acc-chip {CLS[a.state] || ''}" class:prim={a.primary} class:chart={chartAcc === a.id} data-acc={a.id} data-state={a.state} title={tip(a)} onclick={() => { open = open === a.id ? null : a.id; }}>
          <span class="dot"></span><b>{a.nickname}</b><small>{STATE_TH[a.state] || a.state}</small>
        </button>
        {#if open === a.id}
          <div class="acc-menu" role="menu">
            <div class="acc-menu-h">{accLabel(a)}<small>{a.server || 'ยังไม่รู้ server'} · พอร์ต {a.port}</small></div>
            <button role="menuitemradio" aria-checked={chartAcc === a.id} onclick={() => use(a.id)}>กราฟหลักใช้บัญชีนี้</button>
            <button role="menuitemradio" aria-checked={!chartAcc} onclick={() => use('')}>อัตโนมัติ (บัญชีแรกที่เชื่อมต่อ)</button>
            {#if a.state === 'mt5-closed' || a.state === 'waiting'}<button role="menuitem" onclick={() => launch(a)}>เปิด MT5 ของบัญชีนี้</button>{/if}
            <button role="menuitem" onclick={manage}>จัดการบัญชี…</button>
          </div>
        {/if}
      </span>
    {/each}
  </div>
{/if}

<style>
  .acc-chips { display: flex; gap: 4px; align-items: center; margin-right: 6px; -webkit-app-region: no-drag; }
  .acc-chip-wrap { position: relative; }
  .acc-chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); font-size: 11px; line-height: 18px; cursor: pointer; white-space: nowrap; }
  .acc-chip small { color: var(--muted); font-size: 10px; }
  .acc-chip .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted); }
  .acc-chip.ok .dot { background: #26a69a; }
  .acc-chip.warn .dot { background: #f5a623; }
  .acc-chip.bad .dot { background: #ef5350; }
  .acc-chip.wait .dot { background: #f5a623; animation: acc-pulse 1.2s ease-in-out infinite; }
  .acc-chip.off { opacity: .55; }
  .acc-chip.chart { border-color: var(--accent, #2962ff); }
  .acc-chip.prim b { text-decoration: underline dotted; text-underline-offset: 2px; }
  @keyframes acc-pulse { 50% { opacity: .35; } }
  .acc-menu { position: absolute; top: calc(100% + 4px); right: 0; z-index: 60; min-width: 220px; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 4px; box-shadow: 0 10px 30px rgba(0,0,0,.4); display: flex; flex-direction: column; }
  .acc-menu-h { padding: 6px 8px; font-weight: 600; font-size: 12px; display: flex; flex-direction: column; }
  .acc-menu-h small { color: var(--muted); font-weight: 400; }
  .acc-menu button { text-align: left; background: none; border: none; padding: 6px 8px; border-radius: 6px; font-size: 12px; }
  .acc-menu button:hover { background: var(--line); }
  .acc-menu button[aria-checked="true"]::before { content: '✓ '; }
</style>
