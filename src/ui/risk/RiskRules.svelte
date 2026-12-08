<script lang="ts">
  // การตั้งค่า → กฎความเสี่ยง: the user's own risk rules (src/core/risk-rules.ts). Saved locally as soon as they change.
  // They only drive warnings/information — the rules never place, change or close an order (orders are sent only by the user through the confirmation window, when trading is switched on).
  import { get } from 'svelte/store';
  import { riskRules, setRiskRules } from './risk-store';
  import { PRESETS, normalizeRules, anyOn } from '../../core/risk-rules';
  import type { RiskRules } from '../../core/risk-rules';

  let r: RiskRules = $state(normalizeRules(null));
  // outside changes (presets elsewhere, tests) are mirrored in; our own saves are not, so a half-typed number isn't reset
  let own = false;
  riskRules.subscribe((x) => { if (!own && JSON.stringify(x) !== JSON.stringify(r)) r = JSON.parse(JSON.stringify(x)); });
  const save = () => { own = true; try { setRiskRules(JSON.parse(JSON.stringify(r))); } finally { own = false; } };
  // any edit → normalized and saved locally (risk-store writes localStorage)
  $effect(() => { const j = JSON.stringify(r); if (j !== JSON.stringify(get(riskRules))) save(); });
  const preset = (id: string) => { const p = PRESETS.find((x) => x.id === id); if (p) { r = JSON.parse(JSON.stringify(p.rules)); save(); } };
  const allOff = () => { r = normalizeRules({ ...JSON.parse(JSON.stringify(r)), perTrade: { ...r.perTrade, on: false }, dailyLoss: { ...r.dailyLoss, on: false }, openRisk: { ...r.openRisk, on: false },
    perSymbol: { ...r.perSymbol, on: false }, tradesPerDay: { ...r.tradesPerDay, on: false }, coolDown: { ...r.coolDown, on: false } }); save(); };
  const active = $derived(PRESETS.find((p) => JSON.stringify(normalizeRules(p.rules)) === JSON.stringify(normalizeRules(r)))?.id || (anyOn(r) ? 'custom' : 'off'));
  import { Button } from '../../lib/components/ui/button';
</script>

