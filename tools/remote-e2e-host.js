// Local e2e helper: runs the real remote host (gen/main/remote.js) with SYNTHETIC quotes — no MT5, no real account.
// Usage: npm run build:core && npm run build:www && node tools/remote-e2e-host.js [port]
// Serves www/ at http://127.0.0.1:<port>/app/ and prints a fresh pairing code to stdout (a one-time, 2 minute code; keep it out of logs/git).
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.PT_LOG_DIR = os.tmpdir();
const { createRemote } = require('../gen/main/remote.js');
const { createRemoteStore } = require('../gen/main/remote-store.js');
const port = +process.argv[2] || 19990, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-e2e-'));
const fakeCrypto = { available: () => true, encrypt: (s) => Buffer.from('ENC1:' + [...s].reverse().join('')), decrypt: (b) => [...b.toString().slice(5)].reverse().join('') };
const px = { XAUUSD: 2350, EURUSD: 1.0850 };
const mk = (symbol) => { const p = px[symbol], digits = symbol === 'EURUSD' ? 5 : 2; return { symbol, time: new Date().toISOString(), bid: +p.toFixed(digits), ask: +(p + (symbol === 'EURUSD' ? 0.0001 : 0.3)).toFixed(digits), digits, spread: 3, change: 0, changePct: 0 }; };
const hooks = {
  quotes: () => ({ XAUUSD: mk('XAUUSD'), EURUSD: mk('EURUSD') }), symbols: () => ['XAUUSD', 'EURUSD'],
  status: () => ({ version: 'e2e', connected: true, symbols: ['XAUUSD', 'EURUSD'], mt5: { connected: true, login: 1234567, broker: 'SYNTHETIC DEMO', server: 'Demo-Server' } }),
  positions: async () => ({ positions: [] }), deals: async () => [],
};
const R = createRemote({ hooks, store: createRemoteStore({ file: path.join(dir, 'remote.json'), crypto: fakeCrypto }), log: { info() {}, warn() {}, error() {} }, addresses: () => ['127.0.0.1'], wwwRoot: path.join(__dirname, '..', 'www') });
R.start({ enabled: true, port }).then((ok) => {
  if (!ok) { console.error('host did not start'); process.exit(1); }
  setInterval(() => { for (const s of Object.keys(px)) { px[s] *= 1 + (Math.random() - 0.5) * 0.0004; R.push(mk(s)); } }, 400);
  const p = R.pairStart();
  console.log('URL http://127.0.0.1:' + port + '/app/');
  console.log('CODE ' + p.code);
  setInterval(() => {}, 1 << 30);
});
