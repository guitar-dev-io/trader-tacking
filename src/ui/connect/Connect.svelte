<script lang="ts">
  // Connect screen card (connect.ts decides when it shows and fills cnModel).
  import Icon from '../Icon.svelte';
  import { cnModel, type CnAction } from './connect';
  import { HAS_VCG, HAS_REMOTE } from '../../platform/flags';
  import HostPair from './HostPair.svelte';
  import MacConnect from '../mt5login/MacConnect.svelte';
  // Mac app: MT5 runs inside the app (Wine bottle + Python bridge) — install + broker login on this card
  const MAC_APP = typeof vcg !== 'undefined' && !!vcg.mt5BottleStatus && document.documentElement.classList.contains('os-darwin');
  let { act }: { act: (a: CnAction) => void } = $props();
  const m = $derived($cnModel);
  const MT5_STEPS = ['เปิด MT5 และ login บัญชีโบรกเกอร์', 'อนุญาต WebRequest ให้ 127.0.0.1', 'ติด EA PriceTrackerBridge บนกราฟ'];
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  const CARD = 'cn-card w-full max-w-[440px] rounded-2xl border bg-surface-2 px-5 pt-[22px] pb-4 shadow-[0_16px_48px_var(--shadow)] mobile:rounded-[14px] mobile:px-3.5 mobile:pt-[18px] mobile:pb-3 [&_h3]:mt-[18px] [&_h3]:mb-2.5 [&_h3]:text-lg';
  const LOGO = 'cn-logo flex items-center gap-1.5 text-base font-bold tracking-[.02em] text-muted-foreground [&_.ic]:m-0 [&_.ic]:text-primary';
  const PRIMARY = 'cn-primary inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-[#2962ff] p-[13px] text-[15.5px] font-bold text-white hover:bg-[#3a6cff] active:scale-[.99]';
  const LINK = 'cn-link inline-flex cursor-pointer items-center gap-1 px-1.5 py-1 text-base text-link hover:underline';
  const STEP = 'flex items-start gap-2.5 py-[7px] text-muted-foreground [&>b]:grid [&>b]:h-6 [&>b]:flex-[0_0_24px] [&>b]:place-items-center [&>b]:rounded-full [&>b]:border [&>b]:bg-surface [&>b]:text-sm [&>span]:flex [&>span]:flex-col [&>span]:gap-0.5 [&>span]:pt-0.5 [&_small]:text-sm [&_small]:text-muted-foreground';
  const src = (k: string) => cn('cn-src flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-xl border border-[var(--hover)] bg-surface-2 px-1.5 py-2.5 transition-colors hover:border-[var(--accent-line)] [&_b]:text-[13.5px] [&_small]:max-w-full [&_small]:truncate [&_small]:text-xs [&_small]:text-muted-foreground [&>i]:inline-flex [&>i]:not-italic [&>i]:text-primary', m?.source === k && 'on border-primary bg-[var(--info-bg)] shadow-[inset_0_0_0_1px_var(--accent)] [&>i]:text-inherit');
</script>

