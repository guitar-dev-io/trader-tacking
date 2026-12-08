<script lang="ts">
  // Broker login for the app's own MT5 (Python bridge). Used by the first-run connect card and Settings → accounts.
  // The password goes to MT5 once (through the bridge on 127.0.0.1) and is cleared here; nothing stores it. MT5 remembers
  // the account itself, so switching back later needs no password (mt5.login without one uses the saved password).
  import Icon from '../Icon.svelte';
  import { Button } from '../../lib/components/ui/button';
  import { toast } from '../toast';
  import type { KnownAccount } from '../../main/types';

  let { account = undefined, login = '', server = '', compact = false, ondone = undefined }:
    { account?: string; login?: string; server?: string; compact?: boolean; ondone?: (ok: boolean) => void } = $props();
  // svelte-ignore state_referenced_locally
  let lgLogin = $state(login), lgServer = $state(server), lgPass = $state(''), busy = $state(false);
  let msg = $state<{ ok: boolean; t: string } | null>(null), known = $state<KnownAccount[]>([]);
  const servers = $derived([...new Set(known.map((k) => k.server))]);

  $effect(() => { void (async () => { try { known = vcg.mt5Known ? await vcg.mt5Known() : []; } catch (_) { known = []; } if (!lgServer && known[0]) lgServer = known[0].server; })(); });

  async function submit(e?: Event) {
    e?.preventDefault();
    if (!/^\d+$/.test(lgLogin.trim())) { msg = { ok: false, t: 'ใส่เลขบัญชี (ตัวเลขเท่านั้น)' }; return; }
    if (!lgPass) { msg = { ok: false, t: 'ใส่รหัสผ่าน' }; return; }
    if (!lgServer.trim()) { msg = { ok: false, t: 'ใส่ชื่อ server' }; return; }
    busy = true; msg = { ok: true, t: 'กำลัง login… (ครั้งแรกอาจใช้เวลาถึง 1–2 นาที)' };
    try {
      const r = await vcg.mt5Login({ account, login: lgLogin.trim(), server: lgServer.trim(), password: lgPass });
      msg = { ok: r.ok, t: r.msg };
      if (r.ok) { lgPass = ''; toast(`login #${lgLogin.trim()} สำเร็จ`, 'ok'); ondone?.(true); }
    } catch (err: any) { msg = { ok: false, t: String(err.message || err) }; }
    finally { busy = false; }
  }
</script>

<form class="mt5-login grid gap-2" onsubmit={submit}>
  <div class="grid grid-cols-1 gap-2 {compact ? '' : 'md:grid-cols-2'} [&_input]:w-full [&_input]:rounded-lg [&_input]:p-2.5 [&_input]:text-sm">
    <input type="text" inputmode="numeric" autocomplete="username" placeholder="เลขบัญชี (Login ID)" aria-label="เลขบัญชี" bind:value={lgLogin}>
    <input type="password" autocomplete="current-password" placeholder="รหัสผ่าน (ใช้รหัสนักลงทุนได้)" aria-label="รหัสผ่าน" bind:value={lgPass}>
    <input class={compact ? '' : 'md:col-span-2'} type="text" list="mt5-login-servers" autocomplete="off" placeholder="Server เช่น BrexCapital-Server" aria-label="ชื่อ server" bind:value={lgServer}>
    <datalist id="mt5-login-servers">{#each servers as s (s)}<option value={s}></option>{/each}</datalist>
  </div>
  <Button type="submit" class="w-full font-bold" disabled={busy}><Icon name="log-in" size={15} />{busy ? 'กำลัง login…' : 'เชื่อมต่อ'}</Button>
  {#if msg}<p class="m-0 text-sm {msg.ok ? 'up' : 'down'}">{msg.t}</p>{/if}
  <small class="text-xs leading-relaxed text-muted-foreground">เลขบัญชีกับ server ดูได้จากอีเมลเปิดบัญชี หรือแอป MT5 บนมือถือ (แตะชื่อบัญชีด้านบน) · ลืมรหัสผ่านต้องตั้งใหม่ที่เว็บโบรกเกอร์ · แอปไม่เก็บรหัสผ่าน (MT5 จำบัญชีไว้เอง)</small>
</form>
