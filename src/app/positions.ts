import * as LightweightCharts from 'lightweight-charts';
import { PNL_PILL, withState } from '../ui/chrome/shell';
import type { SeriesMarker, Time } from 'lightweight-charts';
import { def } from '../pt';
import { toast } from '../ui/toast';
import { $, S, TZ, store, mk } from './app-core';
import { mt5Like } from '../state';
import { main } from '../chart/chart';
import { connStatus, switchSymbol } from './app-data';
import { mount, flushSync } from 'svelte';
import Positions from '../ui/tabs/Positions.svelte';
import PositionsDock from '../ui/tabs/PositionsDock.svelte';
import OneClick from '../ui/trade/OneClick.svelte';
import { posView, eaSpecs } from '../ui/tabs/positions-view';
import type { EaSpec } from '../ui/tabs/positions-view';
import { ui } from '../ui/registry';
import type { PositionsSnapshot } from '../main/ipc';
import * as M from '../core/money';
import type { MoneyPosition } from '../core/money';
import * as RR from '../core/risk-rules';
import type { RiskReport, RiskDeal, RiskItem } from '../core/risk-rules';
import { riskRules, getRiskRules, liveAccount } from '../ui/risk/risk-store';
import { riskUpdate } from './risk-guard';
import { accounts, accountsNow, accLabel, primaryId } from './accounts';
import { TRADING } from './trading';
import OrderTicket from '../ui/trade/OrderTicket.svelte';

