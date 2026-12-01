<script lang="ts">
  // Smart-alerts manager (modal): presets for the open symbol/timeframe, the rule list (on/off, one-shot vs repeat,
  // cooldown, delete), delivery settings + quiet hours, and the history of fired alerts (click = jump the chart).
  // State: alertsUI in src/app/smart-alerts.ts. Nothing here trades.
  import Icon from '../Icon.svelte';
  import { alertsUI } from '../../app/smart-alerts';
  import type { AlertsApi, HistItem } from '../../app/smart-alerts';
  import type { AlertRule, RuleKind } from '../../core/alert-rules';
  import RuleEditor from './RuleEditor.svelte';
  let { api }: { api: AlertsApi } = $props();
  const v = $derived($alertsUI);
  let tab = $state<'rules' | 'hist' | 'cfg'>('rules');
  let anySym = $state(false);
  let price = $state('');
  let editing = $state<string | null>(null);
  let draft = $state<AlertRule | null>(null);
  let newKind = $state<RuleKind | ''>('');
  const KINDS = $derived(Object.keys(api.kindName) as RuleKind[]);
  /** a blank rule of the chosen kind, from the matching preset when there is one, opened in the editor */
  function custom() {
    if (!newKind) return;
    const p = api.presets.find((x) => x.make('*', '').kind === newKind);
    const r = p ? p.make(anySym ? '*' : v.symbol, v.tf) : { id: api.newId(), kind: newKind, symbol: v.symbol, enabled: true, once: true, cooldownMin: 0, created: Date.now(), dir: 'up' as const };
    editing = null; draft = r; newKind = '';
  }
  const when = (ms: number) => { const d = new Date(ms); return `${d.getDate()}/${d.getMonth() + 1} ${api.hhmm(ms)}`; };
  function addPrice() {
    const p = parseFloat(price.replace(',', '.'));
    if (!isFinite(p)) return;
    api.addPrice(p); price = '';
  }
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') api.close(); };
  const hist = (h: HistItem) => api.jump(h);
</script>

