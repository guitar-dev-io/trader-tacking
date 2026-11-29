// Export/import of drawings (src/core/drawings-io.ts) and the TradingView Pine Script export (src/core/pine-export.ts).
const { test } = require('node:test');
const assert = require('node:assert');
const IO = require('../../gen/drawings-io.js'), PINE = require('../../gen/pine-export.js');

const TZ_BKK = 7 * 3600, TZ_LON = 0;
const T0 = 1795600000;                       // a UTC time
const sample = (tz) => [
  { id: 1, type: 'trend', pts: [{ time: T0 + tz, price: 3550 }, { time: T0 + 3600 + tz, price: 3575.5 }], color: '#2962ff', label: 'แนวต้าน "หลัก"' },
  { id: 2, type: 'hline', pts: [{ time: 0, price: 3600 }], color: '#f5a623' },
  { id: 3, type: 'text', pts: [{ time: T0 + 1800 + tz, price: 3560 }], text: 'Entry ตรงนี้\nSL ใต้ low', size: 18, bold: true, color: '#ffffff' },
  { id: 4, type: 'rect', pts: [{ time: T0 + tz, price: 3540 }, { time: T0 + 7200 + tz, price: 3530 }], color: '#26a69a' },
  { id: 9, type: 'trend', pts: [{ time: T0 + tz, price: 1 }, { time: T0 + 60 + tz, price: 2 }], claude: true },   // Claude's: not exported
];

test('export stores UTC times and drops auto drawings; import into another timezone lands on the same candles', () => {
  const f = IO.makeFile({ symbols: { XAUUSD: sample(TZ_BKK) }, symbol: 'XAUUSD', timeframe: '5m', tz: TZ_BKK, app: '2.16.3', now: new Date('2026-11-29T00:00:00Z') });
  assert.equal(f.format, 'price-tracker-drawings'); assert.equal(f.version, 1); assert.equal(f.tzOffset, TZ_BKK);
  assert.equal(f.symbols.XAUUSD.length, 4, 'claude drawing left out');
  assert.equal(f.symbols.XAUUSD[0].pts[0].time, T0, 'UTC in the file');
  assert.equal(f.symbols.XAUUSD[1].pts[0].time, 0, '"any time" stays 0');
  assert.equal(IO.fileName(f), 'drawings-XAUUSD-2026-11-29.json');
  const back = IO.parseFile(JSON.stringify(f)); assert.ok(back.ok);
  const lon = IO.toChart(IO.forSymbol(back.file, 'xauusd'), TZ_LON);
  assert.deepEqual(lon, sample(TZ_LON).slice(0, 4), 'same drawings, shifted to the London chart');
  const bkk = IO.toChart(back.file.symbols.XAUUSD, TZ_BKK);
  assert.deepEqual(bkk, sample(TZ_BKK).slice(0, 4), 'round trip in the same timezone is identical');
});

test('parseFile rejects bad files and drops malformed drawings', () => {
  assert.equal(IO.parseFile('not json').ok, false);
  assert.equal(IO.parseFile('{"format":"other"}').ok, false);
  assert.match(IO.parseFile(JSON.stringify({ format: 'price-tracker-drawings', version: 9, symbols: {} })).error, /ใหม่กว่า/);
  assert.equal(IO.parseFile(JSON.stringify({ format: 'price-tracker-drawings', version: 1 })).ok, false);
  const r = IO.parseFile(JSON.stringify({ format: 'price-tracker-drawings', version: 1, symbol: 'A', symbols: { A: [
    { id: 1, type: 'trend', pts: [{ time: 1, price: 2 }, { time: 3, price: 4 }] },
    { id: 2, type: 'nuke', pts: [{ time: 1, price: 2 }] },
    { id: 3, type: 'hline', pts: [{ time: 'x', price: 2 }] },
    { id: 4, type: 'rect' },
  ] } }));
  assert.ok(r.ok); assert.equal(r.file.symbols.A.length, 1); assert.equal(r.dropped, 3);
});

