<script lang="ts">
  // Risk bar in the "ออเดอร์ของฉัน (MT5)" panel: today's loss vs the user's daily limit, open risk vs its limit,
  // trades today, loss streak, and the list of rules crossed. Per MT5 account when there are several.
  // Information only, per the rules the user set — nothing here places, changes or closes an order.
  // Tailwind + shadcn-svelte; the risk-* class names, data-* attributes and the issue <li> class (= its level only)
  // stay as the UI tests read them.
  import Icon from '../Icon.svelte';
  import { ui } from '../registry';
  import { fmtMoney } from '../../core/money';
  import type { RiskReport, RiskRules } from '../../core/risk-rules';
  import { cn } from '../../lib/utils';
  import { Badge } from '../../lib/components/ui/badge';
  import { Button } from '../../lib/components/ui/button';

  let { risk }: { risk: { on: boolean; reports: RiskReport[]; rules: RiskRules; loaded: boolean } } = $props();
  const money = (x: number | null | undefined, cur: string) => fmtMoney(x, cur, { sign: false });
  const pct = (a: number, b: number | null) => (b && b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
  const lvl = (a: number, b: number | null) => (b == null ? '' : a >= b - 0.005 && a > 0 ? 'over' : a >= b * 0.8 && a > 0 ? 'near' : 'ok');
  const time = (t: number | null) => (t ? new Date(t * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '');
  const openSettings = () => ui.settings?.open('risk');

  /** a meter: label, value (<b>, coloured by level), and a thin bar */
  const METER = 'risk-m flex min-w-0 flex-col text-2xs text-muted-foreground [&>b]:mt-px [&>b]:mb-0.5 [&>b]:truncate [&>b]:text-sm [&>b]:font-semibold [&>b]:tabular-nums [&>b]:text-foreground';
  const M_LVL: Record<string, string> = { near: '[&>b]:text-warn', over: '[&>b]:text-down' };
  const BAR: Record<string, string> = { near: 'bg-warn', over: 'bg-down' };
</script>

{#snippet bar(level: string, w: number)}
  <i class="relative block h-[5px] overflow-hidden rounded-full bg-muted-foreground/20"><span class="absolute inset-y-0 left-0 rounded-full {BAR[level] || 'bg-up'}" style="width:{w}%"></span></i>
{/snippet}

{#if !risk.on}
  <div class="risk-off mb-2 flex items-center gap-1 text-xs text-muted-foreground" data-risk="off"><Icon name="shield" size={12} />ยังไม่ได้ตั้งกฎความเสี่ยงส่วนตัว · <Button variant="link" size="xs" class="linkish h-auto px-0" onclick={openSettings}>ตั้งกฎ</Button></div>
{:else}
  {#each risk.reports as r (r.account ?? '')}
    {@const s = r.summary}
    {@const v = r.issues.filter((x) => x.level === 'violation').length}
    {@const lo = lvl(s.openRisk, s.openRiskLimit)}
    {@const lt = s.tradesLimit != null ? (s.tradesToday > s.tradesLimit ? 'over' : s.tradesToday === s.tradesLimit ? 'near' : 'ok') : ''}
    <div class={cn('risk-bar mb-2.5 rounded-xl border bg-muted px-2.5 py-2', v && 'border-down/55')} data-risk-account={r.account ?? ''} data-violations={v}>
      <div class="risk-h mb-2 flex items-center gap-1.5 border-b pb-1.5 text-muted-foreground">
        <Icon name="shield" size={12} /><b class="mr-auto text-sm font-semibold text-foreground">กฎความเสี่ยงของฉัน</b>{#if risk.reports.length > 1}<span class="risk-acc text-2xs">บัญชี {r.account ?? '—'}</span>{/if}
        <Badge variant={v ? 'down' : r.issues.length ? 'warn' : 'up'} class="risk-state {v ? 'bad' : r.issues.length ? 'warn' : 'ok'} font-semibold">{v ? `เกินกฎ ${v} ข้อ` : r.issues.length ? `เตือน ${r.issues.length}` : 'อยู่ในกฎ'}</Badge>
        <Button variant="outline" size="xs" class="linkish h-5 px-2 text-2xs" title="แก้กฎความเสี่ยง" onclick={openSettings}>แก้กฎ</Button></div>
      {#if r.dailyLossHit}
        <div class="risk-stop mb-2 flex items-start gap-2 rounded-lg bg-bad-bg px-2.5 py-2 text-bad-fg" data-risk-stop role="status"><Icon name="hourglass" size={14} /><div><b class="block text-sm">ถึงขีดขาดทุนต่อวันตามกฎที่คุณตั้งไว้แล้ว</b><small class="block text-2xs opacity-90">พักก่อนดีไหม — ข้อมูลเท่านั้น แอปไม่ได้ปิดหรือหยุดออเดอร์ให้</small></div></div>
      {/if}
      <div class="risk-meters grid grid-cols-2 gap-x-3.5 gap-y-2">
        {#if s.dailyLimit != null}
          {@const l = lvl(s.dailyLoss, s.dailyLimit)}
          <div class={cn(METER, l, M_LVL[l])} data-m="daily" title={risk.rules.dailyLoss.floating ? 'ขาดทุนวันนี้ = ปิดแล้ว (ไม่รวมฝาก/ถอน) + ลอยตัว' : 'ขาดทุนที่ปิดแล้ววันนี้ (ไม่รวมฝาก/ถอน)'}>
            <span>ขาดทุนวันนี้</span><b>{money(s.dailyLoss, s.currency)} / {money(s.dailyLimit, s.currency)}</b>{@render bar(l, pct(s.dailyLoss, s.dailyLimit))}</div>
        {/if}
        <div class={cn(METER, lo, M_LVL[lo])} data-m="open" title="ถ้าทุกไม้ที่ตั้ง SL โดน SL พร้อมกัน (รวมออเดอร์รอ)">
          <span>ความเสี่ยงที่เปิดอยู่</span><b>{money(s.openRisk, s.currency)}{s.openRiskLimit != null ? ' / ' + money(s.openRiskLimit, s.currency) : ''}{s.openRiskPct != null ? ` (${s.openRiskPct.toFixed(1)}%)` : ''}</b>
          {#if s.openRiskLimit != null}{@render bar(lo, pct(s.openRisk, s.openRiskLimit))}{/if}</div>
        <div class={cn(METER, lt, M_LVL[lt])} data-m="trades">
          <span>เทรดวันนี้</span><b>{risk.loaded ? s.tradesToday : '…'}{s.tradesLimit != null ? ' / ' + s.tradesLimit : ''} ไม้</b>
          {#if s.tradesLimit != null}{@render bar(lt, pct(s.tradesToday, s.tradesLimit))}{/if}</div>
        {#if s.perTradeLimit != null}<div class={METER} data-m="pertrade"><span>ต่อไม้ไม่เกิน</span><b>{money(s.perTradeLimit, s.currency)} ({risk.rules.perTrade.pct}%)</b></div>{/if}
        {#if risk.rules.coolDown.on}<div class={cn(METER, r.coolingDown && 'near', r.coolingDown && M_LVL.near)} data-m="streak"><span>ขาดทุนติดกัน</span><b>{s.lossStreak} / {risk.rules.coolDown.losses} ไม้{r.coolingDown ? ` · พักถึง ${time(s.coolUntil)}` : ''}</b></div>{/if}
      </div>
      {#if r.issues.length}
        <ul class="risk-issues m-0 mt-2 flex list-none flex-col gap-1 border-t p-0 pt-2 [&>li]:flex [&>li]:items-start [&>li]:gap-1.5 [&>li]:text-2xs [&>li]:leading-snug [&>li]:whitespace-normal [&>li>.ic]:mt-px [&>li>.ic]:flex-none [&>li.violation]:text-down [&>li.warning]:text-warn-fg">{#each r.issues as x (x.id)}<li class={x.level} data-rule={x.rule} data-id={x.id}><Icon name={x.level === 'violation' ? 'octagon-x' : 'triangle-alert'} size={12} />{x.msg}</li>{/each}</ul>
      {/if}
    </div>
  {/each}
{/if}