<svelte:window onkeydown={v.open ? onKey : undefined} />
{#if v.open}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="modal salerts-modal" onclick={(e) => { if (e.target === e.currentTarget) api.close(); }}>
    <div class="modal-box wide" role="dialog" aria-modal="true" aria-label="จัดการการแจ้งเตือน">
      <div class="modal-h"><span><Icon name="bell" /> การแจ้งเตือนอัจฉริยะ · {v.symbol} {v.tf}</span>
        <button class="x" aria-label="ปิด" onclick={api.close}><Icon name="x" /></button></div>
      <div class="sa-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'rules'} class:on={tab === 'rules'} onclick={() => (tab = 'rules')}><Icon name="list-checks" /> กฎ ({v.rules.length})</button>
        <button role="tab" aria-selected={tab === 'hist'} class:on={tab === 'hist'} onclick={() => (tab = 'hist')}><Icon name="clock" /> ประวัติ ({v.history.length})</button>
        <button role="tab" aria-selected={tab === 'cfg'} class:on={tab === 'cfg'} onclick={() => (tab = 'cfg')}><Icon name="settings" /> การส่ง &amp; ช่วงเงียบ</button>
      </div>

      {#if tab === 'rules'}
        <h4>เพิ่มจากชุดสำเร็จรูป <label class="sa-any"><input type="checkbox" bind:checked={anySym}> ทุก symbol</label></h4>
        <div class="sa-presets">
          {#each api.presets as p}
            <button class="sa-preset" data-preset={p.key} title={p.hint} onclick={() => api.addPreset(p.key, anySym ? '*' : v.symbol, v.tf)}><Icon name="plus" size={14} /> {p.label}</button>
          {/each}
        </div>
        <form class="row sa-price" onsubmit={(e) => { e.preventDefault(); addPrice(); }}>
          <label for="sa-price">ราคา</label><input id="sa-price" bind:value={price} inputmode="decimal" placeholder="เช่น 2650.5"><button>+ แจ้งเมื่อราคาแตะ</button>
        </form>
        <div class="row sa-custom"><label for="sa-kind">กฎแบบกำหนดเอง</label>
          <select id="sa-kind" bind:value={newKind}><option value="">— เลือกชนิด —</option>{#each KINDS as k}<option value={k}>{api.kindName[k]}</option>{/each}</select>
          <button type="button" disabled={!newKind} onclick={custom}><Icon name="plus" size={14} /> สร้าง</button></div>
        {#if draft}<div class="sa-edit-new"><RuleEditor {api} rule={draft} isNew done={() => (draft = null)} /></div>{/if}
        <div class="sa-newsopt" class:on={v.newsOn}>
          <label class="chk"><input type="checkbox" id="sa-news-on" checked={v.newsOn} onchange={(e) => api.setNewsOn(e.currentTarget.checked)}> {api.newsLabel()}</label>
          <p class="muted">ปิดไว้เป็นค่าเริ่มต้น · ข้อมูลปฏิทินเป็นของ {v.newsSource} ซึ่งมีเงื่อนไขการใช้งาน — เมื่อปิด กฎ "ก่อนข่าวแรง" จะไม่ทำงานและไม่แสดงเส้นข่าวบนกราฟ</p>
        </div>
        <p class="muted sa-note">กฎที่ใช้แท่งเทียน (โซน, BOS/CHoCH, กวาดสภาพคล่อง, แพทเทิร์น, RSI) ตรวจเฉพาะ symbol/timeframe ที่เปิดอยู่บนกราฟ · ราคา, สเปรด, เปิดตลาด และข่าว ตรวจได้ทุกเวลา</p>
        <h4>กฎที่ตั้งไว้</h4>
        {#if v.rules.length}
          <ul class="sa-rules">
            {#each v.rules as r (r.id)}
              <li class:off={!r.enabled} data-rule={r.id}>
                <label class="sa-sw" title="เปิด/ปิด"><input type="checkbox" checked={r.enabled} onchange={(e) => api.updateRule(r.id, { enabled: e.currentTarget.checked })} aria-label="เปิดใช้งาน"></label>
                <span class="sa-desc"><b>{api.kindName[r.kind]}</b> {api.describe(r)}{r.label ? ' · ' + r.label : ''}{r.kind === 'news' && !v.newsOn ? ' · (ต้องเปิดปฏิทินข่าวก่อน)' : ''}</span>
                <select value={r.once ? 'once' : 'repeat'} onchange={(e) => api.updateRule(r.id, { once: e.currentTarget.value === 'once' })} aria-label="ครั้งเดียวหรือซ้ำ">
                  <option value="repeat">ซ้ำได้</option><option value="once">ครั้งเดียว</option>
                </select>
                <label class="sa-cd" title="พักกี่นาทีก่อนแจ้งซ้ำ"><Icon name="timer" size={14} /><input type="number" min="0" max="1440" value={r.cooldownMin} onchange={(e) => api.updateRule(r.id, { cooldownMin: Math.max(0, +e.currentTarget.value || 0) })} aria-label="พัก (นาที)"> น.</label>
                <button class="sa-ed" aria-label="แก้ไขกฎ" aria-expanded={editing === r.id} onclick={() => { draft = null; editing = editing === r.id ? null : r.id; }}><Icon name="settings" size={14} bare /></button>
                <button class="sa-del" aria-label="ลบกฎ" onclick={() => api.removeRule(r.id)}><Icon name="trash-2" size={14} bare /></button>
              </li>
              {#if editing === r.id}<li class="sa-edit-li"><RuleEditor {api} rule={r} done={() => (editing = null)} /></li>{/if}
            {/each}
          </ul>
        {:else}<p class="muted">ยังไม่มีกฎ — เลือกจากชุดสำเร็จรูปด้านบน</p>{/if}

      {:else if tab === 'hist'}
        {#if v.history.length}
          <ul class="sa-hist">
            {#each v.history as h, i (h.time + h.ruleId + i)}
              <li><button class="sa-jump" title={h.barTime ? 'กดเพื่อเลื่อนกราฟไปที่แท่งนี้' : ''} onclick={() => hist(h)}>
                <span class="sa-t">{when(h.time)}</span>
                <span class="sa-k">{api.kindName[h.kind]}</span>
                <span class="sa-s">{h.symbol}{h.tf ? ' ' + h.tf : ''}</span>
                <span class="sa-r">{h.title} — {h.reason}{h.quiet ? ' · (ช่วงเงียบ)' : ''}</span>
              </button></li>
            {/each}
          </ul>
          <div class="row end"><button onclick={api.clearHistory}><Icon name="trash-2" size={14} /> ล้างประวัติ</button></div>
        {:else}<p class="muted">ยังไม่มีการแจ้งเตือนที่เกิดขึ้น</p>{/if}

      {:else}
        <h4>ช่องทางแจ้งเตือน</h4>
        <label class="chk"><input type="checkbox" checked={v.cfg.sound} onchange={(e) => api.setCfg({ sound: e.currentTarget.checked })}> เสียง</label>
        <label class="chk"><input type="checkbox" checked={v.cfg.os} onchange={(e) => { api.setCfg({ os: e.currentTarget.checked }); if (e.currentTarget.checked && typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission(); }}> แจ้งเตือนของระบบ (OS)</label>
        <label class="chk"><input type="checkbox" checked={v.cfg.push} onchange={(e) => api.setCfg({ push: e.currentTarget.checked })}> Telegram / Webhook (ตามที่ตั้งในการตั้งค่า → แจ้งเตือน)</label>
        <label class="chk"><input type="checkbox" checked={v.cfg.badge} onchange={(e) => api.setCfg({ badge: e.currentTarget.checked })}> ป้าย "ข่าวแรงใน X นาที" บนแถบหัว</label>
        <p class="muted">ข้อความในหน้าแอป (toast) และประวัติ จะแสดงเสมอ</p>
        <h4>ช่วงเงียบ (ไม่ส่งเสียง/OS/Telegram)</h4>
        <label class="chk"><input type="checkbox" checked={v.cfg.quiet.on} onchange={(e) => api.setCfg({ quiet: { ...v.cfg.quiet, on: e.currentTarget.checked } })}> เปิดช่วงเงียบ</label>
        <div class="row"><label for="sa-qf">ตั้งแต่</label><input id="sa-qf" type="time" value={v.cfg.quiet.from} onchange={(e) => api.setCfg({ quiet: { ...v.cfg.quiet, from: e.currentTarget.value } })}>
          <label for="sa-qt">ถึง</label><input id="sa-qt" type="time" value={v.cfg.quiet.to} onchange={(e) => api.setCfg({ quiet: { ...v.cfg.quiet, to: e.currentTarget.value } })}></div>
        <p class="muted">เวลาตามเครื่อง · การแจ้งเตือนเป็นข้อมูลประกอบการตัดสินใจเท่านั้น การแจ้งเตือนไม่ส่งคำสั่งซื้อขายให้เอง</p>
      {/if}
    </div>
  </div>
{/if}