// "My orders" (MT5): the EA reports the user's own open positions, pending orders and deal history.
// Shown in the ราคา tab and as lines/markers on the chart. Read-only unless the user turned trading on (Settings → การเชื่อมต่อ):
// then the table gets checkboxes + bulk close / SL-TP and the order ticket appears; every send still goes through app/trading.ts.
const POSITIONS = (() => {
  if (!vcg.mt5Positions) return { data: () => null };
  // multi-account: '' = the primary account (pushed as 'positions'), 'all' = every account, or one account id
  let primaryData: PositionsSnapshot | null = null, sel: string = store.get('posAcc', '');
  let data: PositionsSnapshot | null = null, subscribed = false, lines: { s: any; l: any; }[] = [], linesFor: any = null, markersApi: any = null, deals: any[]|null = null, dealsSym: any = null, lastKey = '';
  const opt: { onChart: boolean; hist: boolean; days: number } = { onChart: store.get('posOnChart', true), hist: store.get('posHist', false), days: store.get('posDays', 7) };
  const base = (s: any) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const same = (a: string, b: string) => a && b && (a === b || a.toUpperCase() === b.toUpperCase() || base(a) === base(b));
  const cur = () => (data && data.acct && data.acct.currency) || 'USD';
  const money = (v: number | null | undefined, o: M.FmtOpts = {}) => M.fmtMoney(v, cur(), o);
  // account money for a 1.0 price move per 1.0 lot needs quote→USD for cross pairs (EURJPY …) when the EA doesn't say
  const rate = (p: MoneyPosition): number | null => {
    const q = M.quoteCurrency(p.s); if (!q || q === 'USD') return q ? 1 : null;
    const base = String(p.s).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3), Q: Record<string, any> = S.quotes || {};
    const find = (k: string) => Object.keys(Q).find((x) => x.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) === k);
    if (base === 'USD') { const px = p.price || p.open; return px ? 1 / px : null; }
    const d = find(q + 'USD'), i = find('USD' + q);
    return d && Q[d].bid ? Q[d].bid : i && Q[i].bid ? 1 / Q[i].bid : null;
  };
  const vpu = (p: MoneyPosition) => M.valuePerUnit(p, rate(p));
  const pctOfBal = (v: number | null) => { const b = data && data.acct && data.acct.balance; return v != null && b ? ` (${M.fmtPct((v / b) * 100)})` : ''; };
  const pxFmt = (p: { dg?: number }, x: number) => (p.dg != null ? x.toFixed(p.dg) : String(x));
  let todayRealized: number | null = null, todayAt = 0, todayDeals: RiskDeal[] | null = null, tradeKey = '';
  const dayStart = () => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); return d0.getTime() / 1000; };
  const orderSide = (t: string): 'buy' | 'sell' => (/^sell/.test(t) ? 'sell' : 'buy');
  /** personal risk rules (src/core/risk-rules.ts) per MT5 account — positions/deals may carry an `account` id (multi-account) */
  function riskReports(): RiskReport[] {
    const rules = getRiskRules();
    if (!data || !RR.anyOn(rules)) return [];
    const withAcct = (x: object) => { const o = x as { account?: string | number | null; acc?: string | number | null }; return o.account ?? o.acc ?? null; };
    const items: RiskItem[] = [
      ...(data.positions || []).map((p) => ({ ...p, slMoney: p.sl > 0 ? M.riskAtSL(p, vpu(p)) : null, account: withAcct(p) })),
      ...(data.orders || []).map((o) => { const op: MoneyPosition = { ...o, side: orderSide(o.type), open: o.price, price: o.price, profit: 0 };
        return { ...op, ticket: o.ticket, time: o.time, pending: true, slMoney: o.sl > 0 ? M.riskAtSL(op, vpu(op)) : null, account: withAcct(o) }; }),
    ];
    const a = data.acct as PositionsSnapshot['acct'] & { login?: string | number; id?: string | number };
    const list = (data as PositionsSnapshot & { accounts?: RR.RiskAccount[] }).accounts;
    const accounts: RR.RiskAccount[] = list && list.length ? list : [{ id: a.login ?? a.id ?? null, currency: a.currency, balance: a.balance, equity: a.equity }];
    return RR.evaluateAccounts({ rules, accounts, items, deals: todayDeals || [], dayStart: dayStart(), now: Date.now() / 1000 });
  }
  /** money view for the panel (Positions.svelte) and the header pill */
  function moneyView() {
    if (!data) return null;
    const c = cur(), pos = data.positions || [];
    const t = M.accountTotals(data.acct, pos, rate);
    const bal = t.balance, pct = (x: number | null) => (x != null && bal ? (x / bal) * 100 : null);
    const reports = riskReports(), rules = getRiskRules();
    // badge per position/order: the worst level of the rules it crosses (the plain "no SL" heads-up has its own badge)
    const rk = (t: number) => { const msgs: string[] = [], lv = reports.map((r) => r.byTicket[t]).find(Boolean) || null;
      for (const r of reports) for (const x of r.issues) if ((x.tickets || []).includes(t) && x.rule !== 'openRisk' && !(x.rule === 'noSL' && x.level === 'warning')) msgs.push(x.msg);
      return msgs.length ? { level: lv, msgs } : null; };
    const rows = pos.map((p) => { const v = vpu(p), sl = M.riskAtSL(p, v), tp = M.rewardAtTP(p, v); return { ticket: p.ticket, fl: M.floating(p), sl, tp, slPct: pct(sl), tpPct: pct(tp), noSL: !(p.sl > 0), pts: M.points(p.price, p.open, p.dg), ea: !!(p.tv && p.tsz), rk: rk(p.ticket) }; });
    const orderRk: Record<number, ReturnType<typeof rk>> = {};
    for (const o of data.orders || []) orderRk[o.ticket] = rk(o.ticket);
    const bySym: Record<string, MoneyPosition[]> = {};
    for (const p of pos) (bySym[p.s] = bySym[p.s] || []).push(p);
    const groups = Object.entries(bySym).filter(([, l]) => l.length > 1).map(([sym, l]) => ({ sym, ...M.aggregate(l) }));
    const today = todayRealized == null ? null : todayRealized + t.floating;
    return { cur: c, cent: M.isCentCurrency(c), t, rows, groups, today, todayRealized, risk: { on: RR.anyOn(rules), reports, rules, loaded: todayDeals != null }, orderRk };
  }
  const selId = (): string | undefined => (sel && sel !== 'all' && accountsNow().list.some((a) => a.id === sel) ? sel : undefined);
  /** the snapshot shown: the chosen account's, else the primary one */
  function pickData(): PositionsSnapshot | null { const id = selId(); return id ? accountsNow().positions[id] || null : primaryData; }
  /** "all accounts": one line per account + totals per currency (USC → USD, other currencies apart) + every position */
  function allView() {
    if (sel !== 'all') return null;
    const v = accountsNow(), rows = v.list.filter((a) => a.enabled).map((a) => {
      const p = v.positions[a.id], ac = (p && p.acct) || null, fl = p ? (p.positions || []).reduce((x, y) => x + M.floating(y), 0) : null;
      return { id: a.id, label: accLabel({ ...a, currency: (ac && ac.currency) || a.currency }), state: a.state, currency: (ac && ac.currency) || a.currency || null,
        balance: ac ? ac.balance : null, equity: ac ? ac.equity : null, floating: fl, margin: ac ? ac.margin ?? null : null, free: ac ? ac.free ?? null : null, credit: M.creditOf(ac), positions: p ? (p.positions || []).length : 0, has: !!p };
    });
    const totals = M.combineAccounts(rows.filter((r) => r.has));
    const positions = v.list.flatMap((a) => ((v.positions[a.id] && v.positions[a.id]!.positions) || []).map((p) => ({ ...p, acc: a.id, accName: a.nickname, cur: (v.positions[a.id]!.acct || {}).currency || 'USD' })));
    return { rows, totals, positions };
  }
  function setAcc(id: string) { sel = id; store.set('posAcc', id); todayAt = 0; todayRealized = null; todayDeals = null; deals = null; lastKey = ''; data = pickData(); specs(); render(); drawChart(); loadToday(); if (opt.hist) loadDeals(); }
  async function loadToday() {
    if (!data || Date.now() - todayAt < 60000) return;
    todayAt = Date.now();
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    try { const ds = await vcg.mt5Deals(d0.getTime() / 1000, 0, selId()); todayDeals = ds as RiskDeal[]; todayRealized = M.realized(ds as any, d0.getTime() / 1000); render(); } catch (_: any) { /* old EA or offline: no today figure */ }
  }
  const ORD: Record<string, any> = { buy_limit: 'Buy Limit', sell_limit: 'Sell Limit', buy_stop: 'Buy Stop', sell_stop: 'Sell Stop', buy_stop_limit: 'Buy Stop Limit', sell_stop_limit: 'Sell Stop Limit' };

  function panel() {
    let el = $('positions-panel');
    if (!el) {
      const wl = $('wl'); if (!wl) return null;
      el = mk('div'); el.id = 'positions-panel';
      const host = wl.closest('section,.sec,.card,.box') || wl.parentElement;
      host.insertAdjacentElement('afterend', el);
    }
    return el;
  }

  // ------------------------------------------------------------ trading (src/app/trading.ts): the shown account receives the orders
  /** null in the "all accounts" view, without a snapshot or when this build cannot trade */
  function tradeInfo(): { acc: string; name: string; demo: boolean } | null {
    if (!TRADING.available() || sel === 'all' || !data) { TRADING.setContext(null); return null; }
    const id = selId() || primaryId(), a = id ? accountsNow().list.find((x) => x.id === id) : null;
    if (!id) { TRADING.setContext(null); return null; }
    // an account the EA does not mark as demo is treated as real (same rule as the main process)
    const demo = !!(data.acct && data.acct.demo === true), name = a ? accLabel(a) : id;
    TRADING.setContext({ acc: id, name, demo, positions: data.positions || [], orders: data.orders || [] });
    return { acc: id, name, demo };
  }
  let ticketMounted = false;
  /** the order ticket sits under the positions panel; it shows itself only while trading is on */
  function ticketPanel() {
    if (ticketMounted) return;
    const el = $('positions-panel'); if (!el) return;
    ticketMounted = true;
    const t = mk('div'); t.id = 'order-ticket-panel'; el.insertAdjacentElement('afterend', t);
    mount(OrderTicket, { target: t });
  }
  // ------------------------------------------------------------ panel (src/ui/tabs/Positions.svelte)
  let mounted = false;
  function setOpt(k: 'onChart' | 'hist' | 'days', v: boolean | number) {
    (opt as Record<string, boolean | number>)[k] = v; store.set('pos' + k[0].toUpperCase() + k.slice(1), opt[k]);
    if (k !== 'onChart') { deals = null; if (opt.hist) loadDeals(); }
    lastKey = ''; render(); drawChart();
  }
  // the "ออเดอร์" dock under the chart (src/ui/tabs/PositionsDock.svelte): same snapshot, hides itself when nothing is open
  // a "ออเดอร์" button in the bottom bar (after the ranges) shows/hides it (remembered)
  let ocBox: HTMLElement | null = null, ocBtn: HTMLElement | null = null, ocOn = !!store.get('oneClickOn', true);
  let dock: HTMLElement | null = null, dockBtn: HTMLElement | null = null, dockOn = !!store.get('posDockOn', true), dockSrc = false;
  function dockPanel(show: boolean) {
    dockSrc = show;
    if (!dock) {
      const bar = $('bottombar'); if (!bar) return;
      dock = mk('div'); dock.id = 'pos-dock'; bar.insertAdjacentElement('afterend', dock);
      mount(PositionsDock, { target: dock, props: { onRow: (sym: string) => { if (!same(sym, S.symbol)) switchSymbol(sym); } } });
      const sep = mk('div'); sep.className = 'sep';
      dockBtn = mk('button'); dockBtn.id = 'pos-dock-btn'; dockBtn.textContent = 'ออเดอร์'; dockBtn.title = 'แสดง/ซ่อนตารางออเดอร์ใต้กราฟ';
      dockBtn.onclick = () => { dockOn = !dockOn; store.set('posDockOn', dockOn); dockPanel(dockSrc); };
      $('ranges').after(dockBtn, sep);   // next to the ranges: the bar's right end is cut off on a narrow window
      // one-click Buy | Sell on the chart (src/ui/trade/OneClick.svelte, shows itself only while trading is on); "B|S" hides it
      ocBox = mk('div'); ocBox.id = 'one-click-box'; $('chart-wrap').append(ocBox); mount(OneClick, { target: ocBox });
      ocBtn = mk('button'); ocBtn.id = 'one-click-btn'; ocBtn.textContent = 'B|S'; ocBtn.title = 'แสดง/ซ่อนปุ่ม Buy | Sell บนกราฟ (ใช้ได้เมื่อเปิดการส่งออเดอร์)';
      ocBtn.onclick = () => { ocOn = !ocOn; store.set('oneClickOn', ocOn); dockPanel(dockSrc); };
      dockBtn.after(ocBtn);
    }
    if (ocBox && ocBtn) { ocBox.classList.toggle('hidden', !(show && ocOn)); ocBtn.classList.toggle('hidden', !show); ocBtn.classList.toggle('active', ocOn); ocBtn.setAttribute('aria-pressed', String(ocOn)); }
    dock.classList.toggle('hidden', !(show && dockOn));
    if (dockBtn) { dockBtn.classList.toggle('hidden', !show); dockBtn.nextElementSibling?.classList.toggle('hidden', !show); dockBtn.classList.toggle('active', dockOn); dockBtn.setAttribute('aria-pressed', String(dockOn)); }
  }
  function render() {
    const el = panel(); if (!el) return;
    const show = mt5Like();
    el.classList.toggle('hidden', !show);
    dockPanel(show);
    if (!show) { riskUpdate([], getRiskRules()); return; }
    if (!mounted) { mounted = true; el.replaceChildren(); mount(Positions, { target: el, props: { onRow: (sym: string) => { if (!same(sym, S.symbol)) switchSymbol(sym); }, onOpt: setOpt, onAcc: setAcc } }); }
    const m = moneyView(), L = accountsNow().list;
    const accView = L.length > 1 ? { list: L.map((a) => ({ id: a.id, label: accLabel(a), state: a.state })), sel: sel === 'all' ? 'all' : selId() || '', all: allView() } : null;
    const st = selId() ? accountsNow().list.find((a) => a.id === selId()) : null;
    const trade = tradeInfo();
    posView.set({ data, deals, opt: { ...opt }, mt5: st || (connStatus || {}).mt5 || {}, same: (x: string) => !!same(x, S.symbol), m, acc: accView, trade }); flushSync();
    ticketPanel();
    pill();
    riskUpdate(m && m.risk.loaded ? m.risk.reports : [], getRiskRules());
  }

  // ------------------------------------------------------------ chart
  function clearChart() {
    for (const { s, l } of lines) { try { s.removePriceLine(l); } catch (_: any) {} }
    lines = [];
    if (markersApi) { try { markersApi.setMarkers([]); } catch (_: any) {} }
  }
  function drawChart() {
    if (typeof main === 'undefined' || !main) return;
    const key = JSON.stringify([S.symbol, opt.onChart, opt.hist, data && data.positions, data && data.orders, deals && deals.length, TZ]);
    if (key === lastKey && linesFor === main) return;
    clearChart(); lastKey = key;
    if (linesFor !== main) markersApi = null;
    linesFor = main;
    if (!mt5Like() || !opt.onChart) return;
    const LS = LightweightCharts.LineStyle, add = (price: number, color: string, title: string, style = LS.Solid, w = 1) => {
      if (!(price > 0)) return;
      lines.push({ s: main, l: main.createPriceLine({ price, color, lineWidth: w, lineStyle: style, axisLabelVisible: true, title }) });
    };
    // labels carry the money: entry = lot · floating P/L (incl. swap) · points; SL/TP = price · money there (% of balance)
    const mine = ((data && data.positions) || []).filter((p) => same(p.s, S.symbol));
    for (const p of mine) {
      const c = p.side === 'buy' ? '#2962ff' : '#e91e63', v = vpu(p), pts = M.points(p.price, p.open, p.dg);
      add(p.open, c, `${p.side === 'buy' ? 'BUY' : 'SELL'} ${p.vol} · ${money(M.floating(p))}${pts != null ? ` · ${pts.toLocaleString('en-US')} pts` : ''}`, LS.Solid, 2);
      if (p.sl > 0) { const r = M.riskAtSL(p, v); add(p.sl, '#ef5350', `SL ${pxFmt(p, p.sl)}${r != null ? ` · ${money(r)}${pctOfBal(r)}` : ''}`, LS.Dashed); }
      if (p.tp > 0) { const r = M.rewardAtTP(p, v); add(p.tp, '#26a69a', `TP ${pxFmt(p, p.tp)}${r != null ? ` · ${money(r)}${pctOfBal(r)}` : ''}`, LS.Dashed); }
    }
    if (mine.length > 1) {
      const g = M.aggregate(mine);
      if (g.be != null) add(g.be, '#f5a623', `รวม ${g.n} ไม้ · ${g.netLots} lot ${g.side === 'buy' ? 'BUY' : 'SELL'} · จุดคุ้มทุน · ${money(g.floating)}`, LS.LargeDashed, 1);
    }
    for (const o of (data && data.orders) || []) {
      if (!same(o.s, S.symbol)) continue;
      const side: 'buy' | 'sell' = /^sell/.test(o.type) ? 'sell' : 'buy', op: MoneyPosition = { ...o, side, open: o.price, price: o.price, profit: 0 }, v = vpu(op);
      add(o.price, '#9e9e9e', `${ORD[o.type] || o.type} ${o.vol}`, LS.Dotted, 1);
      if (o.sl > 0) { const r = M.riskAtSL(op, v); add(o.sl, '#ef535088', `SL${r != null ? ` · ${money(r)}${pctOfBal(r)}` : ''}`, LS.Dotted); }
      if (o.tp > 0) { const r = M.rewardAtTP(op, v); add(o.tp, '#26a69a88', `TP${r != null ? ` · ${money(r)}${pctOfBal(r)}` : ''}`, LS.Dotted); }
    }
    if (opt.hist && deals && LightweightCharts.createSeriesMarkers) {
      const mk = deals.filter((x: { s: any; }) => same(x.s, S.symbol)).map((x: { time: number; side: string; entry: string; vol: any; profit: any; commission: any; swap: any; }) => ({
        time: x.time + TZ, position: x.side === 'buy' ? 'belowBar' : 'aboveBar', shape: x.side === 'buy' ? 'arrowUp' : 'arrowDown',
        color: x.entry === 'in' ? (x.side === 'buy' ? '#2962ff' : '#e91e63') : '#ff9800',
        text: x.entry === 'in' ? `${x.side === 'buy' ? 'B' : 'S'} ${x.vol}` : money(x.profit + x.commission + x.swap) }));
      // snap to candle times (markers must sit on an existing bar)
      const ts = (S.candles || []).map((c: { time: any; }) => c.time), snap = (t: number) => { let lo = 0, hi = ts.length - 1; if (hi < 0 || t < ts[0]) return null; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ts[m] <= t) lo = m; else hi = m - 1; } return ts[lo]; };
      const ok = mk.map((m: { time: any; }) => ({ ...m, time: snap(m.time) })).filter((m: { time: number | null }) => m.time != null).sort((a: { time: number; }, b: { time: number; }) => a.time - b.time) as SeriesMarker<Time>[];
      try { if (!markersApi) markersApi = LightweightCharts.createSeriesMarkers(main, ok); else markersApi.setMarkers(ok); } catch (_: any) {}
    }
  }

  async function loadDeals() {
    try { deals = await vcg.mt5Deals(Date.now() / 1000 - opt.days * 86400, 0, selId()); dealsSym = S.symbol; }
    catch (e: any) { deals = []; toast('อ่านประวัติจาก MT5 ไม่ได้: ' + e.message, 'warn', 6000); }
    lastKey = ''; render(); drawChart();
  }
  function update(push: PositionsSnapshot | null) {
    primaryData = push;
    const p = pickData();
    if (selId() && p === data && push !== p) { render(); return; }   // another account is shown: the primary push changes nothing here
    data = p; if (!p) { todayRealized = null; todayDeals = null; todayAt = 0; }
    // a position opened or closed → re-read today's deals now (trades today, daily loss, loss streak) instead of within a minute
    const k = p ? (p.positions || []).map((x) => x.ticket).sort().join(',') : '';
    if (p && k !== tradeKey) { if (tradeKey) todayAt = 0; tradeKey = k; }
    liveAccount.set(p && p.acct && p.acct.balance > 0 ? p.acct.balance : null, (p && p.acct && p.acct.currency) || null);
    specs(); render(); drawChart(); loadToday();
  }
  // broker tick value/size per symbol (EA ≥ 1.04) → the planner ("คำนวณ" tab) uses it instead of the typical contract size
  let specKey = '';
  function specs() {
    const c = cur(), list: EaSpec[] = [];
    for (const x of [...((data && data.positions) || []), ...((data && data.orders) || [])]) {
      if (x.tv && x.tsz && x.tv > 0 && x.tsz > 0 && !list.some((y) => y.s === x.s)) list.push({ s: x.s, tv: x.tv, tsz: x.tsz, cs: x.cs, dg: x.dg, cur: c });
    }
    const ac = (data && data.acct && data.acct.currency) || null, k = JSON.stringify([ac, list]);
    if (k === specKey) return;
    specKey = k; eaSpecs.set(list, ac);
    if (ui.planner) ui.planner.render();
  }

  // ------------------------------------------------------------ header pill: floating P/L while positions are open (click → panel)
  let pillEl: HTMLButtonElement | null = null;
  function pill() {
    const host = $('titlebar'); if (!host) return;
    if (!pillEl) {
      pillEl = document.createElement('button'); pillEl.id = 'pnl-pill'; pillEl.className = PNL_PILL + ' hidden'; pillEl.type = 'button';
      pillEl.onclick = () => { const b = document.querySelector('#tabs [data-tab="market"]') as HTMLElement | null; if (b) b.click(); setTimeout(() => { const e = $('positions-panel'); if (e) e.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60); };
      host.insertBefore(pillEl, $('net') || null);
    }
    const n = (data && data.positions && data.positions.length) || 0;
    const show = mt5Like() && !!(connStatus && connStatus.mt5 && connStatus.mt5.connected) && n > 0;
    pillEl.classList.toggle('hidden', !show);
    if (!show) return;
    const fl = data!.positions.reduce((a, p) => a + M.floating(p), 0), c = cur();
    const txt = `${n} ไม้ · ${M.fmtMoney(fl, c)}`;
    if (pillEl.dataset.t !== txt) {
      pillEl.dataset.t = txt;
      pillEl.className = withState(PNL_PILL, 'pnl-' + (M.signCls(fl) || 'flat'));
      pillEl.textContent = txt;
      pillEl.title = `กำไร/ขาดทุนลอยตัวของออเดอร์ที่เปิดอยู่ (รวม swap)${M.isCentCurrency(c) ? ' · ' + M.usdEquivalent(fl, c) : ''} — กดเพื่อดูรายละเอียด`;
    }
  }

  vcg.onPositions(update);
  // multi-account: positions of every account (per-account view and "all accounts")
  accounts.subscribe(() => { if (selId() || sel === 'all') { const p = pickData(); if (p !== data) update(primaryData); else render(); } });
  riskRules.subscribe(() => { if (data) render(); if (ui.planner) ui.planner.render(); });
  setInterval(() => {
    const want = mt5Like();
    if (want !== subscribed) { subscribed = want; vcg.mt5Positions(want).then((p) => { if (want && p) update(p); }).catch(() => {}); if (!want) { data = null; deals = null; specs(); } }
    if (want && opt.hist && !deals) { deals = []; loadDeals(); }
    if (dealsSym && dealsSym !== S.symbol) { dealsSym = S.symbol; lastKey = ''; }
    loadToday(); render(); drawChart();          // also re-adds the lines after the chart series is rebuilt (timeframe / chart type)
  }, 1000);

  return { data: () => data, deals: () => deals, refresh: () => { lastKey = ''; render(); drawChart(); } };
})();
def({ POSITIONS: [() => POSITIONS] });   // tests: PT.POSITIONS.refresh()
export { POSITIONS };
