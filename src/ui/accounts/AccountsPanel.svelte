<script lang="ts">
  // Settings → "บัญชี MT5": every MT5 account the app reads (one MT5 terminal + EA port each): nickname, port, on/off,
  // auto-launch, start its MT5, update its EA, remove, and "เพิ่มบัญชี" (the Setup helper copies MT5 for a new one).
  // Read-only: the app only reads prices / positions; logins are typed in MT5 itself, the app never sees a password.
  import Icon from '../Icon.svelte';
  import { accounts, accLabel } from '../../app/accounts';
  import { ui } from '../registry';
  import { toast } from '../toast';
  import type { AccountStatus } from '../../main/types';

  let { onguide }: { onguide: () => void } = $props();
  const STATE_TH: Record<string, string> = { connected: 'เชื่อมต่อแล้ว', 'ea-old': 'EA รุ่นเก่า', 'mt5-closed': 'MT5 ปิดอยู่', reconnecting: 'กำลังต่อใหม่…', waiting: 'รอ EA', off: 'ปิดใช้' };
  const CLS: Record<string, string> = { connected: 'ok', 'ea-old': 'warn', 'mt5-closed': 'bad', reconnecting: 'wait', waiting: 'wait', off: '' };
  const v = $derived($accounts);
  let err = $state(''), armed = $state<string | null>(null);

  async function set(op: any) {
    err = '';
    try { await vcg.mt5AccountsSet(op); } catch (e: any) { err = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); toast(err, 'warn', 6000); }
  }
  const upd = (a: AccountStatus, patch: Record<string, unknown>) => set({ op: 'update', id: a.id, patch });
  function port(a: AccountStatus, e: Event) { const p = +(e.currentTarget as HTMLInputElement).value; if (p && p !== a.port) void upd(a, { port: p }); }
  function nick(a: AccountStatus, e: Event) { const t = (e.currentTarget as HTMLInputElement).value.trim(); if (t && t !== a.nickname) void upd(a, { nickname: t }); }
  async function remove(a: AccountStatus) {
    if (armed !== a.id) { armed = a.id; setTimeout(() => { if (armed === a.id) armed = null; }, 4000); return; }
    armed = null; await set({ op: 'remove', id: a.id });
    toast(`ลบ "${a.nickname}" ออกจากแอปแล้ว (โฟลเดอร์ MT5 ของบัญชีนี้ยังอยู่ ลบเองได้)`, 'info', 7000);
  }
  async function launch(a: AccountStatus) { await set({ op: 'launch', id: a.id }); toast(`กำลังเปิด MT5 ของ "${a.nickname}" — login บัญชีใน MT5 เอง`, 'info', 6000); }
  async function updEA(a: AccountStatus) { toast('กำลังอัปเดต EA ของ ' + a.nickname + '…', 'info'); await vcg.mt5UpdateEA(a.id); }
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  const DOT: Record<string, string> = { ok: 'bg-[#26a69a]', warn: 'bg-[#f5a623]', bad: 'bg-[#ef5350]', wait: 'bg-[#f5a623] animate-pulse' };
</script>

<div class="acc-panel" id="st-accounts">
  <p class="muted">MT5 หนึ่งโปรแกรม login ได้ทีละบัญชี — อยากดูหลายบัญชีพร้อมกัน แต่ละบัญชีใช้ MT5 ของตัวเอง (โฟลเดอร์แยก แบบ portable) และ EA ของแต่ละบัญชีส่งข้อมูลมาที่พอร์ตของตัวเอง · แอปอ่านอย่างเดียว ไม่เก็บรหัสผ่าน (login ใน MT5 เอง)</p>
  {#if !v.list.length}<p class="muted">กำลังอ่านรายการบัญชี…</p>{/if}
  <table class="acc-t my-1.5 w-full border-collapse [&_td]:p-1 [&_td]:align-middle [&_small]:block [&_small]:text-xs [&_small]:text-muted-foreground"><tbody>
    {#each v.list as a (a.id)}
      <tr data-acc={a.id} class={a.enabled ? '' : 'off opacity-60'}>
        <td><span class={cn('acc-dot inline-block size-[9px] rounded-full bg-muted-foreground', CLS[a.state], DOT[CLS[a.state]])} title={STATE_TH[a.state]}></span></td>
        <td><input class="acc-nick w-full min-w-[120px]" aria-label="ชื่อเล่นบัญชี" value={a.nickname} maxlength="40" onchange={(e) => nick(a, e)}><small>{a.connected ? accLabel(a) + (a.server ? ' · ' + a.server : '') : STATE_TH[a.state]}{a.primary ? ' · ราคาใน watchlist' : ''}</small></td>
        <td><label class="acc-port">พอร์ต<input class="ml-1 w-[72px]" type="number" min="1024" max="65535" value={a.port} onchange={(e) => port(a, e)}></label></td>
        <td class="acc-flags [&_label]:block [&_label]:whitespace-nowrap"><label class="chk"><input type="checkbox" data-k="enabled" checked={a.enabled} onchange={(e) => upd(a, { enabled: (e.currentTarget as HTMLInputElement).checked })}> ใช้</label>
          <label class="chk" title="เปิด MT5 ของบัญชีนี้ให้เอง (ย่อหน้าต่าง) และปิดตอนปิดแอป"><input type="checkbox" data-k="autoLaunch" checked={a.autoLaunch} onchange={(e) => upd(a, { autoLaunch: (e.currentTarget as HTMLInputElement).checked })}> เปิด MT5 อัตโนมัติ</label></td>
        <td class="acc-btns text-right whitespace-nowrap">
          <Button variant="outline" size="icon-sm" title="เปิด MT5 ของบัญชีนี้ (เพื่อ login หรือดู)" disabled={!a.enabled} onclick={() => launch(a)}><Icon name="rocket" size={14} /></Button>
          <Button variant="outline" size="icon-sm" title="อัปเดต EA ของบัญชีนี้" disabled={!a.enabled} onclick={() => updEA(a)}><Icon name="refresh-cw" size={14} /></Button>
          {#if v.list.length > 1}<Button variant="outline" size={armed === a.id ? 'sm' : 'icon-sm'} class="danger text-down" data-rm={a.id} title="ลบบัญชีนี้ออกจากแอป" onclick={() => remove(a)}>{armed === a.id ? 'ยืนยันลบ' : ''}<Icon name="trash-2" size={14} /></Button>{/if}
        </td>
      </tr>
      {#if a.mt5Folder}<tr class="acc-folder [&_code]:break-all"><td></td><td colspan="4"><small>โฟลเดอร์ MT5: <code>{a.mt5Folder}</code></small></td></tr>{/if}
    {/each}
  </tbody></table>
  {#if err}<p class="down">{err}</p>{/if}
  <div class="btns flex flex-row flex-wrap gap-1.5"><Button size="sm" id="st-acc-add" class="primary" onclick={() => { onguide(); ui.setup?.open('accounts', 0); }}><Icon name="plus" size={14} />เพิ่มบัญชี MT5</Button></div>
</div>

