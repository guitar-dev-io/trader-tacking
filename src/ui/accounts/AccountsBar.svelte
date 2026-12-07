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
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  const DOT: Record<string, string> = { ok: 'bg-[#26a69a]', warn: 'bg-[#f5a623]', bad: 'bg-[#ef5350]', wait: 'bg-[#f5a623] animate-pulse' };
</script>

<svelte:document onclick={onDoc} />
{#if show}
  <div class="acc-chips mr-1.5 flex items-center gap-1 [-webkit-app-region:no-drag]" role="list" aria-label="บัญชี MT5">
    {#each v.list as a (a.id)}
      <span class="acc-chip-wrap relative" role="listitem">
        <button data-slot="button" class={cn('acc-chip inline-flex cursor-pointer items-center gap-[5px] rounded-full border bg-panel px-2 py-0.5 text-xs leading-[18px] whitespace-nowrap', CLS[a.state], CLS[a.state] === 'off' && 'opacity-55', a.primary && 'prim [&_b]:underline [&_b]:decoration-dotted [&_b]:underline-offset-2', chartAcc === a.id && 'chart border-primary')} data-acc={a.id} data-state={a.state} title={tip(a)} onclick={() => { open = open === a.id ? null : a.id; }}>
          <span class={cn('dot size-[7px] rounded-full bg-muted-foreground', DOT[CLS[a.state]])}></span><b>{a.nickname}</b><small class="text-[10px] text-muted-foreground">{STATE_TH[a.state] || a.state}</small>
        </button>
        {#if open === a.id}
          <div class="acc-menu absolute top-[calc(100%+4px)] right-0 z-60 flex min-w-[220px] flex-col rounded-lg border bg-panel p-1 shadow-[0_10px_30px_rgba(0,0,0,.4)]" role="menu">
            <div class="acc-menu-h flex flex-col px-2 py-1.5 text-sm font-semibold [&_small]:font-normal [&_small]:text-muted-foreground">{accLabel(a)}<small>{a.server || 'ยังไม่รู้ server'} · พอร์ต {a.port}</small></div>
            <button data-slot="button" class="rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--line)] aria-checked:before:content-['✓_']" role="menuitemradio" aria-checked={chartAcc === a.id} onclick={() => use(a.id)}>กราฟหลักใช้บัญชีนี้</button>
            <button data-slot="button" class="rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--line)] aria-checked:before:content-['✓_']" role="menuitemradio" aria-checked={!chartAcc} onclick={() => use('')}>อัตโนมัติ (บัญชีแรกที่เชื่อมต่อ)</button>
            {#if a.state === 'mt5-closed' || a.state === 'waiting'}<button data-slot="button" class="rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--line)] aria-checked:before:content-['✓_']" role="menuitem" onclick={() => launch(a)}>เปิด MT5 ของบัญชีนี้</button>{/if}
            <button data-slot="button" class="rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--line)] aria-checked:before:content-['✓_']" role="menuitem" onclick={manage}>จัดการบัญชี…</button>
          </div>
        {/if}
      </span>
    {/each}
  </div>
{/if}

