<script lang="ts">
  // Setup guide: install the app, pick a price source, log in (MT5, + VCG on Android / web), add more MT5 accounts
  // (desktop) — with live checks (Phase 4).
  import { flushSync } from 'svelte';
  import Icon from '../Icon.svelte';
  import LegalLinks from '../legal/LegalLinks.svelte';
  import { S } from '../../state';
  import { connStatus } from '../../app/app-data';
  import { makePaths, type PathKey, type SetupCtx } from './content';
  import { isWin } from '../os';
  import { HAS_VCG } from '../../platform/flags';

  let { onact, onclose }: { onact: (a: string) => void; onclose: (done: boolean) => void } = $props();

  const isMobile = () => document.body.classList.contains('mobile') || !((window as any).vcg?.capabilities?.mt5);
  let path = $state<'start' | PathKey>('start');
  let step = $state(0);
  let tick = $state(0);
  const hasAcc = () => !!((window as any).vcg?.capabilities?.accounts);
  const ctx: SetupCtx = $state({ mobile: isMobile(), win: isWin(), busy: false, lastRun: null, accounts: hasAcc() });
  const P = $derived.by(() => { void ctx.busy; void ctx.lastRun; return makePaths(ctx); });

  export function go(p: string, s = 0) { ctx.lastRun = null; path = (p in P ? p : 'start') as typeof path; step = s; ctx.mobile = isMobile(); ctx.win = isWin(); tick++; flushSync(); }
  export function setRun(busy: boolean, lastRun?: SetupCtx['lastRun']) { ctx.busy = busy; if (lastRun !== undefined) ctx.lastRun = lastRun; flushSync(); }
  export function refresh() { tick++; }

  const st = () => { void tick; return connStatus || {}; };
  const live = {
    vcg: () => { const s = st(); return s.connected && S.source === 'vcg' ? { ok: true, t: 'ราคาจาก VCG เข้าแล้ว' } : s.loggedIn ? { ok: false, t: 'login แล้ว กำลังรอราคา…' } : { ok: false, t: 'ยังไม่ได้ login' }; },
    mt5: () => {
      const m = st().mt5 || {};
      const L: any[] = st().accounts || [], on = L.filter((a) => a.connected).length;
      const many = L.length > 1 ? ` · ${on}/${L.length} บัญชีเชื่อมต่อ` : '';
      if (!m.connected) return { ok: false, t: S.source === 'mt5' ? 'รอ EA ใน MT5 เชื่อมต่อ (พอร์ต ' + (m.port || 7788) + ')' + many : 'ยังไม่ได้เลือก MT5 เป็นแหล่งราคา' };
      return { ok: true, t: 'เชื่อมต่อแล้ว: ' + (m.broker || 'MT5') + (m.server ? ' (' + m.server + ')' : '') + ' · ' + (m.symbols || []).length + ' symbol' + many };
    },
  };
  const cur = $derived.by(() => { void tick; return S.source === 'mt5' ? live.mt5() : HAS_VCG && S.source === 'vcg' ? live.vcg() : { ok: false, t: 'ใช้ข้อมูล Demo' }; });
  const version = $derived.by(() => { void tick; return st().version as string | undefined; });
  const sp = $derived(path === 'start' ? null : P[path] || null);
  const cs = $derived(sp ? sp.steps[step] : null);
  const chk = $derived.by(() => { void tick; return cs && cs.check ? live[cs.check]() : null; });

  function pick(p: PathKey) { path = p; step = p === 'install' ? (document.body.classList.contains('mobile') ? 2 : isWin() ? 1 : 0) : 0; ctx.lastRun = null; flushSync(); }
  function back() { if (step) step--; else path = 'start'; flushSync(); }
  function next() { step++; flushSync(); }
  function to(i: number) { step = i; flushSync(); }
  function bodyClick(e: MouseEvent) { const b = (e.target as HTMLElement).closest('[data-act]') as HTMLButtonElement | null; if (b && !b.disabled) onact(b.dataset.act!); }
  const CARDS: [PathKey, string, string, string][] = [
    ['demo', 'graduation-cap', 'ฝึก / เรียน (Demo)', 'ไม่ต้องสมัคร ไม่ต้อง login · เริ่มได้ทันที'],
    ...(HAS_VCG ? [['vcg', 'globe', 'VCG Markets', 'login ด้วยอีเมล + รหัสผ่านของ VCG · ใช้ได้ในแอป Android'] as [PathKey, string, string, string]] : []),
  ];
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  const CARD = 'su-card my-2 flex w-full cursor-pointer items-center gap-3 rounded-[10px] border bg-surface-2 px-3.5 py-3 text-left enabled:hover:border-primary disabled:cursor-default disabled:opacity-50 [&>i]:inline-flex [&>i]:w-8 [&>i]:justify-center [&>i]:not-italic [&>i]:text-primary [&_b]:block [&_small]:block [&_small]:text-sm [&_small]:text-muted-foreground';
  const NOW = 'su-now my-2.5 flex items-center gap-2 rounded-lg bg-warn-bg px-3 py-2 text-base text-warn-fg [&_.ic]:m-0';
  const OK = 'ok bg-ok-bg text-ok-fg';
  const NAV = 'rounded-lg px-4 mobile:flex-1';
