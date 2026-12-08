<script lang="ts">
  // First run on a Mac: one card that installs the app's own MT5 (Wine + MT5 + Python bridge) and asks for the broker
  // login at the same time; it picks up where it stopped if the app was closed half-way.
  import Icon from '../Icon.svelte';
  import { Button } from '../../lib/components/ui/button';
  import LoginForm from './LoginForm.svelte';
  import { cn } from '../../lib/utils';
  import type { KnownAccount } from '../../main/types';
  import { setupText } from './progress';
  import { accounts } from '../../app/accounts';
  const acc = $derived($accounts.list.find((x) => x.primary) || $accounts.list[0]);

  type BS = { mac: boolean; installed: boolean; wine: string | null; busy: boolean; inUse: boolean };
  let bs = $state<BS | null>(null), err = $state(''), known = $state<KnownAccount[]>([]), switching = $state('');
  async function refresh() { try { bs = await vcg.mt5BottleStatus(); known = vcg.mt5Known ? (await vcg.mt5Known()).filter((k) => k.saved) : []; } catch (_) { /* older app */ } }
  $effect(() => {
    void refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  });
  const ready = $derived(!!bs && bs.installed && !!bs.wine && bs.inUse);
  async function install() {
    err = ''; setupText.set('กำลังเริ่ม…');
    try { const r = await vcg.mt5BottleSetup(); if (!r.ok) err = (r.steps.filter((s: any) => !s.ok).pop() || {}).t || 'ติดตั้งไม่สำเร็จ'; }
    catch (e: any) { err = String(e.message || e); }
    void refresh();
  }
  async function quick(k: KnownAccount) {
    switching = String(k.login); err = '';
    try { const r = await vcg.mt5Switch({ login: k.login, server: k.server }); if (!r.ok) err = r.msg; } finally { switching = ''; }
  }
  const STEP = 'flex items-center gap-2.5 py-1.5 text-sm';
</script>

{#if bs && bs.mac}
  <div class="mac-connect grid gap-3">
    <ol class="m-0 list-none p-0">
      <li class={cn(STEP, ready ? 'text-foreground' : 'text-muted-foreground')}>
        <Icon name={ready ? 'circle-check' : bs.busy ? 'loader-circle' : 'download'} size={16} cls={bs.busy ? 'spin' : ''} />
        <span>{ready ? 'ติดตั้ง MT5 ในแอปแล้ว' : bs.busy ? ($setupText || 'กำลังติดตั้ง MT5 ในแอป…') : 'ติดตั้ง MT5 ในแอป (ประมาณ 300 MB, 5–15 นาที)'}</span>
      </li>
      {#if !ready && !bs.busy && !err}<li class="pb-1"><Button class="w-full font-bold" onclick={install}><Icon name="download" size={15} />เริ่มต้นใช้งาน — ติดตั้ง MT5 ในแอป</Button></li>{/if}
      {#if ready}
        <li class={cn(STEP, acc?.linked ? 'text-foreground' : 'text-muted-foreground')}>
          <Icon name={acc?.linked ? 'circle-check' : 'loader-circle'} size={16} cls={acc?.linked ? '' : 'spin'} />
          <span>{acc?.linked ? 'MT5 พร้อมแล้ว' : 'กำลังเปิด MT5… (ครั้งแรกอาจใช้เวลาเกือบ 1 นาที)'}</span>
        </li>
        <li class={cn(STEP, 'text-foreground')}><Icon name="log-in" size={16} /><span>Login บัญชีโบรกเกอร์</span></li>
      {:else}
        <li class={cn(STEP, 'text-muted-foreground')}><Icon name="log-in" size={16} /><span>Login บัญชีโบรกเกอร์ — กรอกระหว่างรอติดตั้งได้เลย</span></li>
      {/if}
    </ol>
    {#if err}<div class="grid gap-1.5"><p class="down m-0 text-sm">{err}</p><Button variant="outline" size="sm" onclick={install}><Icon name="refresh-cw" size={14} />ลองติดตั้งใหม่</Button></div>{/if}
    {#if known.length}
      <div class="grid gap-1.5"><small class="text-muted-foreground">บัญชีที่เคยใช้ (ไม่ต้องใส่รหัสผ่าน)</small>
        {#each known.slice(0, 3) as k (k.login + k.server)}
          <Button variant="outline" class="justify-start" disabled={!!switching} onclick={() => quick(k)}><Icon name="user" size={14} />#{k.login} · {k.server}{switching === String(k.login) ? ' — กำลังเข้า…' : ''}</Button>
        {/each}
        <small class="text-muted-foreground">หรือ login บัญชีอื่น:</small></div>
    {/if}
    <LoginForm compact />
  </div>
{/if}