<div class="risk-rules [&_.row]:flex-wrap [&_.row]:items-center [&_.row]:gap-1.5 [&_input[type=number]]:w-[72px] [&_.row>label]:w-[250px]! [&_.row>label]:max-w-full [&_.row>label]:shrink-0 [&_.row>label]:whitespace-normal [&_.row.sub>label]:w-auto! [&_.row>input[type=number]]:flex-[0_0_80px]!" data-risk-rules>
  <p class="muted">กฎส่วนตัวของคุณ ใช้เตือนและแสดงข้อมูลในแผง "ออเดอร์ของฉัน (MT5)" และเครื่องคำนวณ — <b>กฎนี้ใช้เตือนเท่านั้น ไม่ได้ส่ง/แก้/ปิดออเดอร์ให้เอง</b> · ปิดไว้ทั้งหมดเป็นค่าเริ่มต้น · บันทึกในเครื่องนี้ทันที</p>
  <div class="btns risk-presets flex flex-row flex-wrap gap-1.5 mobile:[&>*]:flex-auto">
    {#each PRESETS as p (p.id)}<Button variant={active === p.id ? 'default' : 'outline'} size="sm" class={active === p.id ? 'primary' : ''} data-risk-preset={p.id} onclick={() => preset(p.id)}>{p.name} <small class="ml-1 text-[10.5px] opacity-75">{p.desc}</small></Button>{/each}
    <Button variant={active === 'off' ? 'default' : 'outline'} size="sm" class={active === 'off' ? 'primary' : ''} data-risk-preset="off" onclick={allOff}>ปิดทั้งหมด</Button>
  </div>
  <p class="muted">ค่าแนะนำเป็นจุดเริ่มต้นเท่านั้น ปรับให้เข้ากับตัวคุณได้ทุกช่อง · ไม่ใช่คำแนะนำการลงทุน</p>

  <div class="row"><label class="chk"><input type="checkbox" data-rr="perTrade.on" bind:checked={r.perTrade.on}> ความเสี่ยงต่อไม้ไม่เกิน</label>
    <input type="number" data-rr="perTrade.pct" min="0.1" max="100" step="0.1" bind:value={r.perTrade.pct} disabled={!r.perTrade.on}><span class="muted">% ของ Balance (เงินที่ SL ของแต่ละไม้/ออเดอร์รอ)</span></div>

  <div class="row"><label class="chk"><input type="checkbox" data-rr="dailyLoss.on" bind:checked={r.dailyLoss.on}> ขาดทุนต่อวันไม่เกิน</label>
    <input type="number" data-rr="dailyLoss.value" min="0.1" step="0.1" bind:value={r.dailyLoss.value} disabled={!r.dailyLoss.on}>
    <select data-rr="dailyLoss.mode" bind:value={r.dailyLoss.mode} disabled={!r.dailyLoss.on}><option value="pct">% ของ Balance ต้นวัน</option><option value="amt">จำนวนเงิน (สกุลบัญชี)</option></select></div>
  <div class="row sub pl-[22px]"><label class="chk"><input type="checkbox" data-rr="dailyLoss.floating" bind:checked={r.dailyLoss.floating} disabled={!r.dailyLoss.on}> นับขาดทุนลอยตัวของไม้ที่เปิดอยู่ด้วย</label><span class="muted">ไม่รวมฝาก/ถอน · "วัน" = เที่ยงคืนตามเวลาเครื่อง</span></div>

  <div class="row"><label class="chk"><input type="checkbox" data-rr="openRisk.on" bind:checked={r.openRisk.on}> ความเสี่ยงรวมที่เปิดอยู่ไม่เกิน</label>
    <input type="number" data-rr="openRisk.pct" min="0.1" max="100" step="0.1" bind:value={r.openRisk.pct} disabled={!r.openRisk.on}><span class="muted">% ของ Balance (ถ้าทุกไม้โดน SL พร้อมกัน)</span></div>

  <div class="row"><label class="chk"><input type="checkbox" data-rr="perSymbol.on" bind:checked={r.perSymbol.on}> ไม้ที่เปิดพร้อมกันต่อ symbol ไม่เกิน</label>
    <input type="number" data-rr="perSymbol.max" min="1" step="1" bind:value={r.perSymbol.max} disabled={!r.perSymbol.on}><span class="muted">ไม้</span></div>

  <div class="row"><label class="chk"><input type="checkbox" data-rr="tradesPerDay.on" bind:checked={r.tradesPerDay.on}> จำนวนเทรดต่อวันไม่เกิน</label>
    <input type="number" data-rr="tradesPerDay.max" min="1" step="1" bind:value={r.tradesPerDay.max} disabled={!r.tradesPerDay.on}><span class="muted">ไม้ (นับไม้ที่เปิดวันนี้)</span></div>

  <div class="row"><label class="chk"><input type="checkbox" data-rr="coolDown.on" bind:checked={r.coolDown.on}> เตือนให้พักหลังขาดทุนติดกัน</label>
    <input type="number" data-rr="coolDown.losses" min="1" step="1" bind:value={r.coolDown.losses} disabled={!r.coolDown.on}><span class="muted">ไม้ → พัก</span>
    <input type="number" data-rr="coolDown.minutes" min="1" step="5" bind:value={r.coolDown.minutes} disabled={!r.coolDown.on}><span class="muted">นาที</span></div>

  <label class="chk"><input type="checkbox" data-rr="notify" bind:checked={r.notify}> แจ้งเตือนบนเดสก์ท็อปเมื่อเกินกฎ (ครั้งเดียวต่อเรื่องต่อวัน · เงียบในช่วง "ไม่รบกวน" ของแจ้งเตือนอัจฉริยะ)</label>
</div>
