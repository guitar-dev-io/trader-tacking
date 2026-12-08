<script lang="ts">
  // Settings → "บัญชี MT5": one card per MT5 account the app reads. The app's own MT5 (Python bridge) gets broker
  // login / switch account / sign out right here; everything technical (port, folder, auto-launch, MT5 window, EA)
  // sits under "ขั้นสูง". The app never stores a password: MT5 remembers the accounts itself.
  import Icon from '../Icon.svelte';
  import { accounts, accLabel } from '../../app/accounts';
  import { ui } from '../registry';
  import { toast } from '../toast';
  import LoginForm from '../mt5login/LoginForm.svelte';
  import type { AccountStatus, KnownAccount } from '../../main/types';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';

  let { onguide }: { onguide: () => void } = $props();
  const STATE_TH: Record<string, string> = { connected: 'เชื่อมต่อแล้ว', 'ea-old': 'EA รุ่นเก่า', 'mt5-closed': 'MT5 ปิดอยู่', reconnecting: 'กำลังต่อใหม่…', waiting: 'รอเชื่อมต่อ', off: 'ปิดใช้' };
  const CLS: Record<string, string> = { connected: 'ok', 'ea-old': 'warn', 'mt5-closed': 'bad', reconnecting: 'wait', waiting: 'wait', off: '' };
  const PILL_CLS: Record<string, string> = {
    ok: 'text-[#6ee7b7] bg-[rgba(52,211,153,.07)] border-[rgba(52,211,153,.18)]', wait: 'text-[#7dd3fc] bg-[rgba(56,189,248,.07)] border-[rgba(56,189,248,.18)]',
    bad: 'text-[#fda4af] bg-[rgba(251,113,133,.07)] border-[rgba(251,113,133,.18)]', warn: 'text-[#fcd34d] bg-[rgba(245,166,35,.07)] border-[rgba(245,166,35,.18)]', '': 'text-muted-foreground border-border',
  };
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
    if (armed !== 'rm:' + a.id) { armed = 'rm:' + a.id; setTimeout(() => { if (armed === 'rm:' + a.id) armed = null; }, 4000); return; }
    armed = null; await set({ op: 'remove', id: a.id });
    toast(`ลบ "${a.nickname}" ออกจากแอปแล้ว (โฟลเดอร์ MT5 ของบัญชีนี้ยังอยู่ ลบเองได้)`, 'info', 7000);
  }
  async function launch(a: AccountStatus) { await set({ op: 'launch', id: a.id }); toast(`กำลังเปิด MT5 ของ "${a.nickname}"`, 'info', 6000); }
  async function updEA(a: AccountStatus) { toast('กำลังอัปเดต EA ของ ' + a.nickname + '…', 'info'); await vcg.mt5UpdateEA(a.id); }

  // ---- broker account: login / switch / sign out (app's own MT5 only)
  let panel = $state<{ id: string; mode: 'switch' | 'login' } | null>(null), known = $state<KnownAccount[]>([]), busy = $state(''), shown = $state<Record<string, boolean>>({});
  let loginPrefill = $state<{ login: string; server: string }>({ login: '', server: '' });
  async function loadKnown() { try { known = vcg.mt5Known ? await vcg.mt5Known() : []; } catch (_) { known = []; } }
  async function openSwitch(a: AccountStatus) {
    if (panel?.id === a.id && panel.mode === 'switch') { panel = null; return; }
    await loadKnown(); panel = { id: a.id, mode: 'switch' };
  }
  function openLogin(a: AccountStatus, pre = { login: '', server: '' }) { loginPrefill = pre; panel = { id: a.id, mode: 'login' }; }
  const isCurrent = (a: AccountStatus, k: KnownAccount) => String(a.login) === String(k.login) && a.server === k.server && a.connected;
  async function switchTo(a: AccountStatus, k: KnownAccount) {
    if (!k.saved) { openLogin(a, { login: String(k.login), server: k.server }); return; }
    busy = 'sw:' + k.login;
    try {
      const r = await vcg.mt5Switch({ account: a.id, login: k.login, server: k.server });
      if (r.ok) { toast(`สลับไป #${k.login} แล้ว`, 'ok'); panel = null; ui.settings?.close(); }
      else if (r.needPassword) { toast(r.msg, 'warn', 6000); openLogin(a, { login: String(k.login), server: k.server }); }
      else toast(r.msg, 'warn', 8000);
    } finally { busy = ''; }
  }
  async function logout(a: AccountStatus) {
    if (armed !== 'out:' + a.id) { armed = 'out:' + a.id; setTimeout(() => { if (armed === 'out:' + a.id) armed = null; }, 5000); return; }
    armed = null; busy = 'out:' + a.id;
    try {
      const r = await vcg.mt5Logout({ account: a.id }); toast(r.msg, r.ok ? 'info' : 'warn', 7000); panel = null;
      if (r.ok) ui.settings?.close();      // back to the main window, where the connect card asks for the next login
    } finally { busy = ''; }
  }
  async function toggleShow(a: AccountStatus) {
    const on = !shown[a.id];
    if (await vcg.mt5Show({ account: a.id, on })) shown = { ...shown, [a.id]: on };
    else toast('ตัวเชื่อม MT5 ยังไม่ได้เชื่อมต่อ', 'warn');
  }
  // a second (third…) account to watch at the same time: the app's own MT5 makes a copy for it and runs it hidden
  const appMt5 = $derived(v.list.some((x) => x.py));
  let adding = $state(false);
  async function addAccount() {
    if (!appMt5) { onguide(); ui.setup?.open('accounts', 0); return; }
    adding = true;
    try {
      const r = await vcg.mt5AccountAdd({});
      if (r.ok && r.account) { toast(`เพิ่ม "${r.account.nickname}" แล้ว — login บัญชีโบรกเกอร์ได้เลย`, 'ok', 6000); openLogin({ id: r.account.id } as AccountStatus); }
      else toast(r.steps?.filter((x) => !x.ok).map((x) => x.t).join(' · ') || 'เพิ่มบัญชีไม่สำเร็จ', 'warn', 8000);
    } catch (e: any) { toast(String(e.message || e), 'warn', 8000); }
    finally { adding = false; }
  }
  const PILL: Record<string, string> = { connected: 'เชื่อมต่อแล้ว', 'ea-old': 'อัปเดต EA', 'mt5-closed': 'MT5 ปิดอยู่', reconnecting: 'กำลังเชื่อมต่อ', waiting: 'กำลังเชื่อมต่อ', off: 'ปิดใช้' };
  const CARD = 'rounded-xl border border-border bg-[rgba(2,6,23,.25)] p-3';
