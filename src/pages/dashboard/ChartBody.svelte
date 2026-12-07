<script lang="ts">
  import * as LightweightCharts from 'lightweight-charts';
  import type { CandlestickData, UTCTimestamp } from 'lightweight-charts';
  // Live candlestick chart of one symbol/timeframe (lightweight-charts), fed by the shared slot feed (feeds.ts).
  import { onMount } from 'svelte';
  import { fitChart } from '../../chart/fit';
  import { TC, theme } from '../../state';
  import { UP, DOWN, TZ } from '../../app/app-core';
  import { chartThemeOptions } from '../../chart/chart';
  import { CandleCountdown } from '../../chart/countdown';
  import { acquire, release, type Candle, type Feed } from './feeds';
  import { cleanBars, isValidBar } from '../../core/candles';
  import { TFS } from '../../app/app-core';
  import { AN } from '../../legacy/core';
  import { linkChart } from '../../chart/link';
  import { attachDrawings } from '../../chart/widget-drawings';
  import { allHidden, loadDrawingsFor, onDrawingsChange, onVisibilityChange } from '../../chart/drawings';
  import { defaultOverlayTfs, htfOverlay, normGroup } from '../../core/mtf-link';
  import { MAX, guessDigits, quote, tfOf, type WidgetCfg } from './model.svelte';

  let { w, onhead }: { w: WidgetCfg; onhead: (px: number | null, ch: number | null) => void } = $props();

  let host: HTMLElement;
  let msg = $state('กำลังโหลด…'), msgHidden = $state(false), refOn = $state(false);
  // "drawings hidden" badge: hide-all is on and this symbol has drawings
  let drawHidden = $state(allHidden()), nDraw = $state(0);

  onMount(() => {
    const o = w.opts, dg = () => guessDigits(o.symbol);
    const ch = LightweightCharts.createChart(host, { autoSize: true, ...chartThemeOptions(10),
      timeScale: { borderColor: TC().border, timeVisible: +o.tf < 5, secondsVisible: false, rightOffset: 4, barSpacing: 6 },
      rightPriceScale: { borderColor: TC().border, scaleMargins: { top: 0.12, bottom: 0.08 } }, handleScale: { axisPressedMouseMove: false } });
    const ser = ch.addSeries(LightweightCharts.CandlestickSeries, { upColor: UP, downColor: DOWN, borderVisible: false, wickUpColor: UP, wickDownColor: DOWN,
      priceFormat: { type: 'price', precision: dg(), minMove: 1 / 10 ** dg() } });
    // the bars exactly as handed to the series (logical index = array index): the drawing layer maps time ↔ x with them
    let shownBars: Candle[] = [], shownTimes: number[] = [];
    let shown = 0, alive = true, feedNow: Feed | null = null;
    // time left in the running bar, under the last-price label (small; chart settings → นับถอยหลังปิดแท่ง)
    const cd = new CandleCountdown({
      barOpen: () => { const c = feedNow && feedNow.candles[feedNow.candles.length - 1]; return c ? c.time - TZ : null; },
      tfSec: () => tfOf(o.tf).sec, symbol: () => (quote(o.symbol) || { symbol: o.symbol }).symbol, account: () => (feedNow && feedNow.acc) || undefined,
    }, 10);
    ser.attachPrimitive(cd);
    function head(feed: Feed) {
      const a = feed.candles, last = a[a.length - 1], q = feed.src === 'ref' ? null : quote(o.symbol);
      const px = q ? q.bid : last && last.close;
      let c2: number | null = q && q.changePct != null ? q.changePct : null;
      if (c2 == null && a.length > 1) { const dayStart = a.find((c) => c.time >= Math.floor((last.time - TZ) / 86400) * 86400 + TZ) || a[0]; c2 = ((last.close - dayStart.open) / dayStart.open) * 100; }
      onhead(px, c2);
    }
    function update(feed: Feed, full?: boolean) {
      if (!alive) return;
      if (feed.err && !feed.candles.length) { msg = feed.err; msgHidden = false; return; }
      if (!feed.candles.length) return;
      feedNow = feed; refOn = feed.src === 'ref';
      msgHidden = true;
      if (full || !shown) { const data = cleanBars(feed.candles.slice(-400)); ser.setData(data as CandlestickData<UTCTimestamp>[]); shownBars = data; shownTimes = data.map((c) => c.time); shown = feed.candles.length; ch.timeScale().scrollToRealTime(); }
      else { const last = feed.candles[feed.candles.length - 1]; if (isValidBar(last)) { ser.update(last as CandlestickData<UTCTimestamp>); if (last.time !== shownTimes[shownTimes.length - 1]) { shownTimes = [...shownTimes, last.time]; shownBars = [...shownBars, last]; } else shownBars[shownBars.length - 1] = last; } }
      // lowest drawn price, read by the UI suite (zero-bars scenario)
      host.dataset.low = String(Math.min(...ser.data().map((b: any) => b.low)));
      head(feed);
      dl.dirty();
    }
    // drawings of this symbol (shared with the main chart and the other widgets), drawn and edited on this chart
    const dl = attachDrawings({ id: w.id, host, chart: ch, series: () => ser, symbol: o.symbol, digits: dg, bars: () => shownBars, sec: () => tfOf(o.tf).sec });
    nDraw = loadDrawingsFor(o.symbol).length;
    const offDraw = onDrawingsChange((sym) => { if (sym === o.symbol) nDraw = loadDrawingsFor(sym).length; });
    const offVis = onVisibilityChange((h) => { drawHidden = h; });
    const f = acquire(o.symbol, o.tf, w.id, { update }, o.acc || '');
    // link group (A/B/C): time range + crosshair follow the other charts of the group; the symbol is applied to the
    // widget's options by the dashboard (index.ts), which rebuilds this body
    const link = linkChart({ id: w.id, group: () => normGroup(w.opts.link), chart: ch, series: () => ser, sec: () => tfOf(o.tf).sec,
      times: () => shownTimes, offset: () => TZ });
    // higher-timeframe zones / structure as faded price lines labelled with the TF (closed HTF bars only)
    const htfTf = o.htf ? (defaultOverlayTfs(TFS, tfOf(o.tf).sec)[0] || null) : null;
    let htfLines: any[] = [], htfKey = '';
    function htfUpdate(hf: Feed) {
      if (!alive || !htfTf) return;
      const hb = hf.candles.slice(0, -1), lastB = hb[hb.length - 1];
      const key = lastB ? `${hb.length}:${lastB.time}` : ''; if (key === htfKey) return; htfKey = key;
      for (const l of htfLines) { try { ser.removePriceLine(l); } catch (_) { /* gone */ } }
      htfLines = [];
      if (hb.length < 50) return;
      const D = htfOverlay(AN.analyze(hb, { swingLen: 5, digits: dg() }), hb, htfTf.label, 4);
      const pl = (price: number, color: string, title: string, style: number) => htfLines.push(ser.createPriceLine({ price, color, lineWidth: 1, lineStyle: style, axisLabelVisible: false, title }));
      for (const z of D.zones) { const c = (z.kind === 'support' ? UP : DOWN) + '66'; pl(z.top, c, z.label, 2); pl(z.bottom, c, '', 2); }
      for (const l of D.levels) pl(l.price, '#ce93d866', l.label, 3);
      host.dataset.htf = String(htfLines.length);
    }
    const hfeed = htfTf ? acquire(o.symbol, htfTf.type, w.id + ':htf', { update: htfUpdate }) : null;
    if (hfeed && hfeed.candles.length) htfUpdate(hfeed);
    if (!f) msg = `กราฟสดได้สูงสุด ${MAX} กราฟพร้อมกัน — ลบกราฟอื่นก่อน`;
    if (f && f.candles.length) update(f, true);
    host.addEventListener('pt-fit', () => { const r = fitChart(ch, ser.data().length); if (r) host.dataset.fitTo = String(r.to); });
    let first = true;
    const unsub = theme.subscribe(() => { if (first) { first = false; return; } ch.applyOptions(chartThemeOptions(10)); ser.applyOptions({ upColor: UP, downColor: DOWN, wickUpColor: UP, wickDownColor: DOWN }); dl.dirty(); });
    return () => { dl.dispose(); offDraw(); offVis(); alive = false; unsub(); link.dispose(); release(w.id); release(w.id + ':htf'); try { ser.detachPrimitive(cd); } catch (_) { /* gone */ } try { ch.remove(); } catch (_) { /* already removed */ } };
  });
</script>

<div class="wd-cv absolute inset-0 z-0 [&.crosshair-tool]:cursor-crosshair" bind:this={host}></div><div class="wd-msg pointer-events-none absolute inset-0 z-[5] flex items-center justify-center p-3 text-center text-sm text-muted-foreground" class:hidden={msgHidden}>{msg}</div>{#if refOn}<div class="wd-ref" role="status" title="MT5 ปิดอยู่ — แสดงราคาอ้างอิงจาก Binance (ตั้งค่า → แหล่งราคา)">ราคาอ้างอิง (Binance) — ไม่ใช่ราคาโบรกเกอร์</div>{/if}{#if drawHidden && nDraw}<div class="wd-dh pointer-events-none absolute bottom-8 left-1.5 z-[3] rounded-[5px] border bg-panel px-1.5 py-px text-[10.5px] font-semibold text-muted-foreground" role="status" title="กด ซ่อน/แสดงรูปวาด ด้านบน หรือรูปตาในแถบเครื่องมือ">รูปวาดซ่อนอยู่</div>{/if}
