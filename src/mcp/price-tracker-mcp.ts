// Price Tracker — MCP server for Claude (Claude Desktop / Claude Code).
// Speaks the Model Context Protocol over stdio (newline-delimited JSON-RPC 2.0) and forwards tool calls to the
// Price Tracker app's local API (127.0.0.1). No dependencies: run it with Node, or with the app itself:
//   ELECTRON_RUN_AS_NODE=1 "/Applications/Price Tracker.app/Contents/MacOS/Price Tracker" price-tracker-mcp.js
// Source: src/mcp/price-tracker-mcp.ts → gen/main/price-tracker-mcp.js (one file, no imports but Node's http);
// the app copies it to <userData>/claude/ when the user connects Claude.
// Env: PT_API_URL (default http://127.0.0.1:8787), PT_API_TOKEN (the token shown in the app's API settings).
import * as http from 'node:http';

const API = (process.env.PT_API_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const TOKEN = process.env.PT_API_TOKEN || '';
const VERSION = '1.0.0';

type Json = Record<string, unknown>;
type Args = Record<string, unknown>;
interface ToolResult { content: { type: string; text?: string; data?: string; mimeType?: string }[]; isError?: boolean }
interface Tool { name: string; description: string; inputSchema: Json; run(a: Args): Promise<unknown> }

function call(method: string, path: string, body?: unknown): Promise<Json> {
  return new Promise((resolve, reject) => {
    const u = new URL(API + path);
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method,
      headers: { ...(TOKEN ? { Authorization: 'Bearer ' + TOKEN } : {}), ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) },
      timeout: 30000 }, (res) => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', (d: string) => (b += d));
      res.on('end', () => {
        let j: Json; try { j = b ? JSON.parse(b) as Json : {}; } catch (_) { j = { raw: b }; }
        if ((res.statusCode || 0) >= 400) reject(new Error(String((j && j.error) || 'HTTP ' + res.statusCode))); else resolve(j);
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e: NodeJS.ErrnoException) => reject(new Error(e.code === 'ECONNREFUSED'
      ? 'ต่อแอป Price Tracker ไม่ได้ (' + API + ') — เปิดแอป Price Tracker บน Mac ค้างไว้ ถ้าเปิดอยู่แล้วให้ไปที่ ⚙ ตั้งค่า → Claude ดูว่า "ช่องเชื่อมต่อในเครื่อง: พร้อม" (กด "เพิ่มใน Claude Desktop" ใหม่ได้)' : e.message)));
    if (data) req.write(data);
    req.end();
  });
}
const cmd = (name: string, args?: Args): Promise<Json> => call('POST', '/api/cmd/' + name, args || {});

