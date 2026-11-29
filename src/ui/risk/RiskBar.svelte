<script lang="ts">
  // Risk bar in the "ออเดอร์ของฉัน (MT5)" panel: today's loss vs the user's daily limit, open risk vs its limit,
  // trades today, loss streak, and the list of rules crossed. Per MT5 account when there are several.
  // Information only, per the rules the user set — nothing here places, changes or closes an order.
  import Icon from '../Icon.svelte';
  import { ui } from '../registry';
  import { fmtMoney } from '../../core/money';
  import type { RiskReport, RiskRules } from '../../core/risk-rules';

  let { risk }: { risk: { on: boolean; reports: RiskReport[]; rules: RiskRules; loaded: boolean } } = $props();
  const money = (x: number | null | undefined, cur: string) => fmtMoney(x, cur, { sign: false });
  const pct = (a: number, b: number | null) => (b && b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
  const lvl = (a: number, b: number | null) => (b == null ? '' : a >= b - 0.005 && a > 0 ? 'over' : a >= b * 0.8 && a > 0 ? 'near' : 'ok');
  const time = (t: number | null) => (t ? new Date(t * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '');
  const openSettings = () => ui.settings?.open('risk');
</script>

{#if !risk.on}
  <div class="risk-off muted" data-risk="off"><Icon name="shield" size={12} />ยังไม่ได้ตั้งกฎความเสี่ยงส่วนตัว · <button type="button" class="linkish" onclick={openSettings}>ตั้งกฎ</button></div>
{:else}
  {#each risk.reports as r (r.account ?? '')}
    {@const s = r.summary}
    {@const v = r.issues.filter((x) => x.level === 'violation').length}
    <div class="risk-bar" data-risk-account={r.account ?? ''} data-violations={v}>
      <div class="risk-h"><Icon name="shield" size={12} /><b>กฎความเสี่ยงของฉัน</b>{#if risk.reports.length > 1}<span class="risk-acc">บัญชี {r.account ?? '—'}</span>{/if}
        <span class="risk-state {v ? 'bad' : r.issues.length ? 'warn' : 'ok'}">{v ? `เกินกฎ ${v} ข้อ` : r.issues.length ? `เตือน ${r.issues.length}` : 'อยู่ในกฎ'}</span>
        <button type="button" class="linkish" title="แก้กฎความเสี่ยง" onclick={openSettings}>แก้กฎ</button></div>
      {#if r.dailyLossHit}
        <div class="risk-stop" data-risk-stop role="status"><Icon name="hourglass" size={14} /><div><b>ถึงขีดขาดทุนต่อวันตามกฎที่คุณตั้งไว้แล้ว</b><small>พักก่อนดีไหม — ข้อมูลเท่านั้น แอปไม่ได้ปิดหรือหยุดออเดอร์ให้</small></div></div>
      {/if}
      <div class="risk-meters">
        {#if s.dailyLimit != null}
          <div class="risk-m {lvl(s.dailyLoss, s.dailyLimit)}" data-m="daily" title={risk.rules.dailyLoss.floating ? 'ขาดทุนวันนี้ = ปิดแล้ว (ไม่รวมฝาก/ถอน) + ลอยตัว' : 'ขาดทุนที่ปิดแล้ววันนี้ (ไม่รวมฝาก/ถอน)'}>
            <span>ขาดทุนวันนี้</span><b>{money(s.dailyLoss, s.currency)} / {money(s.dailyLimit, s.currency)}</b><i style="--w:{pct(s.dailyLoss, s.dailyLimit)}%"></i></div>
        {/if}
        <div class="risk-m {lvl(s.openRisk, s.openRiskLimit)}" data-m="open" title="ถ้าทุกไม้ที่ตั้ง SL โดน SL พร้อมกัน (รวมออเดอร์รอ)">
          <span>ความเสี่ยงที่เปิดอยู่</span><b>{money(s.openRisk, s.currency)}{s.openRiskLimit != null ? ' / ' + money(s.openRiskLimit, s.currency) : ''}{s.openRiskPct != null ? ` (${s.openRiskPct.toFixed(1)}%)` : ''}</b>
          {#if s.openRiskLimit != null}<i style="--w:{pct(s.openRisk, s.openRiskLimit)}%"></i>{/if}</div>
        <div class="risk-m {s.tradesLimit != null ? (s.tradesToday > s.tradesLimit ? 'over' : s.tradesToday === s.tradesLimit ? 'near' : 'ok') : ''}" data-m="trades">
          <span>เทรดวันนี้</span><b>{risk.loaded ? s.tradesToday : '…'}{s.tradesLimit != null ? ' / ' + s.tradesLimit : ''} ไม้</b>
          {#if s.tradesLimit != null}<i style="--w:{pct(s.tradesToday, s.tradesLimit)}%"></i>{/if}</div>
        {#if s.perTradeLimit != null}<div class="risk-m" data-m="pertrade"><span>ต่อไม้ไม่เกิน</span><b>{money(s.perTradeLimit, s.currency)} ({risk.rules.perTrade.pct}%)</b></div>{/if}
        {#if risk.rules.coolDown.on}<div class="risk-m {r.coolingDown ? 'near' : ''}" data-m="streak"><span>ขาดทุนติดกัน</span><b>{s.lossStreak} / {risk.rules.coolDown.losses} ไม้{r.coolingDown ? ` · พักถึง ${time(s.coolUntil)}` : ''}</b></div>{/if}
      </div>
      {#if r.issues.length}
        <ul class="risk-issues">{#each r.issues as x (x.id)}<li class={x.level} data-rule={x.rule} data-id={x.id}><Icon name={x.level === 'violation' ? 'octagon-x' : 'triangle-alert'} size={12} />{x.msg}</li>{/each}</ul>
      {/if}
    </div>
  {/each}
{/if}