</script>

<div class="acc-panel grid gap-2.5" id="st-accounts">
  <p class="muted m-0">บัญชีโบรกเกอร์ที่แอปดึงราคา · ดูได้หลายบัญชีพร้อมกัน · แอปไม่เก็บรหัสผ่าน</p>
  {#if !v.list.length}<p class="muted">กำลังอ่านรายการบัญชี…</p>{/if}
  {#each v.list as a (a.id)}
    <section class={cn(CARD, !a.enabled && 'opacity-60')} data-acc={a.id}>
      <div class="flex items-center gap-3">
        <span class="grid size-9 flex-none place-items-center rounded-full bg-[var(--info-bg)] text-primary"><Icon name="user" size={18} /></span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2"><b class="truncate">{a.nickname}</b>
            <span class={cn('inline-block rounded-[4px] border px-1.5 text-[10px] font-bold', PILL_CLS[CLS[a.state]])}>{PILL[a.state]}</span>
            {#if a.primary && v.list.length > 1}<small class="text-muted-foreground">ราคาใน watchlist</small>{/if}</div>
          <small class="block truncate text-muted-foreground">{a.connected ? accLabel(a) + (a.server ? ' · ' + a.server : '') : a.py && a.linked ? 'ยังไม่ได้ login บัญชีโบรกเกอร์' : STATE_TH[a.state]}</small>
        </div>
        {#if a.py}
          <Button variant="outline" size="sm" disabled={!a.enabled} onclick={() => openSwitch(a)}><Icon name="refresh-cw" size={14} />สลับบัญชี<Icon name="chevron-down" size={12} /></Button>
          {#if a.connected}<Button variant="outline" size="sm" class="text-down" disabled={busy === 'out:' + a.id} onclick={() => logout(a)}><Icon name="log-out" size={14} />{armed === 'out:' + a.id ? 'ยืนยันออกจากระบบ' : 'ออกจากระบบ'}</Button>
          {:else}<Button size="sm" disabled={!a.enabled} onclick={() => openLogin(a, { login: a.login ? String(a.login) : '', server: a.server || '' })}><Icon name="log-in" size={14} />Login</Button>{/if}
        {/if}
      </div>
      {#if armed === 'out:' + a.id}<p class="m-0 mt-2 text-xs text-muted-foreground">ออกจากระบบจะปิด MT5 ของการ์ดนี้ และให้ MT5 ตัวนี้ลืมรหัสผ่านที่จำไว้ — ครั้งหน้าต้อง login ใหม่ (บัญชีอื่นยังทำงานต่อ) · กดปุ่มอีกครั้งเพื่อยืนยัน</p>{/if}

      {#if panel?.id === a.id && panel.mode === 'switch'}
        <div class="mt-2.5 grid gap-1 border-t border-border pt-2.5">
          {#each known as k (k.login + '@' + k.server)}
            <button class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--hover)] disabled:opacity-60" disabled={!!busy || isCurrent(a, k)} onclick={() => switchTo(a, k)}>
              <Icon name={isCurrent(a, k) ? 'check' : 'user'} size={14} /><span class="flex-1">#{k.login} · {k.server}{k.company ? ' · ' + k.company : ''}</span>
              <small class="text-muted-foreground">{isCurrent(a, k) ? 'ใช้อยู่' : busy === 'sw:' + k.login ? 'กำลังสลับ…' : k.saved ? 'สลับทันที' : 'ต้องใส่รหัสผ่าน'}</small>
            </button>
          {:else}<small class="px-2 text-muted-foreground">ยังไม่มีบัญชีที่เคย login</small>{/each}
          <button class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-primary hover:bg-[var(--hover)]" onclick={() => openLogin(a)}><Icon name="plus" size={14} />เพิ่มบัญชี / login บัญชีอื่น</button>
        </div>
      {/if}
      {#if panel?.id === a.id && panel.mode === 'login'}
        <div class="mt-2.5 border-t border-border pt-2.5">
          {#key loginPrefill}<LoginForm account={a.id} login={loginPrefill.login} server={loginPrefill.server} ondone={(ok) => { if (ok) { panel = null; ui.settings?.close(); } }} />{/key}
        </div>
      {/if}

      <details class="mt-2 [&_summary]:cursor-pointer [&_summary]:text-xs [&_summary]:text-muted-foreground">
        <summary>ขั้นสูง</summary>
        <div class="mt-2 grid gap-2 text-sm">
          <div class="flex flex-wrap items-center gap-3">
            <label class="flex items-center gap-1">ชื่อ<input class="acc-nick w-[160px]" aria-label="ชื่อเล่นบัญชี" value={a.nickname} maxlength="40" onchange={(e) => nick(a, e)}></label>
            <label class="acc-port flex items-center gap-1">พอร์ต<input class="w-[72px]" type="number" min="1024" max="65535" value={a.port} onchange={(e) => port(a, e)}></label>
            <label class="chk"><input type="checkbox" data-k="enabled" checked={a.enabled} onchange={(e) => upd(a, { enabled: (e.currentTarget as HTMLInputElement).checked })}> ใช้บัญชีนี้</label>
            <label class="chk" title="เปิด MT5 ของบัญชีนี้ให้เองตอนเปิดแอป"><input type="checkbox" data-k="autoLaunch" checked={a.autoLaunch} onchange={(e) => upd(a, { autoLaunch: (e.currentTarget as HTMLInputElement).checked })}> เปิด MT5 อัตโนมัติ</label>
          </div>
          <div class="flex flex-wrap gap-1.5">
            {#if a.py}<Button variant="outline" size="sm" disabled={!a.enabled} onclick={() => toggleShow(a)}><Icon name={shown[a.id] ? 'eye-off' : 'eye'} size={14} />{shown[a.id] ? 'ซ่อนหน้าต่าง MT5' : 'แสดงหน้าต่าง MT5'}</Button>
            {:else}<Button variant="outline" size="sm" disabled={!a.enabled} onclick={() => launch(a)}><Icon name="rocket" size={14} />เปิด MT5</Button>
              <Button variant="outline" size="sm" disabled={!a.enabled} onclick={() => updEA(a)}><Icon name="refresh-cw" size={14} />อัปเดต EA</Button>{/if}
            {#if v.list.length > 1}<Button variant="outline" size="sm" class="danger text-down" data-rm={a.id} onclick={() => remove(a)}><Icon name="trash-2" size={14} />{armed === 'rm:' + a.id ? 'ยืนยันลบ' : 'ลบบัญชีนี้ออกจากแอป'}</Button>{/if}
          </div>
          {#if a.py}<small class="text-muted-foreground">ค้นหาโบรกเกอร์ที่ไม่รู้ชื่อ server: แสดงหน้าต่าง MT5 แล้วใช้ File → Open an Account</small>{/if}
          {#if a.mt5Folder}<small class="break-all text-muted-foreground">โฟลเดอร์ MT5: <code>{a.mt5Folder}</code></small>{/if}
        </div>
      </details>
    </section>
  {/each}
  {#if err}<p class="down">{err}</p>{/if}
  <div class="btns flex flex-row flex-wrap gap-1.5"><Button variant="outline" size="sm" id="st-acc-add" disabled={adding} onclick={addAccount}><Icon name={adding ? 'loader-circle' : 'plus'} size={14} cls={adding ? 'spin' : ''} />{adding ? 'กำลังเตรียม MT5 ของบัญชีใหม่…' : 'เพิ่มบัญชีที่ดูพร้อมกัน'}</Button>
    {#if appMt5}<small class="self-center text-muted-foreground">แต่ละบัญชีใช้ MT5 แยกกัน (ซ่อนไว้) · ใช้หน่วยความจำประมาณ 300–500 MB ต่อบัญชี</small>{/if}</div>
</div>
