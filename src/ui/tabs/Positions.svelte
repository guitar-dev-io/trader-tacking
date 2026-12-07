<script lang="ts">
  // "ออเดอร์ของฉัน (MT5)" panel in the ราคา tab — the user's MT5 account, positions, pending orders and (optionally)
  // deal history. Read-only by default. When the user turned trading on (Settings → การเชื่อมต่อ) each row gets a
  // checkbox and a bulk bar closes / sets SL+TP for the ticked rows; those buttons only open the confirmation window
  // (app/trading.ts), nothing is sent from here. positions.ts owns the data and pushes a snapshot into `posView`.
  import Icon from '../Icon.svelte';
  import { posView } from './positions-view';
  import { conn } from '../../state';
  import { fmtMoney, creditOf, realEquity, usdEquivalent, fmtPct, signCls } from '../../core/money';
  import RiskBar from '../risk/RiskBar.svelte';
  import { ui } from '../registry';
  import { tradeCfg, tradeSel } from '../trade/trade-store';

  let { onRow, onOpt, onAcc }: { onRow: (sym: string) => void; onOpt: (k: 'onChart' | 'hist' | 'days', v: boolean | number) => void; onAcc?: (id: string) => void } = $props();
  const ORD: Record<string, string> = { buy_limit: 'Buy Limit', sell_limit: 'Sell Limit', buy_stop: 'Buy Stop', sell_stop: 'Sell Stop', buy_stop_limit: 'Buy Stop Limit', sell_stop_limit: 'Sell Stop Limit' };
  const cls = signCls;
  const when = (t: number) => new Date(t * 1000).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const v = $derived($posView);
  // trading UI: only while the main process says trading is on for the shown account
  const tOn = $derived(!!$tradeCfg && $tradeCfg.enabled && !!v.trade);
  const sel = $derived(new Set($tradeSel));
  const allT = $derived(v.data ? [...v.data.positions.map((p: any) => p.ticket), ...v.data.orders.map((o: any) => o.ticket)] : []);
  const syms = $derived(v.data ? [...new Set([...v.data.positions, ...v.data.orders].map((x: any) => x.s))] as string[] : []);
  let bsl = $state(''), btp = $state(''), bmode: 'abs' | 'pts' = $state('abs');
  const flip = (t: number) => tradeSel.update((l) => (l.includes(t) ? l.filter((x) => x !== t) : [...l, t]));
  const pickSym = (sym: string) => { if (sym) tradeSel.set([...v.data.positions, ...v.data.orders].filter((x: any) => x.s === sym).map((x: any) => x.ticket)); };
  /** state badge: read-only until trading is on; then DEMO / LIVE of the shown account */
  const mode = $derived(!tOn ? { k: 'ro', t: 'อ่านอย่างเดียว', tip: $tradeCfg && !$tradeCfg.enabled ? 'การส่งออเดอร์ปิดอยู่ — เปิดได้ที่ ตั้งค่า → การเชื่อมต่อ' : 'แอปนี้อ่านอย่างเดียว ส่ง/แก้/ปิดออเดอร์ไม่ได้' }
    : v.trade!.demo ? { k: 'demo', t: 'ส่งออเดอร์ได้: DEMO', tip: 'บัญชีทดลอง — ทุกคำสั่งต้องยืนยันก่อนส่ง' }
    : $tradeCfg!.live ? { k: 'live', t: 'ส่งออเดอร์ได้: LIVE', tip: 'บัญชีจริง — ต้องพิมพ์ LIVE ยืนยันทุกครั้ง' }
    : { k: 'locked', t: 'บัญชีจริง: ล็อก', tip: 'บัญชีนี้เป็นบัญชีจริง ยังไม่ได้อนุญาตในตั้งค่า' });
  const C = $derived((v.m && v.m.cur) || (v.data && v.data.acct && v.data.acct.currency) || 'USD');
  const money = (x: number | null | undefined, sign = true) => fmtMoney(x, C, { sign });
  const eq = (x: number | null | undefined, sign = true) => usdEquivalent(x, C, { sign });
  const row = (t: number) => (v.m ? v.m.rows.find((r: any) => r.ticket === t) : null);
  /** badge for a position/order that crosses one of the user's own risk rules (title = the rule messages) */
  const RK_TXT: Record<string, string> = { violation: 'เกินกฎ', warning: 'ใกล้กฎ' };
  const CR_TIP = 'เครดิต/โบนัสจากโบรกเกอร์ — ใช้เป็นเงินเทรดได้ แต่ถอนไม่ได้ · รวมอยู่ใน Equity ไม่รวมใน Balance · % ความเสี่ยงคิดจาก Balance';
  const FL_TIP = 'กำไร/ขาดทุนลอยตัวตาม MT5 = profit + swap (ค่าคอมมิชชันตอนเปิดไม้ถูกหักไปจาก Balance แล้ว)';
  const a = $derived((v.data && v.data.acct) || {});
  const hist = $derived.by(() => {
    if (!v.deals) return null;
    const closed = v.deals.filter((x: any) => x.entry === 'out' || x.entry === 'inout' || x.entry === 'outby');
    const net = closed.reduce((s: number, x: any) => s + x.profit + x.commission + x.swap, 0) + v.deals.filter((x: any) => x.entry === 'in').reduce((s: number, x: any) => s + x.commission, 0);
    const win = closed.filter((x: any) => x.profit + x.commission + x.swap > 0).length;
    return { closed, net, wr: closed.length ? Math.round((win / closed.length) * 100) : 0, days: byDay(v.deals, closed) };
  });
  /** closed deals grouped by local calendar day, newest day first; a day's net also takes the entry commissions paid that day
   *  (same rule as the total above, so the day nets add up to it) */
  const dayKey = (t: number) => { const d = new Date(t * 1000); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  function byDay(all: any[], closed: any[]) {
    const m = new Map<number, { key: number; t: number; rows: any[]; net: number; win: number }>();
    const get = (t: number) => { const k = dayKey(t); let g = m.get(k); if (!g) m.set(k, (g = { key: k, t, rows: [], net: 0, win: 0 })); return g; };
    for (const x of closed) { const g = get(x.time), n = x.profit + x.commission + x.swap; g.rows.push(x); g.net += n; if (n > 0) g.win++; }
    for (const x of all) if (x.entry === 'in' && x.commission) get(x.time).net += x.commission;
    return [...m.values()].sort((a, b) => b.key - a.key).map((g) => ({ ...g, rows: g.rows.slice().reverse(), wr: g.rows.length ? Math.round((g.win / g.rows.length) * 100) : 0 }));
  }
  const dayName = (t: number) => {
    const k = dayKey(t), now = Date.now() / 1000;
    if (k === dayKey(now)) return 'วันนี้';
    if (k === dayKey(now - 86400)) return 'เมื่อวาน';
    return new Date(t * 1000).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const hhmm = (t: number) => new Date(t * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  /** which days are open: the newest day starts open, the others closed; the user's clicks win */
  let dayOpen: Record<number, boolean> = $state({});
  const isOpen = (k: number, i: number) => dayOpen[k] ?? i === 0;
</script>

<div class="pos-h"><Icon name="wallet" size={15} /><b>ออเดอร์ของฉัน (MT5)</b><span class="pos-ro" data-mode={mode.k} title={mode.tip}><Icon name={mode.k === 'ro' || mode.k === 'locked' ? 'lock' : 'lock-open'} size={11} />{mode.t}</span>{#if v.data}<span class="pos-acc {a.demo ? 'demo' : 'real'}">{a.demo ? 'DEMO' : 'REAL'}</span>{/if}</div>
{#if v.acc}<div class="pos-accsel"><label>บัญชี <select data-o="acc" value={v.acc.sel} onchange={(e) => onAcc && onAcc((e.currentTarget as HTMLSelectElement).value)}>
  <option value="">อัตโนมัติ (บัญชีหลัก)</option><option value="all">ทุกบัญชีรวมกัน</option>{#each v.acc.list as x (x.id)}<option value={x.id}>{x.label}</option>{/each}</select></label></div>{/if}
{#if v.acc && v.acc.all}{@const A = v.acc.all}
  <div class="pos-all" data-view="all">
    <table class="pos-t pos-accs"><thead><tr><th>บัญชี</th><th>Balance</th><th>Equity</th><th>ลอยตัว</th><th>ไม้</th></tr></thead><tbody>
      {#each A.rows as r (r.id)}<tr data-acc={r.id}><td>{r.label}{#if r.credit}<small title={CR_TIP}>เครดิต/โบนัส {fmtMoney(r.credit, r.currency, { sign: false })}</small>{/if}</td>{#if r.has}<td>{fmtMoney(r.balance, r.currency, { sign: false })}</td><td>{fmtMoney(r.equity, r.currency, { sign: false })}</td><td class={cls(r.floating)}>{fmtMoney(r.floating, r.currency)}</td><td>{r.positions}</td>{:else}<td colspan="4" class="muted">ยังไม่มีข้อมูลจาก EA</td>{/if}</tr>{/each}
    </tbody></table>
    <div class="pos-tot" title="บัญชีเซ็นต์ (USC) แปลงเป็น USD (100 USC = 1 USD) · สกุลอื่นแยกบรรทัด ไม่แปลงอัตราแลกเปลี่ยน">
      {#each A.totals as t (t.currency)}<div data-cur={t.currency}><b>รวม {t.currency}</b> · Balance {fmtMoney(t.balance, t.currency, { sign: false })} · Equity {fmtMoney(t.equity, t.currency, { sign: false })}{#if t.credit} (รวมเครดิต/โบนัส {fmtMoney(t.credit, t.currency, { sign: false })}){/if} · ลอยตัว <span class={cls(t.floating)}>{fmtMoney(t.floating, t.currency)}</span><small> · {t.accounts} บัญชี{t.fromCent ? ` (รวม USC ${t.fromCent} บัญชี แปลงเป็น USD)` : ''}</small></div>{/each}
      {#if A.totals.length > 1}<small class="muted">สกุลเงินต่างกันแสดงแยกกัน — แอปไม่เดาอัตราแลกเปลี่ยน</small>{/if}
    </div>
    {#if A.positions.length}<table class="pos-t"><tbody>{#each A.positions as p (p.acc + ':' + p.ticket)}<tr data-s={p.s} data-acc={p.acc} class={v.same(p.s) ? 'cur' : ''} onclick={() => onRow(p.s)}><td>{p.s}<small>{p.accName}</small></td><td class={p.side === 'buy' ? 'up' : 'down'}>{p.side === 'buy' ? 'Buy' : 'Sell'} {p.vol}</td><td>{p.open}<small>→ {p.price}</small></td><td class={cls(p.profit + p.swap)}>{fmtMoney(p.profit + p.swap, p.cur)}</td></tr>{/each}</tbody></table>{:else}<p class="muted pos-empty">ไม่มีออเดอร์เปิดอยู่ในทุกบัญชี</p>{/if}
  </div>
{:else}
{#if !v.data}
  {@const why = !v.mt5.connected ? 'off' : v.mt5.eaVersion && v.mt5.eaVersion < 2 ? 'old' : 'wait'}
  <div class="pos-nodata" data-why={why} role="status">
    <Icon name={why === 'wait' ? 'hourglass' : 'plug'} size={18} />
    <div><b>ยังไม่มีข้อมูลบัญชีจาก MT5</b>
      <p>{why === 'off' ? 'EA ใน MT5 ยังไม่ได้เชื่อมต่อ — เปิด MT5 แล้วลาก EA PriceTrackerBridge ลงกราฟ (หรือกด "เปิด MT5 พร้อม EA" ในคู่มือ)' : why === 'old' ? 'EA ใน MT5 เป็นรุ่นเก่า — กด "เปิด MT5 พร้อม EA" ในคู่มือ หรือติดตั้ง EA ใหม่ เพื่อดูออเดอร์ของคุณ' : 'เชื่อมต่อ EA แล้ว กำลังอ่านข้อมูลบัญชี…'}</p>
      <small>Balance, Equity, กำไร/ขาดทุน และเงินที่ SL/TP จะแสดงเมื่อ EA ส่งข้อมูลบัญชีมา (ตอนนี้ไม่ใช่ 0 แต่ยังไม่รู้)</small></div>
  </div>
{:else}
  {@const t = v.m && v.m.t}
  {@const cr = creditOf(a)}
  {@const fl = t ? t.floating : (a.equity || 0) - (a.balance || 0) - cr}
  {#if $conn.mt5 && $conn.mt5.connected === false}<div class="pos-stale" role="status" data-stale="1" title="ตัวเลขเงิน ความเสี่ยง และการแจ้งเตือนใช้ข้อมูลล่าสุดจาก MT5 เท่านั้น — ไม่ใช้ราคาอ้างอิง"><Icon name="triangle-alert" size={13} /> ข้อมูลล่าสุดจาก MT5 (ค้าง) — MT5 ไม่ได้เชื่อมต่อ</div>{/if}
  <div class="pos-acct"><span>Balance<b>{money(a.balance, false)}</b>{#if eq(a.balance, false)}<small>{eq(a.balance, false)}</small>{/if}</span><span>Equity<b>{money(a.equity, false)}</b>{#if eq(a.equity, false)}<small>{eq(a.equity, false)}</small>{/if}</span><span title={FL_TIP}>ลอยตัว<b class={cls(fl)}>{money(fl)}</b>{#if eq(fl)}<small>{eq(fl)}</small>{/if}</span>{#if cr}<span class="pos-credit" title={CR_TIP + ' · เงินจริง (Equity − เครดิต) = ' + money(realEquity(a), false)}>เครดิต/โบนัส<b>{money(cr, false)}</b><small>ถอนไม่ได้{eq(cr, false) ? ' · ' + eq(cr, false) : ''}</small></span>{/if}<small class="pos-cur">{C}{a.leverage ? ' · 1:' + a.leverage : ''}</small></div>
  {#if t}<div class="pos-risk">
    <span class="pos-margin" title="Margin ที่ใช้อยู่ · Margin level = Equity ÷ Margin">Margin<b>{money(t.margin, false)}</b><small>{t.marginLevel != null ? 'level ' + t.marginLevel.toFixed(0) + '%' : 'ไม่มีไม้เปิด'}</small></span>
    <span class="pos-free" title="Free margin = Equity − Margin">Free margin<b>{money(t.free, false)}</b>{#if eq(t.free, false)}<small>{eq(t.free, false)}</small>{/if}</span>
    <span class="pos-today" title="กำไร/ขาดทุนที่ปิดแล้ววันนี้ (รวมค่าคอม + swap ไม่รวมฝาก/ถอน)">ปิดแล้ววันนี้<b class={cls(v.m.todayRealized)}>{v.m.todayRealized != null ? money(v.m.todayRealized) : '—'}</b><small>{v.m.today != null ? 'รวมลอยตัว ' + money(v.m.today) : 'กำลังอ่านประวัติ…'}</small></span>
    {#if v.data.positions.length}<span class="pos-sl" title="ถ้าทุกไม้โดน SL พร้อมกัน (เฉพาะไม้ที่ตั้ง SL)">ถ้าโดน SL ทั้งหมด<b class={cls(t.risk)}>{money(t.risk)}</b><small>{t.riskPct != null ? fmtPct(t.riskPct) + ' ของ Balance' : ''}{t.noSL ? ` · ${t.noSL} ไม้ไม่มี SL` : ''}</small></span>
    <span title="ถ้าทุกไม้ถึง TP (เฉพาะไม้ที่ตั้ง TP)">ถ้าถึง TP ทั้งหมด<b class={cls(t.reward)}>{money(t.reward)}</b><small>{t.noTP ? `${t.noTP} ไม้ไม่มี TP` : ''}</small></span>{/if}
  </div>{/if}
  {#if v.m && v.m.risk}<RiskBar risk={v.m.risk} />{/if}
  {#if v.data.positions.length || v.data.orders.length}
    {#if tOn}
      <div class="pos-bulk" data-bulk>
        <label class="chk"><input type="checkbox" data-o="selall" aria-label="เลือกทั้งหมด" checked={allT.length > 0 && sel.size === allT.length} onchange={(e) => tradeSel.set((e.currentTarget as HTMLInputElement).checked ? allT : [])}> ทั้งหมด</label>
        <select data-o="selsym" aria-label="เลือกตาม symbol" onchange={(e) => { pickSym((e.currentTarget as HTMLSelectElement).value); (e.currentTarget as HTMLSelectElement).value = ''; }}><option value="">เลือกตาม symbol…</option>{#each syms as sy}<option value={sy}>{sy}</option>{/each}</select>
        <span class="muted" data-sel-count>เลือก {sel.size}</span>
        <button data-act="close-sel" disabled={!sel.size} onclick={() => ui.trading?.closeSelected()}>ปิดที่เลือก</button>
        <button data-act="close-all" disabled={!v.data.positions.length} onclick={() => ui.trading?.closeAll()}>ปิดทั้งหมด</button>
        <span class="pos-bulk-sltp">SL <input data-o="bsl" type="text" inputmode="decimal" placeholder="คงเดิม" aria-label="SL ใหม่" bind:value={bsl}> TP <input data-o="btp" type="text" inputmode="decimal" placeholder="คงเดิม" aria-label="TP ใหม่" bind:value={btp}>
          <select data-o="bmode" aria-label="หน่วย SL/TP" bind:value={bmode}><option value="abs">ราคา</option><option value="pts">points จากราคาเปิด</option></select>
          <button data-act="sltp-sel" disabled={!sel.size} title="ช่องว่าง = คงค่าเดิม · 0 = ลบ SL/TP" onclick={() => ui.trading?.setSltp({ sl: bsl, tp: btp, mode: bmode })}>ตั้ง TP/SL ที่เลือก</button></span>
      </div>
    {/if}
    <table class="pos-t"><tbody>
      {#each v.data.positions as p}{@const r = row(p.ticket)}<tr data-s={p.s} data-ticket={p.ticket} class={v.same(p.s) ? 'cur' : ''} onclick={() => onRow(p.s)}>{#if tOn}<td class="pos-sel"><input type="checkbox" data-sel={p.ticket} aria-label={`เลือก ${p.s} #${p.ticket}`} checked={sel.has(p.ticket)} onclick={(e) => e.stopPropagation()} onchange={() => flip(p.ticket)}></td>{/if}<td>{p.s}{#if r && r.noSL}<span class="pos-nosl" title="ไม้นี้ไม่ได้ตั้ง Stop Loss — ความเสี่ยงไม่จำกัด">ไม่มี SL</span>{/if}{#if r && r.rk}<span class="pos-rk {r.rk.level}" data-rk={r.rk.level} title={r.rk.msgs.join('\n')}>{RK_TXT[r.rk.level] || 'กฎ'}</span>{/if}</td>
        <td class={p.side === 'buy' ? 'up' : 'down'}>{p.side === 'buy' ? 'Buy' : 'Sell'} {p.vol}</td><td>{p.open}<small>→ {p.price}{r && r.pts != null ? ` · ${r.pts.toLocaleString('en-US')} pts` : ''}</small></td>
        <td class={cls(p.profit + p.swap)} title={FL_TIP}>{money(p.profit + p.swap)}{#if r && (r.sl != null || r.tp != null)}<small class="pos-sltp">{#if r.sl != null}<span data-k="sl">SL {money(r.sl)}{r.slPct != null ? ` (${fmtPct(r.slPct, 2)})` : ''}</span>{/if}{#if r.tp != null}<span data-k="tp">TP {money(r.tp)}</span>{/if}</small>{/if}</td></tr>{/each}
      {#each (v.m && v.m.groups) || [] as g}<tr class="pos-sub" data-sub={g.sym}>{#if tOn}<td></td>{/if}<td>รวม {g.sym}</td><td>{g.n} ไม้ · {g.lots} lot</td><td>{g.be != null ? 'คุ้มทุน ' + g.be.toFixed(2) : 'hedge เท่ากัน'}</td><td class={cls(g.floating)}>{money(g.floating)}</td></tr>{/each}
      {#each v.data.orders as o}{@const ork = v.m && v.m.orderRk ? v.m.orderRk[o.ticket] : null}<tr data-s={o.s} data-ticket={o.ticket} class={v.same(o.s) ? 'cur' : ''} onclick={() => onRow(o.s)}>{#if tOn}<td class="pos-sel"><input type="checkbox" data-sel={o.ticket} aria-label={`เลือก ${o.s} #${o.ticket}`} checked={sel.has(o.ticket)} onclick={(e) => e.stopPropagation()} onchange={() => flip(o.ticket)}></td>{/if}<td>{o.s}{#if ork}<span class="pos-rk {ork.level}" data-rk={ork.level} title={ork.msgs.join('\n')}>{RK_TXT[ork.level] || 'กฎ'}</span>{/if}</td><td>{ORD[o.type] || o.type} {o.vol}</td><td>{o.price}</td><td class="muted">รอ</td></tr>{/each}
    </tbody></table>
  {:else}<p class="muted pos-empty">ไม่มีออเดอร์เปิดอยู่</p>{/if}
{/if}
{/if}
<div class="pos-opts"><label class="chk"><input type="checkbox" data-o="onChart" checked={v.opt.onChart} onchange={(e) => onOpt('onChart', (e.currentTarget as HTMLInputElement).checked)}> เส้นบนกราฟ</label>
  <label class="chk"><input type="checkbox" data-o="hist" checked={v.opt.hist} onchange={(e) => onOpt('hist', (e.currentTarget as HTMLInputElement).checked)}> ประวัติ</label>
  {#if v.opt.hist}<select data-o="days" value={v.opt.days} onchange={(e) => onOpt('days', +(e.currentTarget as HTMLSelectElement).value)}>{#each [1, 7, 30, 90] as n}<option value={n}>{n} วัน</option>{/each}</select>{/if}</div>
{#if hist}
  <div class="pos-hist">{#if hist.closed.length}<div class="pos-sum">ปิดไป <b>{hist.closed.length}</b> ครั้ง · ชนะ <b>{hist.wr}%</b> · สุทธิ <b class={cls(hist.net)}>{money(hist.net)}</b>{#if eq(hist.net)} <small>{eq(hist.net)}</small>{/if}</div>{/if}
    {#if hist.days.length}<table class="pos-t pos-days"><tbody>{#each hist.days as d, i (d.key)}{@const open = isOpen(d.key, i)}
      <tr class="pos-day" data-day={d.key} aria-expanded={open} onclick={() => (dayOpen[d.key] = !open)}><td><Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} /> {dayName(d.t)}</td><td colspan="2">{d.rows.length ? `ปิด ${d.rows.length} ครั้ง · ชนะ ${d.wr}%` : 'ไม่มีไม้ที่ปิด'}</td><td class={cls(d.net)} title="กำไรสุทธิของวันนั้น =profit + ค่าคอม + swap ของไม้ที่ปิดในวัน (รวมค่าคอมตอนเปิดไม้ของวันนั้น)">{money(d.net)}</td></tr>
      {#if open}{#each d.rows as x}<tr class="pos-dayrow" data-s={x.s} onclick={() => onRow(x.s)}><td>{hhmm(x.time)}</td><td>{x.s}</td><td>{x.side === 'sell' ? 'ปิด Buy' : 'ปิด Sell'} {x.vol}</td><td class={cls(x.profit + x.commission + x.swap)} title="กำไรสุทธิ = profit + ค่าคอม + swap">{money(x.profit + x.commission + x.swap)}</td></tr>{/each}{/if}
    {/each}</tbody></table>
    {:else}<div class="pos-hempty" data-empty="hist" role="status"><Icon name="clock" size={16} /><div><b>ยังไม่มีออเดอร์ที่ปิดใน {v.opt.days} วันล่าสุด</b><small>สถิติชนะ/แพ้และกำไรสุทธิจะแสดงเมื่อมีการปิดออเดอร์</small></div></div>{/if}</div>
{/if}

<style>
  .pos-accsel { margin: 4px 0; font-size: 12px; }
  .pos-accsel select { margin-left: 4px; max-width: 70%; }
  .pos-tot { margin: 6px 0; font-size: 12px; display: flex; flex-direction: column; gap: 2px; }
  .pos-accs th { text-align: left; font-weight: 500; color: var(--muted); font-size: 11px; }
  .pos-all td small { display: block; color: var(--muted); font-size: 10.5px; }
  .pos-bulk { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; margin: 4px 0 6px; }
  .pos-bulk-sltp { display: inline-flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .pos-bulk-sltp input { width: 74px; }
  .pos-sel { width: 22px; }
  .pos-day { cursor: pointer; font-weight: 600; background: var(--surface-2, transparent); }
  .pos-day td:first-child { white-space: nowrap; }
  .pos-dayrow td:first-child { padding-left: 18px; color: var(--muted); }
</style>