{#snippet choices()}
  <div class="cn-q mt-3.5 mb-2 text-sm text-muted-foreground">ดึงราคาจากไหน?</div><div class="cn-srcs flex gap-2">
    <button data-slot="button" class={src('demo')} data-src="demo" data-cn="demo" onclick={() => act('demo')}><i><Icon name="graduation-cap" size={22} bare /></i><b>Demo</b><small>ฝึก ไม่ต้อง login</small></button>{#if HAS_REMOTE && m?.remote}<button data-slot="button" class={src('host')} data-src="host" onclick={() => act('src:host')}><i><Icon name="monitor" size={22} bare /></i><b>คอม</b><small>MT5 บนคอม</small></button>{/if}{#if HAS_VCG}<button data-slot="button" class={src('vcg')} data-src="vcg" onclick={() => act('src:vcg')}><i><Icon name="globe" size={22} bare /></i><b>VCG</b><small>บัญชี VCG Markets</small></button>{/if}{#if m?.desktopMt5}<button data-slot="button" class={src('mt5')} data-src="mt5" onclick={() => act('src:mt5')}><i><Icon name="monitor" size={22} bare /></i><b>MT5</b><small>อ่านอย่างเดียว</small></button>{/if}</div>
{/snippet}
{#snippet status()}
  <div class={cn('cn-status mb-1.5 flex items-center gap-2 rounded-[10px] bg-surface-2 px-3 py-[9px] text-base text-foreground', m?.status.cls, m?.status.cls === 'wait' && 'bg-warn-bg text-warn-fg', m?.status.cls === 'bad' && 'bg-[var(--bad-bg)] text-bad-fg')}><span class={cn('cn-dot h-2 flex-[0_0_8px] rounded-full bg-muted-foreground', m?.status.cls === 'wait' && 'animate-[cnpulse_1.2s_infinite] bg-[#f5a623]', m?.status.cls === 'bad' && 'bg-down')}></span>{m?.status.text}</div>
{/snippet}
{#snippet foot()}
  <div class="cn-links mt-3 flex items-center justify-center gap-2 text-muted-foreground"><button data-slot="button" class="{LINK} m-0" data-cn="guide" onclick={() => act('guide')}><Icon name="book-open" size={14} />คู่มือเริ่มต้น</button><span>·</span><button data-slot="button" class="{LINK} m-0" data-cn="log" onclick={() => act('log')}>ดู Log</button></div>
  <p class="cn-ro mt-2 mb-0 text-center text-[10.5px] leading-normal text-muted-foreground"><Icon name="shield-check" size={14} />อ่านและแสดงราคาเป็นค่าเริ่มต้น · ส่งคำสั่งซื้อขายได้เมื่อคุณเปิดเองเท่านั้น · ไม่ใช่คำแนะนำการลงทุน</p>
{/snippet}
{#snippet li(i: number, t: string, sub: string)}
  <li class={cn(STEP, i < (m?.step ?? 1) ? 'done text-foreground [&>b]:border-[#26a69a] [&>b]:bg-[#26a69a] [&>b]:text-white' : i === m?.step && 'now text-[var(--strong)] [&>b]:border-[#2962ff] [&>b]:bg-[#2962ff] [&>b]:text-white [&>b]:shadow-[0_0_0_4px_#2962ff33]')}><b>{#if i < (m?.step ?? 1)}<Icon name="check" size={14} bare />{:else}{i + 1}{/if}</b><span>{t}{#if sub}<small>{sub}</small>{/if}</span></li>
{/snippet}

{#if m}
  {#if m.kind === 'host'}
    <div class={CARD}><div class={LOGO}><Icon name="chart-line" size={18} />Price Tracker</div>{@render choices()}
      <h3>ใช้บัญชี MT5 เดียวกับคอม</h3>{@render status()}
      {#if m.httpsBlocked && !m.host.paired}
        <p class="cn-p mt-0 mb-3 leading-[1.6] text-text-2" data-cn="https-note">หน้านี้เปิดผ่าน https จึงต่อคอมที่เป็น http ไม่ได้ (เบราว์เซอร์บล็อก) — สแกน QR จากแอปบนคอมแทน หรือใช้แอป Android</p>
      {:else}
        <HostPair info={m.host} />
      {/if}
      <p class="cn-safe mt-2.5 mb-3 rounded-lg bg-[var(--info-bg)] px-2.5 py-2 text-sm leading-[1.55] text-text-2"><Icon name="lock" size={14} />ข้อมูลเข้ารหัสตั้งแต่คอมถึงเครื่องนี้ · ไม่ต้องกรอกรหัสผ่านโบรกเกอร์ที่นี่ · ส่งออเดอร์จากมือถือได้เฉพาะเมื่อเปิดอนุญาตบนคอม และทุกออเดอร์ต้องกดยืนยัน</p>{@render foot()}</div>
  {:else if m.kind === 'web'}
    <div class={CARD}><div class={LOGO}><Icon name="chart-line" size={18} />Price Tracker</div><h3>เวอร์ชันเว็บใช้ข้อมูล Demo</h3>
      <p class="cn-p mt-0 mb-3.5 leading-[1.6] text-text-2">ราคาจริงจาก MT5 ใช้ได้ในแอปบนคอม (Mac / Windows) · VCG ใช้ได้ในแอป Android · บนเว็บฝึกได้ทุกอย่างด้วยข้อมูล Demo</p>
      <button data-slot="button" class={PRIMARY} data-cn="demo" onclick={() => act('demo')}>เริ่มใช้ Demo</button><button data-slot="button" class="{LINK} mx-auto mt-3 flex" data-cn="guide" onclick={() => act('guide')}><Icon name="book-open" size={14} />วิธีติดตั้งแอป Mac / Android</button></div>
  {:else if m.kind === 'mt5' && MAC_APP}
    <div class={CARD}><div class={LOGO}><Icon name="chart-line" size={18} />Price Tracker</div>{@render choices()}
      <h3>เชื่อมต่อบัญชีโบรกเกอร์ (MT5)</h3>
      <MacConnect />
      <button data-slot="button" class="{LINK} mx-auto mt-2 flex" data-cn="mt5guide" onclick={() => act('mt5guide')}><Icon name="book-open" size={14} />ใช้ MT5 ของ MetaQuotes ที่ติดตั้งเองแทน</button>
      {@render foot()}</div>
  {:else if m.kind === 'mt5'}
    <div class={CARD}><div class={LOGO}><Icon name="chart-line" size={18} />Price Tracker</div>{@render choices()}
      <h3>รอราคาจาก MT5</h3>
      {@render status()}
      <ol class="cn-steps mt-1.5 mb-3 list-none p-0">{#each MT5_STEPS as t, i (i)}<li class={STEP}><b>{i + 1}</b><span>{t}</span></li>{/each}</ol>
      <button data-slot="button" class={PRIMARY} data-cn="mt5guide" onclick={() => act('mt5guide')}>ตัวช่วยเชื่อมต่อ MT5</button>
      <p class="cn-safe mt-2.5 mb-3 rounded-lg bg-[var(--info-bg)] px-2.5 py-2 text-sm leading-[1.55] text-text-2"><Icon name="lock" size={14} />รหัสผ่านบัญชีกรอกใน MT5 เท่านั้น · EA ส่งออเดอร์ไม่ได้จนกว่าคุณจะเปิดเอง (ปิดไว้เป็นค่าเริ่มต้น) — ดูออเดอร์/โพซิชันของตัวเองได้</p>{@render foot()}</div>
  {:else if HAS_VCG}
    <div class={CARD}><div class={LOGO}><Icon name="chart-line" size={18} />Price Tracker</div>{@render choices()}
      <h3>เชื่อมต่อ VCG Markets</h3>{@render status()}
      <ol class="cn-steps mt-1.5 mb-3 list-none p-0">
        {@render li(0, 'เปิดหน้า VCG WebTrader', m.stage === 'starting' ? 'กำลังโหลด…' : '')}
        {@render li(1, 'เข้าสู่ระบบด้วยอีเมล + รหัสผ่าน', m.stage === 'login' ? (m.mobile ? 'ปุ่ม Google ใช้ในแอปไม่ได้ ใช้อีเมลแทน' : 'login ครั้งเดียว แอปจำไว้ให้') : '')}
        {@render li(2, 'รับราคาสด', m.stage === 'connecting' ? (m.slow ? 'นานกว่าปกติ' : 'ปกติใช้ไม่เกิน 10 วินาที') : '')}
      </ol>
      {#if !(m.stage === 'connecting' && !m.slow)}
        {#if m.slow || m.netBad}<button data-slot="button" class={PRIMARY} data-cn="retry" onclick={() => act('retry')}><Icon name="refresh-cw" size={16} />เชื่อมต่อใหม่</button>
        {:else}<button data-slot="button" class={PRIMARY} data-cn="login" onclick={() => act('login')}>{m.stage === 'connecting' ? 'เปิดหน้า VCG' : 'เข้าสู่ระบบ VCG'}</button>{/if}
      {/if}
      <p class="cn-safe mt-2.5 mb-3 rounded-lg bg-[var(--info-bg)] px-2.5 py-2 text-sm leading-[1.55] text-text-2"><Icon name="lock" size={14} />รหัสผ่านกรอกในหน้าของ VCG เอง แอปนี้ไม่เห็นและไม่เก็บรหัสผ่าน · {m.mobile ? 'login เสร็จหน้าจอจะปิดให้เอง' : 'login เสร็จปิดหน้าต่างนั้นได้เลย'}</p>
      <div class="cn-row flex gap-2 empty:hidden [&>button]:flex-1">{#if m.stage === 'connecting' && !m.slow}<Button variant="outline" size="lg" class="rounded-[10px]" data-cn="login" onclick={() => act('login')}>เปิดหน้า VCG</Button>{/if}{#if m.slow || m.netBad}<Button variant="outline" size="lg" class="rounded-[10px]" data-cn="login" onclick={() => act('login')}>เปิดหน้า VCG</Button>{:else}<Button variant="outline" size="lg" class="rounded-[10px]" data-cn="retry" onclick={() => act('retry')}><Icon name="refresh-cw" size={14} />เชื่อมต่อใหม่</Button>{/if}</div>
      {@render foot()}
      <div class="cn-diag mt-2 text-center text-[10.5px] break-all text-muted-foreground">{m.diag}</div>
    </div>
  {/if}
{/if}
