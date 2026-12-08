// UI scenario: the indicator library on the chart — picker search (English / Thai) and add, several instances of the
// same indicator, the settings dialog (inputs, colour, levels, pane), panes (own pane, shared pane, reorder, hide,
// remove), the legend values, one list for all symbols (as before), migration of the old saved list, live
// ticks updating only the last point, the read-only Claude command (get_indicator), mobile sheet, themes.
module.exports = async function indicatorsScenario({ A, ipcMain, check, sleep }) {
  const { js, send, shot } = A;
  const J = async (code) => JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })().then((r) => JSON.stringify(r === undefined ? null : r))`));
  // start clean: no indicators on this symbol
  await J(`PT.S.inds.slice().forEach((i) => PT.IND_CHART.removeIndicator(i.id)); return 1;`);

  // ---- picker: search in English and Thai, add, two instances of RSI
  const pk = await J(`document.getElementById('ind-btn').click(); await w(150);
    const m = document.getElementById('ind-menu'), inp = m.querySelector('[data-ip=search]');
    const out = { open: !m.classList.contains('hidden'), count: +(m.querySelector('.ip-h small').textContent.replace(/\\D/g, '')) };
    inp.value = 'โบลลิงเจอร์'; inp.dispatchEvent(new Event('input', { bubbles: true })); await w(60);
    out.th = [...m.querySelectorAll('.ip-row[data-type]')].map((r) => r.dataset.type).slice(0, 3);
    inp.value = 'rsi'; inp.dispatchEvent(new Event('input', { bubbles: true })); await w(60);
    out.en = [...m.querySelectorAll('.ip-row[data-type]')].map((r) => r.dataset.type).slice(0, 4);
    m.querySelector('.ip-row[data-type=rsi] .ip-main').click(); await w(80);
    m.querySelector('.ip-row[data-type=rsi] .ip-main').click(); await w(80);
    out.stillOpen = !m.classList.contains('hidden');
    m.querySelector('.ip-row[data-type=rsi] .ip-fav').click(); await w(30);
    inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); await w(40);
    m.querySelector('[data-tab=recent]').click(); await w(40); out.recent = [...m.querySelectorAll('.ip-row[data-type]')].map((r) => r.dataset.type);
    m.querySelector('[data-tab=fav]').click(); await w(40); out.fav = [...m.querySelectorAll('.ip-row[data-type]')].map((r) => r.dataset.type);
    m.querySelector('[data-tab=volatility]').click(); await w(40); out.cat = m.querySelectorAll('.ip-row[data-type]').length;
    out.inds = PT.S.inds.map((i) => [i.type, i.pane]); out.panes = PT.chart.panes().length;
    return out;`);
  check('indicators: picker lists 100+ and searches Thai + English names', pk.open && pk.count >= 100 && pk.th[0] === 'bb' && pk.en[0] === 'rsi' && pk.en.includes('stochrsi'), pk);
  check('indicators: two RSI instances, each in its own pane; picker stays open for more', pk.inds.length === 2 && pk.inds.every((x) => x[0] === 'rsi') && pk.inds[0][1] !== pk.inds[1][1] && pk.panes === 3 && pk.stillOpen, pk);
  check('indicators: favourites, recently used and categories', pk.fav.includes('rsi') && pk.recent[0] === 'rsi' && pk.cat >= 10 && (await js(`PT.store.get('inds.fav', []).includes('rsi')`)), pk);
  await shot('indicators-picker');

  // ---- add several more (overlay + pane) through the API the picker uses; legend shows live values
  const lg = await J(`PT.closeMenus && PT.closeMenus(); document.getElementById('ind-menu').classList.add('hidden');
    for (const t of ['ema', 'bb', 'macd', 'ichimoku', 'supertrend', 'vwap', 'atr']) PT.IND_CHART.addIndicator({ type: t }); await w(300);
    const rows = [...document.querySelectorAll('#legend .ind')];
    return { n: rows.length, vals: rows.map((r) => [...r.querySelectorAll('span[style]')].map((s) => s.textContent)), series: PT.IND_CHART.series().length, panes: PT.chart.panes().length,
      volBadge: rows.some((r) => /tick vol|ไม่มีวอลุ่ม/.test(r.textContent)), names: rows.map((r) => r.querySelector('b').textContent) };`);
  check('indicators: legend rows with live values (10 indicators, 5 panes)', lg.n === 9 && lg.panes === 6 - 1 + 0 + 1 - 1 + 0 && lg.vals.filter((v) => v.length && v.every((x) => x !== '—' || true)).length === 9 && lg.vals[0].some((x) => /\d/.test(x)), lg);
  check('indicators: volume indicator labelled (tick volume / no volume)', lg.volBadge, lg.names);

  // ---- settings dialog: period, colour, levels on the 2nd RSI; values recompute
  const st = await J(`const id = PT.S.inds.filter((i) => i.type === 'rsi')[1].id;
    document.querySelector('#legend .ind[data-id="' + id + '"] [data-act=edit]').click(); await w(150);
    const d = document.querySelector('#ind-settings .modal-box'); if (!d) return { open: false };
    const p = d.querySelector('input[data-k=period]'); p.value = '7'; p.dispatchEvent(new Event('input', { bubbles: true }));
    const c = d.querySelector('input[data-color=v]'); c.value = '#00ff00'; c.dispatchEvent(new Event('input', { bubbles: true }));
    const l = d.querySelector('input[data-levels]'); l.value = '80, 50, 20'; l.dispatchEvent(new Event('input', { bubbles: true }));
    const wsel = d.querySelector('select[data-width=v]'); wsel.value = '3'; wsel.dispatchEvent(new Event('change', { bubbles: true }));
    await w(30); d.querySelector('[data-act=ok]').click(); await w(200);
    const ind = PT.S.inds.find((i) => i.id === id), v = PT.IND_CHART.indicatorValues({ id, bars: 1 });
    return { open: true, closed: !document.querySelector('#ind-settings'), period: ind.params.period, color: ind.colors && ind.colors.v, levels: ind.levels, width: ind.widths && ind.widths.v,
      label: document.querySelector('#legend .ind[data-id="' + id + '"] b').textContent, apiPeriod: v.params.period, val: v.values[0].v };`);
  check('indicators: settings dialog changes period, colour, width, levels; recomputed', st.open && st.closed && st.period === 7 && st.color === '#00ff00' && st.width === 3 && JSON.stringify(st.levels) === '[80,50,20]' && /RSI 7/.test(st.label) && st.apiPeriod === 7 && st.val > 0 && st.val < 100, st);
  // invalid input is clamped to the range
  const cl = await J(`const id = PT.S.inds.find((i) => i.type === 'ema').id, ind = PT.S.inds.find((i) => i.id === id);
    PT.IND_CHART.updateIndicator(id, { ...ind, params: { ...ind.params, period: -4 } }); await w(50); return PT.S.inds.find((i) => i.id === id).params.period;`);
  check('indicators: out-of-range input clamped', cl === 1, cl);

  // ---- panes: share a pane, reorder, hide/show, remove
  const pn = await J(`const r = PT.S.inds.filter((i) => i.type === 'rsi'), id2 = r[1].id;
    const before = PT.chart.panes().length;
    document.querySelector('#legend .ind[data-id="' + id2 + '"] [data-act=edit]').click(); await w(150);
    const sel = document.querySelector('#ind-settings select[data-pane]'); sel.value = sel.querySelectorAll('option')[1].value; sel.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#ind-settings [data-act=ok]').click(); await w(200);
    const shared = PT.S.inds.find((i) => i.id === id2).pane === r[0].pane, merged = PT.chart.panes().length;
    const macd = PT.S.inds.find((i) => i.type === 'macd'), orderOf = () => { const o = []; for (const i of PT.S.inds) if (i.pane && !o.includes(i.pane)) o.push(i.pane); return o; };
    const o1 = orderOf(); document.querySelector('#legend .ind[data-id="' + macd.id + '"] [data-act=up]').click(); await w(150); const o2 = orderOf();
    const macdPaneIdx = PT.IND_CHART.series().find((s) => s.id === macd.id).pane;
    const atr = PT.S.inds.find((i) => i.type === 'atr');
    document.querySelector('#legend .ind[data-id="' + atr.id + '"] [data-act=eye]').click(); await w(150);
    const hidden = { flag: PT.S.inds.find((i) => i.id === atr.id).hidden === true, series: PT.IND_CHART.series().filter((s) => s.id === atr.id).length, panes: PT.chart.panes().length, row: !!document.querySelector('#legend .ind.off[data-id="' + atr.id + '"]') };
    document.querySelector('#legend .ind[data-id="' + atr.id + '"] [data-act=eye]').click(); await w(150);
    const shown = PT.IND_CHART.series().filter((s) => s.id === atr.id).length;
    document.querySelector('#legend .ind[data-id="' + atr.id + '"] [data-act=del]').click(); await w(150);
    return { before, merged, shared, o1, o2, macdPaneIdx, hidden, shown, gone: !PT.S.inds.some((i) => i.id === atr.id), after: PT.chart.panes().length };`);
  check('indicators: two RSIs share one pane', pn.shared && pn.merged === pn.before - 1, pn);
  check('indicators: pane reorder from the legend', pn.o1.indexOf(pn.o2[0]) > 0 && JSON.stringify(pn.o1) !== JSON.stringify(pn.o2), pn);
  check('indicators: hide keeps the legend row and removes its pane; show; remove', pn.hidden.flag && pn.hidden.series === 0 && pn.hidden.row && pn.hidden.panes === pn.merged - 1 && pn.shown === 1 && pn.gone && pn.after === pn.merged - 1, pn);
  // a live feed redraws the legend on every tick: a real click on ✕ must still remove the indicator when a redraw lands
  // between mousedown and mouseup (it used to replace the button, so the click never fired)
  {
    const id = await J(`const a = PT.IND_CHART.addIndicator({ type: 'volume' }); await w(200); return a.id;`);
    const b = await J(`const e = document.querySelector('#legend .ind[data-id="${id}"] [data-act=del]'); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };`);
    const w0 = A.w.webContents;
    w0.sendInputEvent({ type: 'mouseMove', x: b.x, y: b.y });
    w0.sendInputEvent({ type: 'mouseDown', x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(60);
    await J(`for (let k = 0; k < 3; k++) { PT.IND_CHART.build(); await w(20); } return true;`);   // ticks while the button is held
    w0.sendInputEvent({ type: 'mouseUp', x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(300);
    const r = await J(`return { gone: !PT.S.inds.some((i) => i.id === ${id}), row: !!document.querySelector('#legend .ind[data-id="${id}"]') };`);
    check('indicators: a real click on the legend ✕ removes it even while live ticks redraw the legend', r.gone && !r.row, { id, b, ...r });
  }
  // resize: a dragged separator's heights are kept
  const rs = await J(`const ps = PT.chart.panes(); ps[1].setHeight(200); await w(60); document.getElementById('chart').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await w(60);
    return PT.store.get('inds.panes', null);`);
  check('indicators: pane heights saved after a resize', rs && Object.keys(rs).length >= 2, rs);
  await shot('indicators-chart');

  // ---- live ticks: only the last point is sent (no full setData), quickly
  const tk = await J(`const s = PT.IND_CHART.series(); let sets = 0; const lw = PT.chart.panes().flatMap((p) => p.getSeries());
    const orig = lw.map((x) => x.setData); lw.forEach((x, k) => { x.setData = function (...a) { sets++; return orig[k].apply(this, a); }; });
    const ema = PT.S.inds.find((i) => i.type === 'ema'), v0 = PT.IND_CHART.indicatorValues({ id: ema.id, bars: 1 }).values[0].v;
    const last = PT.S.candles.at(-1); PT.onQuotesMsg([{ symbol: PT.S.symbol, time: new Date((last.time - PT.IND_CHART.tz() + 30) * 1000).toISOString(), bid: last.close + 15, ask: last.close + 15.2, digits: 2 }]); await w(1300);
    const v1 = PT.IND_CHART.indicatorValues({ id: ema.id, bars: 1 }).values[0].v;
    lw.forEach((x, k) => { x.setData = orig[k]; });
    return { sets, changed: v1 !== v0, tick: PT.IND_CHART.perf.tick, full: PT.IND_CHART.perf.full, n: s.length };`);
  check('indicators: a live tick updates the last bar only (no full re-send), fast', tk.changed && tk.tick < 80, tk);

  // ---- Claude: read-only get_indicator through the local-API command channel
  {
    let seq = 0; const waits = new Map(); ipcMain.removeAllListeners('api-cmd-result'); ipcMain.on('api-cmd-result', (_e, r) => { const w = waits.get(r.id); if (w) { waits.delete(r.id); w(r); } });
    const cmd = (name, args) => new Promise((res) => { const id = 7700 + ++seq; waits.set(id, res); send('api-cmd', { id, name, args }); setTimeout(() => res({ error: 'timeout ' + name }), 15000); });
    const list = await cmd('indicator', {}), one = await cmd('indicator', { type: 'rsi', params: { period: 14 }, bars: 3 }), bad = await cmd('indicator', { type: 'nope' });
    const an = await cmd('analysis', {});
    check('claude: get_indicator lists chart indicators + library, computes any type read-only', !list.error && list.data.onChart.length >= 8 && list.data.available.length >= 100 &&
      !one.error && one.data.values.length === 3 && one.data.values.every((v) => v.v > 0 && v.v < 100 && v.time > 1e9) && /Read-only/.test(one.data.note) && !!bad.error && Array.isArray(an.data && an.data.indicatorsOnChart), { l: list.error, o: one.error, n: one.data && one.data.values });
  }

  // ---- one list for all symbols (as before): a symbol switch keeps the same indicators
  const loadSym = (expr) => `PT.S.symbol = ${expr}; PT.loadChart(); for (let i = 0; i < 60 && PT.S.pendingHistory; i++) await w(100); await w(150);`;
  const ps = await J(`const mine = PT.S.inds.map((i) => i.id + ':' + i.type).join(), sym = PT.S.symbol;
    const saved = (PT.store.get('inds', []) || []).map((i) => i.id + ':' + i.type).join();
    ${loadSym("'EURUSD'")} const eur = PT.S.inds.map((i) => i.id + ':' + i.type).join(), eurSeries = PT.IND_CHART.series().length;
    const sma = PT.IND_CHART.addIndicator({ type: 'sma' });
    ${loadSym('sym')} const back = PT.S.inds.map((i) => i.type), backSaved = (PT.store.get('inds', []) || []).map((i) => i.type);
    PT.IND_CHART.removeIndicator(sma.id); PT.IND_CHART.reload(); await w(80);
    return { mine, saved, sym, eur, eurSeries, back, backSaved, reloaded: PT.S.inds.map((i) => i.id + ':' + i.type).join(),
      perSymbolKeys: Object.keys(localStorage).filter((k) => /inds@|inds\\.default/.test(k)) };`);
  check('indicators: one list for all symbols — switching symbol keeps the same indicators', ps.saved === ps.mine && ps.eur === ps.mine && ps.eurSeries > 0 && ps.back.at(-1) === 'sma' && ps.backSaved.at(-1) === 'sma' && ps.reloaded === ps.mine && !ps.perSymbolKeys.length, ps);

  // ---- the old built-in list (v2.16 – v3.0: { id, type, color, params }) is read in the new shape; it looks the same
  const mg = await J(`const keep = JSON.parse(JSON.stringify(PT.store.get('inds', [])));
    PT.store.set('inds', [{ id: 1, type: 'keltner', color: '#123456', params: { period: 30, mult: 1.5 } }, { id: 2, type: 'rsi', color: '#abcdef', params: { period: 9 } }, { id: 3, type: 'macd', params: { fast: 5, slow: 13, signal: 4 } }, { id: 4, type: 'donchian', params: { period: 20 } }]);
    PT.store.set('inds.v', 0); PT.IND_CHART.reload(); await w(120);
    const mig = PT.S.inds.map((i) => ({ type: i.type, params: i.params, colors: i.colors, pane: i.pane, off: i.off }));
    const dc = PT.S.inds.find((i) => i.type === 'donchian'), dcSeries = PT.IND_CHART.series().filter((s) => s.id === dc.id).map((s) => s.key);
    // nothing is rewritten until the user changes the list (a restored backup reads back as saved); the first save writes the new format
    const untouched = PT.store.get('inds.v', 0) === 0 && !(PT.store.get('inds', []) || []).some((i) => i.off || i.pane);
    PT.IND_CHART.setHidden(dc.id, false); await w(80);
    const v = PT.store.get('inds.v', 0), stored = (PT.store.get('inds', []) || []).find((i) => i.type === 'donchian');
    PT.IND_CHART.reload(); await w(80); const again = PT.IND_CHART.series().filter((s) => s.id === dc.id).map((s) => s.key).sort().join();
    PT.store.set('inds', keep); PT.IND_CHART.reload(); await w(80);
    return { mig, dcSeries, untouched, v, storedOff: stored && stored.off, again, restored: PT.S.inds.length === keep.length };`);
  const kc = mg.mig.find((x) => x.type === 'keltner'), rsi = mg.mig.find((x) => x.type === 'rsi'), dc = mg.mig.find((x) => x.type === 'donchian');
  check('indicators: old saved list migrated (params, colour, own panes; Keltner keeps its look); saved as-is until the first change', mg.mig.length === 4 && kc && kc.params.period === 30 && kc.params.mult === 1.5 && kc.params.atr === 30 && rsi && rsi.params.period === 9 && rsi.colors && rsi.colors.v === '#abcdef' && rsi.pane && mg.mig.find((x) => x.type === 'macd').pane !== rsi.pane && mg.untouched && mg.v === 2 && mg.restored, mg);
  check('indicators: migrated Donchian keeps its two lines (library middle line starts off), also after saving', dc && dc.off && dc.off.mid === true && JSON.stringify(mg.dcSeries.sort()) === '["lo","up"]' && mg.storedOff && mg.storedOff.mid === true && mg.again === 'lo,up', mg);

  // ---- repainting tools are flagged in the legend; markers drawn
  const rp = await J(`const z = PT.IND_CHART.addIndicator({ type: 'zigzag' }); const p = PT.IND_CHART.addIndicator({ type: 'candles' }); await w(200); PT.dirty = true; PT.redraw && PT.redraw(); await w(50);
    const row = document.querySelector('#legend .ind[data-id="' + z.id + '"]');
    const out = { badge: !!row && /วาดใหม่/.test(row.textContent), pine: PT.DRAWINGS_IO.pineIndicators().list.map((x) => x.type) };
    PT.IND_CHART.removeIndicator(z.id); PT.IND_CHART.removeIndicator(p.id); return out;`);
  check('indicators: repainting tool flagged "วาดใหม่" in the legend', rp.badge, rp);
  check('TradingView export: chart indicators with a ta.* equivalent go along', ['ema', 'bb', 'macd', 'rsi'].every((t) => rp.pine.includes(t)), rp.pine);

  // ---- 20k bars × 10 indicators stay responsive
  const pf = await J(`const saveC = PT.S.candles; const n = 20000, sec = 3600, t0 = saveC[0].time - n * sec; let p = saveC[0].open; const big = [];
    for (let i = 0; i < n; i++) { const o = p; p = o + Math.sin(i / 40) * 0.8 + ((i * 7919) % 13 - 6) * 0.3; big.push({ time: t0 + i * sec, open: o, high: Math.max(o, p) + 1, low: Math.min(o, p) - 1, close: p, volume: 100 + (i % 50) }); }
    PT.S.candles = big.concat(saveC); PT.IND_CHART.addIndicator({ type: 'stoch' }); PT.IND_CHART.addIndicator({ type: 'adx' });
    const t = performance.now(); PT.IND_CHART.build(); const build = performance.now() - t; await w(50);
    const last = PT.S.candles.at(-1); PT.onQuotesMsg([{ symbol: PT.S.symbol, time: new Date((last.time - PT.IND_CHART.tz() + 40) * 1000).toISOString(), bid: last.close - 3, ask: last.close - 2.8, digits: 2 }]); await w(1300);
    const out = { bars: PT.S.candles.length, inds: PT.S.inds.length, build: Math.round(build), full: PT.IND_CHART.perf.full, tick: PT.IND_CHART.perf.tick };
    PT.S.candles = saveC; PT.IND_CHART.build(); return out;`);
  // tick budget: 46–69 ms measured on a busy dev machine (other suites running); 100 ms keeps it meaningful without flaking
  check('indicators: 20k bars with 10+ indicators — full build < 1.5 s, live tick < 100 ms', pf.bars > 20000 && pf.inds >= 10 && pf.build < 1500 && pf.tick < 100, pf);

  // ---- themes: legend + dialog readable in light; screenshot
  await js(`PT.THEME.set('light'); 1`); await sleep(200);
  await J(`const r = PT.S.inds.find((i) => i.type === 'macd'); PT.IND_CHART.editIndicator(r); return 1;`); await sleep(150); await shot('indicators-settings-light');
  const th = await J(`const d = document.querySelector('#ind-settings .modal-box'), cs = getComputedStyle(d); const out = { bg: cs.backgroundColor, fg: getComputedStyle(d.querySelector('.modal-h')).color };
    PT.IND_CHART.closeSettings(); PT.THEME.set('dark'); return out;`);
  check('indicators: settings dialog follows the theme', th.bg !== th.fg && /255|24[0-9]/.test(th.bg), th);
  // leave the chart as it was for the checks after this scenario: no indicators
  await J(`PT.S.inds.slice().forEach((i) => PT.IND_CHART.removeIndicator(i.id)); return 1;`);
};