const POINT = { type: 'object', properties: { time: { description: 'UTC unix seconds or ISO time (optional: defaults spread over recent bars)', type: ['number', 'string'] }, price: { type: 'number' } }, required: ['price'] };
const TOOLS: Tool[] = [
  { name: 'get_status', description: 'Connection status of the Price Tracker app (data source, connected, logged in, current symbol).', inputSchema: { type: 'object', properties: {} },
    run: async () => ({ status: await call('GET', '/api/status'), chart: await cmd('view') }) },
  { name: 'get_quotes', description: 'Latest bid/ask for the watchlist, or one symbol.', inputSchema: { type: 'object', properties: { symbol: { type: 'string' } } },
    run: (a) => call('GET', a.symbol ? '/api/quotes/' + encodeURIComponent(String(a.symbol)) : '/api/quotes') },
  { name: 'open_chart', description: 'Switch the app chart to a symbol and/or timeframe (1m,5m,15m,1H,4H,1D,1W) and wait for candles. Other chart tools read whatever chart is open.',
    inputSchema: { type: 'object', properties: { symbol: { type: 'string' }, timeframe: { type: 'string', enum: ['1m', '5m', '15m', '1H', '4H', '1D', '1W'] } } },
    run: (a) => cmd('open_chart', a) },
  { name: 'get_candles', description: 'OHLC candles of the open chart (UTC unix seconds). The last candle is still forming.', inputSchema: { type: 'object', properties: { limit: { type: 'number', description: '1-2000, default 200' } } },
    run: (a) => cmd('candles', a) },
  { name: 'get_chart_screenshot', description: 'A PNG picture of the chart exactly as the user sees it (with drawings and overlays).', inputSchema: { type: 'object', properties: {} },
    run: async (): Promise<ToolResult> => { const r = await call('GET', '/api/screenshot'); return { content: [{ type: 'image', data: String(r.data), mimeType: String(r.mimeType) }, { type: 'text', text: JSON.stringify(r.view) }] }; } },
  { name: 'get_analysis', description: 'Market structure of the open chart: trend, swings (HH/HL/LH/LL), last BOS/CHoCH, support/resistance zones, recent signals with walk-forward stats.', inputSchema: { type: 'object', properties: {} },
    run: () => cmd('analysis') },
  { name: 'get_indicator', description: 'READ-ONLY. Technical indicator values on the open chart (100+ built in: SMA/EMA/HMA…, Ichimoku, SuperTrend, ADX, RSI, MACD, Stochastic, Bollinger, ATR, VWAP, OBV, pivots, …). No arguments: the indicators on the user\'s chart (id, type, params) and the list of available types with default inputs. id: values of an indicator on the chart. type + params: compute any indicator, e.g. {type:"rsi", params:{period:14}}. bars = how many recent bars (default 5, max 500). symbol: must be the open chart (use open_chart first). Times are UTC unix seconds; the last bar is still forming. Volume indicators use MT5 tick volume. Repainting tools (ZigZag, Fractals, LinReg channel, Volume Profile) are flagged.',
    inputSchema: { type: 'object', properties: { id: { type: 'number' }, type: { type: 'string' }, params: { type: 'object' }, bars: { type: 'number' }, symbol: { type: 'string' } } },
    run: (a) => cmd('indicator', a) },
  { name: 'get_bounce_zones', description: 'Bounce finder: ranked buy/sell reaction zones (order block, FVG, S/R, Fibo pocket) with entry/SL/TP/RR, live status, reasons and historical bounce rates; plus liquidity pools (equal highs/lows, PDH/PDL, stop clusters) and recent sweeps.', inputSchema: { type: 'object', properties: {} },
    run: () => cmd('bounce') },
  { name: 'draw_on_chart', description: 'Draw on the user\'s chart to explain an idea. Types: hline(1 point), trend/ray/rect/fib/long/short(2 points), fibext(3), text/callout/arrowUp/arrowDown(1). callout = a note box pointing at the point (good for "entry here"). label puts a caption ON the shape. Drawings are marked as Claude\'s and can be removed with clear_claude_drawings.',
    inputSchema: { type: 'object', properties: {
      type: { type: 'string', enum: ['hline', 'trend', 'ray', 'rect', 'fib', 'fibext', 'text', 'callout', 'arrowUp', 'arrowDown', 'long', 'short'] },
      points: { type: 'array', items: POINT }, text: { type: 'string', description: 'for type=text/callout; may contain line breaks' }, fontSize: { type: 'number', description: 'text/callout: 12-24' }, bg: { type: 'boolean', description: 'text/callout: filled background' }, bold: { type: 'boolean' },
      label: { type: 'string', description: 'optional caption shown next to the drawing' },
      reverse: { type: 'boolean', description: 'fib only: true = first point is 0 and second is 1, so levels 1.272/1.618/2/2.618 project beyond the second point (targets)' }, color: { type: 'string', description: 'hex colour, e.g. #26a69a' } }, required: ['type', 'points'] },
    run: (a) => cmd('draw', a) },
  { name: 'clear_claude_drawings', description: 'Remove the drawings Claude added (the user\'s own drawings stay).', inputSchema: { type: 'object', properties: {} },
    run: () => cmd('clear_drawings', {}) },
  { name: 'calculate_position', description: 'Lot size calculator of the app: risk % (or $) of balance between entry and SL, optional scale-in entries (adds, spacing, mode avg|pyramid). Fills the app\'s calculator tab too.',
    inputSchema: { type: 'object', properties: { side: { type: 'string', enum: ['buy', 'sell'] }, entry: { type: 'number' }, sl: { type: 'number' }, tp1: { type: 'number' }, tp2: { type: 'number' },
      balance: { type: 'number' }, riskPct: { type: 'number' }, adds: { type: 'number' }, spacing: { type: 'number' }, mode: { type: 'string', enum: ['avg', 'pyramid'] },
      account: { type: 'string', enum: ['auto', 'std', 'cent'], description: 'cent = cent account: balance in USC (100 USC = $1), lots are cent lots (1.00 = 0.01 standard lot)' } }, required: ['side', 'entry', 'sl'] },
    run: (a) => cmd('plan', a) },
  { name: 'measure_performance', description: 'Measure how fast the app is on this Mac: start-up time to first price, CPU architecture / Rosetta, network ping, and timings of analysis, bounce finder, chart redraw, cache read and frame time on the open chart.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => {
      const t0 = Date.now(); const st = await call('GET', '/api/status'); const apiMs = Date.now() - t0;
      const t1 = Date.now(); const p = await cmd('perf'); const cmdMs = Date.now() - t1;
      return { app: { version: st.version, arch: st.arch, rosetta: st.rosetta, secondsToFeedReady: st.bootSec, source: st.source, connected: st.connected, net: st.net }, apiRoundTripMs: apiMs, perfCommandMs: cmdMs, chart: p };
    } },
  { name: 'get_news', description: 'Latest market headlines the app collects (FXStreet, Investing.com forex/commodities, Federal Reserve, ECB, US BLS) with source, time and link. (No economic calendar: the Forex Factory terms forbid redistributing its feed, the news tab of the app opens forexfactory.com/calendar instead.) relevant=true keeps headlines about the open symbol (and official releases).',
    inputSchema: { type: 'object', properties: { relevant: { type: 'boolean' }, limit: { type: 'number' }, symbol: { type: 'string' } } },
    run: (a) => cmd('news', a) },
  { name: 'get_alerts', description: 'READ-ONLY. The user\'s smart alerts in the app: the rules (zone entry, BOS/CHoCH, liquidity sweep, candle pattern at a zone, RSI cross, session open, spread spike, price, pre-news) with on/off, one-shot/repeat, cooldown and when each last fired, plus the recently fired alerts (UTC time, symbol, timeframe, price, Thai title and reason). activeOnly=true lists only enabled rules; limit = how many fired alerts (default 20). Alerts only notify; nothing is traded.',
    inputSchema: { type: 'object', properties: { activeOnly: { type: 'boolean' }, limit: { type: 'number' } } },
    run: (a) => cmd('alerts', a) },
  { name: 'get_my_positions', description: 'READ-ONLY. The user\'s own MT5 account (when MT5 is the data source and the EA is v2+): balance/equity/margin, open positions (symbol, buy/sell, volume, open price, SL, TP, current price, floating profit) and pending orders. Times are UTC unix seconds. Nothing can be traded through this app.', inputSchema: { type: 'object', properties: {} },
    run: () => call('GET', '/api/positions') },
  { name: 'get_my_trade_history', description: 'READ-ONLY. The user\'s closed/opened deals from MT5 history (entry in/out, side, volume, price, profit, commission, swap, UTC time, position id) for the last N days.', inputSchema: { type: 'object', properties: { days: { type: 'number', description: '1-365, default 7' } } },
    run: (a) => call('GET', '/api/deals?days=' + (Number(a.days) || 7)) },
  { name: 'get_my_trading_stats', description: 'READ-ONLY. The user\'s trading journal built from their MT5 history (stored on their computer): net profit, win rate, profit factor, expectancy, lots traded, max drawdown, consecutive wins/losses, best/worst day, and breakdowns by month, week, day (last 60), symbol, buy/sell, weekday and session. Deposits/withdrawals are excluded from results. Also the user\'s own notes per trade (journal v2): insights = results grouped by setup tag, emotion before entry, mistake and followed-plan yes/no (n, win rate, profit factor, net, average R multiple, small=true when fewer than 10 trades — do not draw conclusions from those), best/worst setup, trades opened without SL; recentTrades = the last 30 trades with R multiple (from the SL seen when the position opened) and the note (setups, reason, emotions, followed, mistakes, rating 1-5, lesson).', inputSchema: { type: 'object', properties: {} },
    run: () => call('GET', '/api/journal') },
  { name: 'add_symbol', description: 'Add a symbol to the watchlist (e.g. EURUSD, BTCUSD).', inputSchema: { type: 'object', properties: { symbol: { type: 'string' } }, required: ['symbol'] },
    run: (a) => call('POST', '/api/symbols', { symbol: a.symbol }) },
  { name: 'get_logs', description: 'Recent app log lines (connection problems etc.).', inputSchema: { type: 'object', properties: { limit: { type: 'number' }, level: { type: 'string', enum: ['info', 'warn', 'error'] } } },
    run: (a) => call('GET', `/api/logs?limit=${Number(a.limit) || 100}${a.level ? '&level=' + String(a.level) : ''}`) },
];