</script>

<div class="su-card-wrap relative max-h-[calc(100vh-32px)] w-full max-w-[560px] overflow-auto rounded-[14px] border bg-surface-2 px-5 pt-5 pb-4 leading-[1.55] shadow-[0_10px_40px_var(--shadow)] mobile:flex mobile:h-full mobile:max-h-none mobile:max-w-none mobile:flex-col mobile:rounded-none mobile:border-0 mobile:px-4 mobile:pt-[calc(16px+env(safe-area-inset-top))] mobile:pb-[calc(16px+env(safe-area-inset-bottom))] [&_h2]:mt-0 [&_h2]:mr-[30px] [&_h2]:mb-1 [&_h2]:text-[19px] mobile:[&_h2]:text-[17px] [&_h3]:mt-3.5 [&_h3]:mb-1.5 [&_h3]:text-base">
  <Button variant="outline" size="icon" class="su-x absolute top-3 right-3 rounded-full" data-nav="close" aria-label="ปิด" onclick={() => onclose(true)}><Icon name="x" size={18} bare /></Button>
  {#if path === 'start'}
    <h2>เริ่มต้นใช้งาน Price Tracker</h2>
    <p class="muted">เลือกว่าจะเอาราคามาจากไหน · เปลี่ยนทีหลังได้เสมอ</p>
    <div class={cn(NOW, cur.ok && OK)}>สถานะตอนนี้: {cur.t}{version ? ' · v' + version : ''}</div>
    {#each CARDS as [p, icon, t, sub] (p)}
      <button data-slot="button" class={CARD} data-path={p} onclick={() => pick(p)}><i><Icon name={icon} size={24} bare /></i><span><b>{t}</b><small>{sub}</small></span></button>
    {/each}
    <button data-slot="button" class={CARD} data-path="mt5" disabled={ctx.mobile} onclick={() => pick('mt5')}><i><Icon name="monitor" size={24} bare /></i><span><b>MT5 โบรกเกอร์ของฉัน</b><small>{ctx.mobile ? 'ใช้ได้เฉพาะแอปบนคอม (Mac/Windows)' : 'โบรกเกอร์ไหนก็ได้ที่มี MT5 — login เซิร์ฟเวอร์ของโบรกเกอร์คุณใน MT5 · EA อ่านอย่างเดียว ส่งออเดอร์ไม่ได้'}</small></span></button>
    {#if ctx.accounts && !ctx.mobile}<button data-slot="button" class={CARD} data-path="accounts" onclick={() => pick('accounts')}><i><Icon name="plus" size={24} bare /></i><span><b>เพิ่มบัญชี MT5</b><small>ดูหลายบัญชีพร้อมกัน — แอปสร้าง MT5 ตัวใหม่ให้ แล้วคุณ login เอง</small></span></button>{/if}
    <div class="su-sec mt-4 mb-0.5 text-sm tracking-[.04em] text-muted-foreground uppercase">ยังไม่ได้ติดตั้ง หรืออยากอัปเดต?</div>
    <button data-slot="button" class={CARD} data-path="install" onclick={() => pick('install')}><i><Icon name="download" size={24} bare /></i><span><b>วิธีติดตั้งแอป</b><small>Mac (zip) และ Android (apk) · แก้ปัญหาเปิดครั้งแรกไม่ได้</small></span></button>
    <p class="su-ro mt-3.5 mb-0 rounded-lg bg-[var(--tint)] px-3 py-2 text-sm leading-[1.55] text-text-2"><Icon name="shield-check" size={15} />แอปนี้<b>อ่านและแสดงราคาเป็นค่าเริ่มต้น</b> ส่งคำสั่งซื้อขายได้เมื่อคุณเปิดเองเท่านั้น · ผลวิเคราะห์มีไว้เพื่อการเรียนรู้ ไม่ใช่คำแนะนำการลงทุน · ไม่เก็บข้อมูลของคุณ — <LegalLinks privacyLabel="ความเป็นส่วนตัว" termsLabel="ข้อกำหนด" /></p>
  {:else if sp && cs}
    {@const n = sp.steps.length}
    <h2>{sp.title}</h2>
    {#if n > 1}
      <div class="su-dots mt-3 mb-1 flex items-center [&>i]:h-0.5 [&>i]:flex-1 [&>i]:bg-[var(--line)]">
        {#each sp.steps as x, i (i)}{#if i}<i></i>{/if}<button data-slot="button" class={cn('inline-flex size-7 cursor-pointer items-center justify-center rounded-full border text-sm', i < step ? 'done border-up bg-ok-bg text-up' : i === step ? 'now border-primary bg-primary text-white' : 'bg-surface')} data-step={i} title={x.h} onclick={() => to(i)}>{#if i < step}<Icon name="check" size={14} bare />{:else}{i + 1}{/if}</button>{/each}
      </div>
    {/if}
    <h3>{n > 1 ? `ขั้นที่ ${step + 1}: ` : ''}{cs.h}</h3>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="su-body mobile:flex-1 [&_ol]:my-1.5 [&_ol]:pl-[22px] [&_ul]:my-1.5 [&_ul]:pl-[22px] [&_li]:my-1.5 [&_a]:text-link [&_kbd]:inline-block [&_kbd]:rounded [&_kbd]:border [&_kbd]:border-b-2 [&_kbd]:bg-surface [&_kbd]:px-1.5 [&_kbd]:text-[12px] [&_code]:rounded [&_code]:bg-surface [&_code]:px-1.5 [&_code]:py-px [&_code]:select-all [&_details]:mt-2.5 [&_summary]:cursor-pointer [&_summary]:text-muted-foreground [&_.su-safe]:rounded-lg [&_.su-safe]:bg-info-bg [&_.su-safe]:px-3 [&_.su-safe]:py-2 [&_.su-safe]:text-[13px] [&_.su-note]:rounded-lg [&_.su-note]:border [&_.su-note]:border-[rgba(245,166,35,.4)] [&_.su-note]:bg-[rgba(245,166,35,.12)] [&_.su-note]:px-3 [&_.su-note]:py-2 [&_.su-note]:text-[13px] [&_.su-primary]:mt-3 [&_.su-primary]:mb-1 [&_.su-primary]:flex [&_.su-primary]:w-full [&_.su-primary]:cursor-pointer [&_.su-primary]:items-center [&_.su-primary]:justify-center [&_.su-primary]:rounded-[10px] [&_.su-primary]:border-0 [&_.su-primary]:bg-primary [&_.su-primary]:p-3 [&_.su-primary]:text-[15px] [&_.su-primary]:font-bold [&_.su-primary]:text-white [&_.su-primary:hover]:bg-primary [&_.su-primary:disabled]:opacity-60 [&_.su-secondary]:mt-1.5 [&_.su-secondary]:mb-1 [&_.su-secondary]:flex [&_.su-secondary]:w-full [&_.su-secondary]:cursor-pointer [&_.su-secondary]:items-center [&_.su-secondary]:justify-center [&_.su-secondary]:gap-2 [&_.su-secondary]:rounded-[10px] [&_.su-secondary]:p-[11px] [&_.su-secondary]:text-[14px] [&_.su-run]:list-none [&_.su-run]:p-0 [&_.su-run]:text-[13px] [&_.su-run_li]:flex [&_.su-run_li]:items-center [&_.su-run_li]:gap-1.5 [&_.su-run_.ok]:text-up [&_.su-run_.bad]:text-bad-fg [&_.su-tag]:inline-block [&_.su-tag]:rounded-full [&_.su-tag]:border [&_.su-tag]:border-[var(--accent-line)] [&_.su-tag]:bg-info-bg [&_.su-tag]:px-[7px] [&_.su-tag]:align-[1px] [&_.su-tag]:text-[11px] [&_.su-tag]:text-link" onclick={bodyClick}>{@html cs.body()}</div>
    {#if chk}<div class={cn(NOW, chk.ok && OK)}><Icon name={chk.ok ? 'circle-check' : 'hourglass'} size={16} />{chk.t}</div>{/if}
    <div class="su-nav mt-3.5 flex justify-between gap-2 mobile:sticky mobile:bottom-0 mobile:bg-[linear-gradient(transparent,var(--surface-2)_30%)] mobile:pt-3.5"><Button variant="outline" size="lg" class={NAV} data-nav="back" onclick={back}>‹ {step ? 'ย้อนกลับ' : 'เลือกใหม่'}</Button>
      {#if step < n - 1}<Button size="lg" class={cn(NAV, 'su-next gap-1')} data-nav="next" onclick={next}>ถัดไป ›</Button>
      {:else if path !== 'demo'}<Button size="lg" class={cn(NAV, 'su-next gap-1')} data-nav="done" onclick={() => onclose(true)}>เสร็จแล้ว <Icon name="check" size={15} bare /></Button>{/if}</div>
  {/if}
</div>
