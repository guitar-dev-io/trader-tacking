<script lang="ts">
  // Edit one smart-alert rule (src/core/alert-rules.ts AlertRule): symbol / timeframe, the kind's own parameters,
  // one-shot vs repeat and cooldown. Works on a draft; Save → api.updateRule (or api.addRule for a new rule).
  import type { AlertRule, SessionKey } from '../../core/alert-rules';
  import type { AlertsApi } from '../../app/smart-alerts';
  let { api, rule, isNew = false, done }: { api: AlertsApi; rule: AlertRule; isNew?: boolean; done: () => void } = $props();
  // svelte-ignore state_referenced_locally
  let d = $state<AlertRule>(JSON.parse(JSON.stringify(rule)));
  // svelte-ignore state_referenced_locally
  let mins = $state((rule.minutes || [15, 5]).join(', '));
  let err = $state('');
  const BAR = ['zone', 'structure', 'sweep', 'pattern', 'rsi'];
  const TFS = ['', '1m', '5m', '15m', '30m', '1H', '4H', '1D'];
  const SESS: [SessionKey, string][] = [['tokyo', 'Tokyo'], ['shanghai', 'Shanghai (จีน)'], ['london', 'London'], ['ny', 'New York']];
  const num = (v: string | number | undefined) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : NaN; };
  function save() {
    err = '';
    const r: AlertRule = { ...d, symbol: (d.symbol || '').trim().toUpperCase() || '*', cooldownMin: Math.max(0, Math.round(num(d.cooldownMin) || 0)) };
    if (r.kind === 'price') { r.price = num(r.price); if (!isFinite(r.price)) { err = 'ใส่ราคาเป็นตัวเลข'; return; } if (r.symbol === '*') { err = 'การแจ้งเตือนราคาต้องระบุ symbol'; return; } }
    if (r.kind === 'rsi') { r.level = num(r.level); r.period = Math.round(num(r.period) || 14); if (!(r.level > 0 && r.level < 100)) { err = 'ระดับ RSI ต้องอยู่ระหว่าง 1–99'; return; } if (r.period < 2 || r.period > 100) { err = 'คาบ RSI 2–100'; return; } }
    if (r.kind === 'spread') { r.mult = num(r.mult); if (!(r.mult >= 1.2)) { err = 'ตัวคูณ Spread อย่างน้อย 1.2'; return; } }
    if (r.kind === 'zone') r.minScore = Math.max(0, Math.min(5, Math.round(num(r.minScore) || 0)));
    if (r.kind === 'news') {
      const m = mins.split(/[ ,]+/).map((x) => Math.round(num(x))).filter((x) => x > 0 && x <= 240);
      if (!m.length) { err = 'ใส่จำนวนนาทีก่อนข่าว เช่น 15, 5'; return; }
      r.minutes = [...new Set(m)].sort((a, b) => b - a);
    }
    if (isNew) api.addRule(r); else api.updateRule(r.id, r);
    done();
  }
  import { Button } from '../../lib/components/ui/button';
  import { BOX } from './ui';
</script>