const INSTRUCTIONS = 'Tools for the Price Tracker app (a price-action learning/charting app that reads prices from your own MetaTrader 5 terminals, read-only). ' +
  'Typical flow: get_status → open_chart(symbol,timeframe) → get_chart_screenshot / get_analysis / get_bounce_zones → explain, and draw_on_chart to mark zones, levels or Fibonacci for the user. ' +
  'The app has no live trading: calculate_position is a calculator only. Explain in the user\'s language (often Thai). Analysis is educational, not investment advice.';

interface RpcMsg { jsonrpc?: string; id?: number | string | null; method?: string; params?: { protocolVersion?: string; name?: string; arguments?: Args } }
function send(m: unknown): void { process.stdout.write(JSON.stringify(m) + '\n'); }
async function onMessage(m: RpcMsg): Promise<void> {
  if (!m || m.jsonrpc !== '2.0') return;
  const reply = (result: unknown): void => { if (m.id != null) send({ jsonrpc: '2.0', id: m.id, result }); };
  const fail = (code: number, message: string): void => { if (m.id != null) send({ jsonrpc: '2.0', id: m.id, error: { code, message } }); };
  switch (m.method) {
    case 'initialize':
      return reply({ protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18', capabilities: { tools: {} },
        serverInfo: { name: 'price-tracker', version: VERSION }, instructions: INSTRUCTIONS });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const t = TOOLS.find((x) => x.name === (m.params && m.params.name));
      if (!t) return fail(-32602, 'unknown tool');
      try {
        const r = await t.run((m.params && m.params.arguments) || {});
        return reply(r && typeof r === 'object' && 'content' in r ? r : { content: [{ type: 'text', text: JSON.stringify(r, null, 1) }] });
      } catch (e) { return reply({ content: [{ type: 'text', text: 'Error: ' + (e as Error).message }], isError: true }); }
    }
    default:
      if (m.id != null && !String(m.method).startsWith('notifications/')) fail(-32601, 'method not found: ' + m.method);
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d: string) => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let m: RpcMsg; try { m = JSON.parse(line) as RpcMsg; } catch (_) { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); continue; }
    void onMessage(m);
  }
});
process.stdin.on('end', () => process.exit(0));