test('merge gives new ids and skips exact duplicates; forSymbol only crosses symbols on request', () => {
  let n = 100; const id = () => ++n;
  const cur = sample(0).slice(0, 2);
  const m = IO.merge(cur, sample(0).slice(0, 3), id);
  assert.equal(m.added, 1); assert.equal(m.skipped, 2); assert.equal(m.list.length, 3); assert.equal(m.list[2].id, 101);
  const f = IO.makeFile({ symbols: { EURUSD: sample(0).slice(0, 1) }, symbol: 'EURUSD', timeframe: '1h', tz: 0, app: 'x' });
  assert.equal(IO.forSymbol(f, 'XAUUSD'), null);
  assert.equal(IO.forSymbol(f, 'XAUUSD', true).length, 1);
  assert.equal(IO.countDrawings(f), 1);
});

test('pine: colours and strings', () => {
  assert.equal(PINE.pineColor('#2962ff'), 'color.new(#2962ff, 0)');
  assert.equal(PINE.pineColor('#2962ff80'), 'color.new(#2962ff, 50)');
  assert.equal(PINE.pineColor('#fff', 85), 'color.new(#ffffff, 85)');
  assert.equal(PINE.pineColor('rgba(38,166,154,0.25)'), 'color.new(#26a69a, 75)');
  assert.equal(PINE.pineString('a "b"\nc\\d'), '"a \\"b\\"\\nc\\\\d"');
});