<form class="sa-edit {BOX}" novalidate data-edit={d.id} onsubmit={(e) => { e.preventDefault(); save(); }}>
  <div class="sa-edit-h mb-1.5 text-sm [&_b]:text-primary"><b>{api.kindName[d.kind]}</b> · {api.describe(d)}</div>
  <div class="sa-grid grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-2.5 gap-y-1.5 text-sm [&_input]:text-sm [&_select]:text-sm [&_label]:flex [&_label]:flex-col [&_label]:gap-0.5 [&_label]:text-muted-foreground [&_label.chk]:flex-row [&_label.chk]:items-center [&_label.chk]:gap-1.5 [&_label.chk]:text-foreground">
    {#if d.kind !== 'session' && d.kind !== 'news'}
      <label>Symbol <input name="symbol" bind:value={d.symbol} placeholder="* = ที่เปิดบนกราฟ"></label>
    {/if}
    {#if BAR.includes(d.kind)}
      <label>Timeframe <select name="tf" bind:value={d.tf}>{#each TFS as t}<option value={t}>{t || 'ทุก TF'}</option>{/each}</select></label>
    {/if}
    {#if d.kind === 'zone'}
      <label>ฝั่ง <select name="side" bind:value={d.side}><option value="buy">Buy (Demand)</option><option value="sell">Sell (Supply)</option><option value="any">ทั้งสองฝั่ง</option></select></label>
      <label>คะแนนขั้นต่ำ ★ <input name="minScore" type="number" min="0" max="5" bind:value={d.minScore}></label>
    {:else if d.kind === 'structure'}
      <label>เหตุการณ์ <select name="event" bind:value={d.event}><option value="CHoCH">CHoCH</option><option value="BOS">BOS</option><option value="any">ทั้งสอง</option></select></label>
      <label>ทิศ <select name="dir" bind:value={d.dir}><option value="any">ทั้งสอง</option><option value="up">ขาขึ้น</option><option value="down">ขาลง</option></select></label>
    {:else if d.kind === 'sweep'}
      <label>ฝั่ง <select name="side" bind:value={d.side}><option value="any">ทั้งสอง</option><option value="buy">กวาด low</option><option value="sell">กวาด high</option></select></label>
      <label class="chk"><input name="pd" type="checkbox" bind:checked={d.pd}> เฉพาะ PDH/PDL</label>
    {:else if d.kind === 'pattern'}
      <label class="chk"><input name="atZone" type="checkbox" bind:checked={d.atZone}> เฉพาะเมื่ออยู่ในโซนจุดเด้ง</label>
    {:else if d.kind === 'rsi'}
      <label>ทิศ <select name="dir" bind:value={d.dir}><option value="up">ขึ้นเหนือ</option><option value="down">ลงต่ำกว่า</option></select></label>
      <label>ระดับ <input name="level" type="number" min="1" max="99" bind:value={d.level}></label>
      <label>คาบ <input name="period" type="number" min="2" max="100" bind:value={d.period}></label>
    {:else if d.kind === 'session'}
      <label>ตลาด <select name="session" bind:value={d.session}>{#each SESS as [k, n]}<option value={k}>{n}</option>{/each}</select></label>
    {:else if d.kind === 'spread'}
      <label>มากกว่า × ปกติ <input name="mult" type="number" min="1.2" step="0.1" bind:value={d.mult}></label>
    {:else if d.kind === 'price'}
      <label>ทิศ <select name="dir" bind:value={d.dir}><option value="up">ขึ้นถึง (≥)</option><option value="down">ลงถึง (≤)</option></select></label>
      <label>ราคา <input name="price" inputmode="decimal" bind:value={d.price}></label>
    {:else if d.kind === 'news'}
      <label>ผลกระทบ <select name="impact" bind:value={d.impact}><option value="High">แรงเท่านั้น</option><option value="Medium">กลาง + แรง</option></select></label>
      <label>นาทีก่อนข่าว <input name="minutes" bind:value={mins} placeholder="15, 5"></label>
    {/if}
    <label>แจ้ง <select name="once" value={d.once ? 'once' : 'repeat'} onchange={(e) => (d.once = e.currentTarget.value === 'once')}><option value="repeat">ซ้ำได้</option><option value="once">ครั้งเดียว</option></select></label>
    <label>พักก่อนแจ้งซ้ำ (นาที) <input name="cooldownMin" type="number" min="0" max="1440" bind:value={d.cooldownMin}></label>
    <label class="sa-wide col-span-full">ชื่อ/โน้ต <input name="label" bind:value={d.label} placeholder="(ไม่บังคับ)"></label>
  </div>
  {#if err}<p class="sa-err mt-1.5 mb-0 text-sm text-down" role="alert">{err}</p>{/if}
  <div class="row end mt-2 gap-1.5"><Button variant="outline" size="sm" onclick={done}>ยกเลิก</Button><Button type="submit" size="sm" class="primary" data-a="save-rule">{isNew ? 'เพิ่มกฎ' : 'บันทึก'}</Button></div>
</form>