test('pine: every tool kind maps to the expected calls at UTC ms times', () => {
  const utc = (d) => IO.toUtc([d], 0, true)[0];
  const all = [
    { id: 1, type: 'trend', pts: [{ time: T0, price: 1 }, { time: T0 + 60, price: 2 }], color: '#2962ff' },
    { id: 2, type: 'ray', pts: [{ time: T0, price: 1 }, { time: T0 + 60, price: 2 }] },
    { id: 3, type: 'hline', pts: [{ time: 0, price: 3600 }] },
    { id: 4, type: 'vline', pts: [{ time: T0, price: 3600 }] },
    { id: 5, type: 'rect', pts: [{ time: T0, price: 10 }, { time: T0 + 600, price: 5 }], color: '#26a69a' },
    { id: 6, type: 'fib', pts: [{ time: T0, price: 100 }, { time: T0 + 600, price: 200 }], reverse: true },
    { id: 7, type: 'fibext', pts: [{ time: T0, price: 100 }, { time: T0 + 60, price: 200 }, { time: T0 + 120, price: 150 }] },
    { id: 8, type: 'long', pts: [{ time: T0, price: 100 }, { time: T0 + 6000, price: 90 }], rr: 2 },
    { id: 9, type: 'text', pts: [{ time: T0, price: 1 }], text: 'สวัสดี "x"\nบรรทัด 2', size: 24, bold: true },
    { id: 10, type: 'callout', pts: [{ time: T0, price: 1 }], text: 'Entry', off: { dx: 40, dy: -40 } },
    { id: 11, type: 'arrowUp', pts: [{ time: T0, price: 1 }] },
    { id: 12, type: 'brush', pts: [{ time: T0, price: 1 }, { time: T0 + 60, price: 2 }, { time: T0 + 120, price: 1.5 }] },
    { id: 13, type: 'channel', pts: [{ time: T0, price: 1 }, { time: T0 + 60, price: 2 }, { time: T0, price: 3 }] },
    { id: 14, type: 'trend', pts: [{ time: 0, price: 1 }, { time: 0, price: 2 }] },
  ].map(utc);
  const r = PINE.toPine(all, { symbol: 'XAUUSD', fibLevels: [0, 0.5, 1, 1.618], fibExtLevels: [1, 1.618], fibColor: () => '#ff9800', digits: 2, barSec: 300 });
  const c = r.code;
  assert.ok(c.startsWith('//@version=6\n'));
  assert.match(c, /indicator\("Price Tracker drawings – XAUUSD", overlay=true, max_lines_count=500, max_boxes_count=500, max_labels_count=500, max_polylines_count=100\)/);
  assert.match(c, /if barstate\.islastconfirmedhistory/);
  const t = String(T0 * 1000);
  assert.ok(c.includes(`line.new(${t}, 1, ${String((T0 + 60) * 1000)}, 2, xloc=xloc.bar_time, extend=extend.none, color=color.new(#2962ff, 0)`), 'trend');
  assert.match(c, /extend=extend\.right/, 'ray');
  assert.match(c, /line\.new\(bar_index - 1, 3600, bar_index, 3600, xloc=xloc\.bar_index, extend=extend\.both/, 'hline');
  assert.match(c, new RegExp(`line\\.new\\(${t}, close, ${t}, close \\+ syminfo\\.mintick, xloc=xloc\\.bar_time, extend=extend\\.both`), 'vline');
  assert.ok(c.includes(`box.new(${t}, 10, ${String((T0 + 600) * 1000)}, 5, xloc=xloc.bar_time, border_color=color.new(#26a69a, 0), border_width=1, bgcolor=color.new(#26a69a, 85))`), 'rect');
  assert.match(c, /"1\.618 \(261\.80\)"/, 'reverse fib: 1.618 projects past the end (100 + 100×1.618)');
  assert.match(c, /"161\.8% \(311\.80\)"/, 'fib extension: 150 + 100×1.618');
  assert.match(c, /"Target 120\.00 \(20\.00%\) · 2\.00R"/, 'long target = e + (e − sl) × rr');
  assert.match(c, /"Stop 90\.00 \(-10\.00%\)"/);
  assert.ok(c.includes('"สวัสดี \\"x\\"\\nบรรทัด 2"'), 'text escaped');
  assert.match(c, /size=size\.huge, textalign=text\.align_left, text_formatting=text\.format_bold/);
  assert.match(c, /style=label\.style_label_down, .*"Entry"|"Entry".*style=label\.style_label_down/, 'callout');
  assert.match(c, /style=label\.style_arrowup/);
  assert.match(c, /polyline\.new\(array\.from\(chart\.point\.from_time\(/);
  assert.equal((c.match(/\/\/ 13\. channel/g) || []).length, 1);
  assert.match(c, /\/\/ skipped trend: needs two dated points/);
  assert.deepEqual(r.skipped, ['trend: needs two dated points']);
  assert.ok(r.counts.lines > 10 && r.counts.boxes === 3 && r.counts.polylines === 1);
});

test('pine: snapshot of a small script', () => {
  const r = PINE.toPine([{ id: 1, type: 'trend', pts: [{ time: 1795600000, price: 3550 }, { time: 1795603600, price: 3575.5 }], color: '#2962ff', label: 'แนวต้าน' }],
    { symbol: 'XAUUSDbrex.', fibLevels: [], fibExtLevels: [], now: new Date('2026-11-29T12:00:00Z') });
  assert.equal(r.code, [
    '//@version=6',
    '// Generated by Price Tracker 2026-11-29 12:00 UTC for XAUUSDbrex. — times are UTC (xloc.bar_time).',
    '// Add to a chart of the same symbol. These are script drawings: hide or remove them through this indicator.',
    'indicator("Price Tracker drawings – XAUUSDbrex.", overlay=true, max_lines_count=500, max_boxes_count=500, max_labels_count=500)',
    '',
    '// draw once, on the last confirmed bar (the bar before the live one, or the last bar when the market is closed)',
    'if barstate.islastconfirmedhistory',
    '    // 1. trend — แนวต้าน',
    '    line.new(1795600000000, 3550, 1795603600000, 3575.5, xloc=xloc.bar_time, extend=extend.none, color=color.new(#2962ff, 0), style=line.style_solid, width=2)',
    '    label.new(1795601800000, 3562.75, "แนวต้าน", xloc=xloc.bar_time, style=label.style_label_down, color=color.new(#000000, 100), textcolor=color.new(#2962ff, 0), size=size.normal, textalign=text.align_center)',
    '',
  ].join('\n'));
  assert.match(PINE.toPine([], { symbol: 'X', fibLevels: [], fibExtLevels: [] }).code, /int nothingToDraw = 0/);
});
