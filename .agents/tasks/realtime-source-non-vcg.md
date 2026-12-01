# แหล่งราคา realtime สำหรับ mobile นอกเหนือจาก VCG WebTrader
Read-only investigation. ไม่แก้โค้ด ไม่แตะ merge state (`UU package.json`, `UU scripts/build-core.mjs` ยังค้างอยู่). ต่อยอดจาก `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/chart-no-signal-mobile.md`.

## สรุปคำตอบ
- **ทำได้ และโค้ดมีแม่แบบพร้อมแล้ว**: Demo source (`DEMO` ใน `src/app/extras.ts:29-88`) เป็น REST history + WebSocket tick ครบวงจรอยู่แล้ว การเพิ่ม source ใหม่ (สมมติชื่อ `rt`) คือการคัดลอกรูปแบบนี้ แล้วเพิ่ม `if (S.source === 'rt')` ในจุดที่ตอนนี้เช็ก `'demo'` ประมาณ 10 จุดใน 8 ไฟล์ (รายการในหัวข้อ A.3)
- **ไม่ต้องแก้ CSP / network allow-list สำหรับ web/Android**: `vite/app-plugin.mjs:24` ลบ `<meta CSP>` ออกจาก build web/Android และ `AndroidManifest.xml` มี `INTERNET` permission ส่วน `capacitor.config.json` ไม่มี allow-list โดเมน (ถ้าเปิด CSP กลับมาต้องเพิ่ม `connect-src`)
- **ตัวเลือกที่ตรงกับ "ทอง XAUUSD + forex realtime" จริง ๆ แทบไม่มีแบบฟรี**: ที่ยืนยันได้จากเอกสารทางการคือ Twelve Data (ฟรี: WebSocket ทดลอง 8 symbol, REST 800 req/วัน), OANDA v20 (ต้องมีบัญชี fxTrade/Practice, ฟรีค่า API), Massive/Polygon (ฟรีไม่ realtime ไม่มี WebSocket). ส่วนคริปโตใช้ Binance/Bybit/OKX ได้ฟรีไม่ต้อง key
- **คำแนะนำสั้น ๆ (ขึ้นกับคำตอบของผู้ใช้ข้อ C.2)**:
  1. ถ้าสนใจแต่คริปโต → ใช้ Binance ที่มีอยู่แล้ว (Demo) ไม่ต้องทำอะไรเพิ่ม
  2. ถ้าต้องการ XAUUSD/EURUSD/GBPUSD จริง และผู้ใช้มีหรือยอมเปิดบัญชี OANDA (Practice ก็พอ) → **OANDA v20** เป็นแหล่งที่ตรงที่สุด (ราคา CFD จริง, streaming)
  3. ถ้าไม่อยากมีบัญชีโบรกเกอร์ → **Twelve Data** แบบ BYO key (ผู้ใช้ใส่ key ของตัวเอง) เริ่มที่แพ็กฟรี แล้วอัปเกรดเป็น Pro เมื่อต้องการ stream เต็ม
- **ข้อจำกัดใหญ่ที่สุดคือ API key บนแอป client**: key ที่ฝังในแอป/เว็บถูกดึงออกได้ ทางที่ปลอดภัยคือ "ผู้ใช้ใส่ key ของตัวเอง" (BYO key) หรือมี proxy ของเราเอง (มีต้นทุน + ภาระเรื่อง license redistribution)

## A. Codebase: source ถูกสร้างแบบจำลองอย่างไร

### A.1 โครง source ปัจจุบัน
| ส่วน | ไฟล์ / symbol | หมายเหตุ |
|---|---|---|
| ชนิด source | `src/state.ts:88` `source: store.get('source', HAS_VCG ? 'vcg' : 'mt5')` คอมเมนต์ `'vcg' \| 'mt5' \| 'demo'` | เป็น string ธรรมดา ไม่มี union type ที่ compiler บังคับ |
| Demo (แม่แบบ) | `src/app/extras.ts` `DEMO = (() => {...})()` บรรทัด 29-88 คืน `{ requestChart, connect, stop, map }` | `requestChart` ดึง klines ผ่าน `fetchJSON` แล้วส่ง `{type:'chart', data:{symbol, history:{candles}}}` เข้า `onChartMsg`; `connect` เปิด WebSocket `…@ticker` + `…@kline_<iv>` แล้วเรียก `onQuotesMsg([...])` และ `onChartMsg({updates:{candles}})` |
| สลับ source | `src/app/extras.ts:90-98` `setSource(src)` | ล้าง `S.quotes`, เรียก `vcg.setSource` ถ้าไม่ใช่ demo, `DEMO.connect()` / `DEMO.stop()`, แล้ว `renderWatchlist/renderSourceSel/loadChart` |
| ตรวจ source ที่ใช้ไม่ได้ตอนเปิดแอป | `extras.ts:24-26`, `:113`, `:118-119` | ถ้า source ที่เก็บไว้ไม่ตรง capability → ตกไป `demo` (หรือ `vcg`/`mt5`) ต้องเพิ่ม `rt` เป็น source ที่ถูกต้อง ไม่เช่นนั้นจะถูกรีเซ็ตเป็น demo ทุกครั้งที่เปิดแอป |
| `<select>` ในหน้า "เพิ่มเติม" (มือถือ) | `extras.ts:100-108` `renderSourceSel` มี `<option value="demo">` | ต้องเพิ่ม option |
| Source pill + เมนู | `src/ui/setup/source-pill.ts` `info()` (บรรทัด 16: `S.source === 'demo'`) และ `menu()` (`it('demo', …)`) | ต้องเพิ่มข้อความสถานะและรายการเมนู |
| เลือก handler ของคำขอกราฟ | `src/app/app-data.ts:27` `chartReq()`: `S.source === 'demo' ? ui.demo!.requestChart : ui.ref && ui.ref.handles(...) ? ui.ref.requestChart : vcg.requestChart` | จุดสลับหลัก |
| รับข้อมูลจาก bridge | `app-data.ts:110` `vcg.onChart(...)` และ `:171` `vcg.onQuotes(...)` มี guard `S.source === 'demo'` ไม่ให้ bridge เข้ามาซ้อน | ต้องเพิ่ม `'rt'` ในทั้งสองจุด |
| tick → แท่ง | `app-data.ts:130-143` `tickToCandle(q)` ใช้ `q.bid` และ `tf().sec`; `onQuotesMsg` (`:150-169`) ต้องการ `{symbol,time,bid,ask,digits,spread,change,changePct}` | Provider ที่ส่งแต่ราคาเดียว (Twelve Data `price`) ต้องตั้ง `bid = ask = price`, `spread = 0` (Demo ทำแบบนี้เมื่อ ask ≤ bid: `ask > bid ? ask : bid`) |
| reference feed | `src/app/ref-feed.ts` — ทำงานเฉพาะ `S.source === 'mt5'` (`:142` `want = enabled && S.source === 'mt5' && …`), เฉพาะคริปโต (`refSymbol`), ใช้ Binance REST/WSS เหมือน Demo (`:22-23`) | **ไม่ใช่แม่แบบที่เหมาะ** เพราะผูกกับ MT5 และ chart-only; ใช้ดูเป็นตัวอย่าง badge ได้เท่านั้น |
| bridge | `src/platform/bridge.ts:220` `capabilities: { vcg: native, api:false, csv:false, files: !native }`, `:223` `requestChart`, `:227` `fetchJSON` = `fetch()` ธรรมดา | ไม่ต้องแก้ bridge สำหรับ source แบบ client-side (Demo ก็ไม่แตะ bridge ยกเว้น `fetchJSON`) |
| ที่อื่นที่เช็ก `'demo'` | `src/chart/mtf.ts:80-81,313`; `src/pages/dashboard/feeds.ts:27`; `src/core/data-trust.ts:96` (ชื่อแหล่งข้อมูลที่แสดง); `src/ui/setup/index.ts:20-21`; `src/ui/settings/Settings.svelte:329-332` (การ์ด source); `src/ui/connect/connect.ts:8` (type `CnAction`) และ `Connect.svelte`; `app-data.ts:207,216` | ต้องไล่ทีละจุด |

### A.2 CSP / network
- `index.html:5` มี CSP `default-src 'self'` (ไม่มี `connect-src` → บล็อก fetch/WebSocket ไปโดเมนอื่น) **แต่** `vite/app-plugin.mjs:24` ลบ meta นี้ออกใน build web/Android (`webHead`). ดังนั้น Demo เรียก `data-api.binance.vision` ได้ในมือถือ/เว็บ
- **เปิดอยู่ว่า**: build desktop (Electron) ยังมี CSP นี้ ผมไม่ได้อ่าน main process จึงไม่ทราบว่า Demo ทำงานบน desktop อย่างไร (open) — ไม่เกี่ยวกับ mobile
- `capacitor.config.json`: `CapacitorHttp.enabled = true` (ส่ง `fetch`/XHR ผ่าน native → ไม่ติด CORS บน Android WebView) และ `android.allowMixedContent = false` (ต้องใช้ `https://` / `wss://` เท่านั้น). WebSocket ไม่ผ่าน CapacitorHttp และ **ไม่มี CORS** แต่เซิร์ฟเวอร์อาจตรวจ `Origin` (open: ยังไม่ได้ทดสอบกับ provider ใด; origin ของ Capacitor Android คือ `https://localhost`)
- `AndroidManifest.xml` มี `INTERNET` permission, ไม่พบ `networkSecurityConfig`
- ใน plain browser (เว็บ) ต้องพึ่ง CORS ของ REST ของ provider เอง เพราะ `CapacitorHttp` ไม่ทำงาน

### A.3 รายการไฟล์/ฟังก์ชันที่ต้องแตะสำหรับ source ใหม่ `rt` (ยังไม่ลงมือ)
1. **ไฟล์ใหม่** `src/app/rt-source.ts` (หรือเพิ่มต่อท้าย `extras.ts` ตามแบบ DEMO): `requestChart(o, handler?)`, `connect()`, `stop()`, `map(symbol)`; ต้องรองรับ `o.slot` (`mtf` / dashboard) เหมือน `DEMO.requestChart`, รับ `limit`/`to`/`inclusive` (ใช้โหลดย้อนหลังที่ `app-data.ts:45`), reconnect 3 s, `setConn()` อัปเดต `#conn` / `#conn-text`
2. `src/app/extras.ts`: ขยาย guard `:24`, `:113`, `:118-119`; `setSource` `:90-98` (connect/stop); `renderSourceSel` `:104`; `CACHE.key` ใช้ `S.source` อยู่แล้วจึงแยก cache ให้เอง
3. `src/app/app-data.ts`: `chartReq` `:27`; guard `:110`, `:171`; `:207`, `:216`; ข้อความ timeout `:37` (ตอนนี้บอกให้ตรวจ MT5 EA ถ้าไม่ใช่ VCG — ผิดสำหรับ source ใหม่)
4. `src/ui/setup/source-pill.ts`: `info()` กับ `menu()`
5. `src/chart/mtf.ts:80-81,313` และ `src/pages/dashboard/feeds.ts:27`: เรียก `RT.requestChart` / `RT.connect` แทน `DEMO`
6. `src/core/data-trust.ts:96`: ชื่อแหล่งข้อมูล (ใช้แสดงความน่าเชื่อถือ)
7. `src/ui/setup/index.ts:20-21`, `src/ui/settings/Settings.svelte:329-332` (+ ที่เก็บ API key ถ้าเป็น BYO key), `src/ui/connect/connect.ts` / `Connect.svelte`: UI เลือก/ตั้งค่า source
8. `src/state.ts:88`: อัปเดตคอมเมนต์ชนิด source (ไม่มีการบังคับ type)
9. `src/ui/registry` (`ui.demo` ถูกกำหนดที่ `extras.ts:280`): เพิ่ม `ui.rt`
10. Tests: ยังไม่ได้อ่านโฟลเดอร์ `tests/` (open) ต้องดูว่ามี test ครอบ Demo อยู่หรือไม่ก่อนเขียนแผน
- **สิ่งที่ไม่ต้องแตะ**: `src/platform/bridge.ts`, native plugin `VcgWeb`, `ref-feed.ts`, `index.html` (CSP ถูกลบอยู่แล้วใน build มือถือ)
- **ข้อควรระวัง**: การทำชื่อ symbol mapping (`XAUUSD`→ รูปแบบของ provider, เช่น Twelve Data ใช้ `XAU/USD`) และ `digits` (Demo มี `digitsOf` ที่เดาจากชื่อ) ต้องมีตารางต่อ provider; timestamp ต้องเป็นวินาที UTC (`timeSeconds`) เพราะ `toCandle` / `TZ` ปรับ timezone ภายหลัง (`app-data.ts:49-55`, `:133`)

## B. ผู้ให้บริการข้อมูล
หมายเหตุ: หน้า pricing ของบางเจ้าโหลดแบบ selective ไม่ติด (Finnhub, Massive pricing, OANDA intro) จึงใช้ผลค้นหา/หน้า KB แทน และระบุว่า "open" ถ้ายืนยันจากหน้าทางการไม่ได้ ราคาและเงื่อนไขเปลี่ยนได้ ต้องเช็กซ้ำก่อนตัดสินใจ

| Provider | ฟรี / limit | Realtime / WebSocket | ครอบคลุม XAUUSD, EURUSD, GBPUSD, คริปโต | Key + CORS/WebView | Terms เรื่อง redistribution |
|---|---|---|---|---|---|
| **Twelve Data** | แพ็ก Basic ฟรี: 8 credits/นาที, 800/วัน; WebSocket ทดลอง 1 connection ไม่เกิน 8 symbol จากรายการ trial เท่านั้น ([pricing](https://twelvedata.com/pricing), [trial](https://support.twelvedata.com/en/articles/5335783-trial) อัปเดต 2026-11) | forex/crypto/US stocks realtime บนแพ็กฟรี; WebSocket เต็มต้อง **Pro จาก $99/เดือน** (610 API + 500 WS credits) ([docs](https://twelvedata.com/docs/websocket)). `wss://ws.twelvedata.com/v1/quotes/price?apikey=…` ส่งแค่ราคาเดียว ไม่มี bid/ask ใน payload ที่อ่านได้ | EURUSD/GBPUSD/คริปโต: ใช่ (หน้า pricing ระบุ forex+crypto realtime). **XAU/USD**: หน้า pricing ระบุ "Commodities market data" อยู่ในแพ็ก **Grow ขึ้นไป** ไม่ใช่ Basic → ทองบนแพ็กฟรี **open** (ต้องดูรายการ trial symbols ที่ [exchanges](https://twelvedata.com/exchanges)) | ต้องมี API key (ส่งใน query `apikey=` หรือ header `X-TD-APIKEY`). ผมไม่ได้ทดสอบ CORS ของ REST (open) | แพ็ก Basic/Grow/Pro ระบุ "internal display / personal"; การแสดงข้อมูลให้ผู้ใช้ภายนอก (client-facing app) ต้อง **Venture $149+/เดือน** ([trial](https://support.twelvedata.com/en/articles/5335783-trial)). ถ้าแต่ละผู้ใช้ใส่ key ของตัวเอง ความเสี่ยงต่ำกว่า (open: ยังไม่ได้อ่าน ToS ฉบับเต็ม) |
| **OANDA v20** | ไม่มีค่า API แยก แต่ต้องมีบัญชี fxTrade (Practice ฟรี, Live ต้อง KYC) ([OANDA guide](https://help.oanda.com/us/en/faqs/api-user-guide.htm), [dev.to](https://dev.to/viraj_geeth_e6dc448fe4d43/is-oanda-api-free-and-what-to-use-instead-in-2026-1445)). REST 120 req/s, **streaming 20 streams ต่อ IP**, 2 connection ใหม่/วินาที ([development guide](https://developer.oanda.com/rest-live-v20/development-guide/)) | Realtime. Streaming เป็น **HTTP chunked streaming** (`stream-fxpractice.oanda.com`) **ไม่ใช่ WebSocket** → ต้องอ่าน `fetch` body stream; บน Android ที่เปิด `CapacitorHttp` จะ patch fetch ให้ผ่าน native ซึ่ง **อาจไม่รองรับ stream** (open ต้องทดลอง) | XAU_USD, EUR_USD, GBP_USD: ใช่ (CFD ของ OANDA). คริปโต: **open** (ขึ้นกับภูมิภาคบัญชี) | Bearer token ต้องส่งใน header `Authorization` → เรียกจาก browser ต้องผ่าน CORS preflight; **open ว่า OANDA เปิด CORS หรือไม่** (ไม่พบเอกสารยืนยัน). token เป็นสิทธิ์เดียวกับบัญชี (Practice token เทรดได้เฉพาะเงินทดลอง แต่ Live token เสี่ยงสูง) | License API ของ OANDA ใช้ส่วนตัวผ่านบัญชีตัวเอง; redistribute ให้ผู้ใช้อื่นไม่ได้ระบุว่าทำได้ (open) |
| **Finnhub** | ฟรี 60 calls/นาที (30/วินาที), ใช้ส่วนตัว/ไม่เชิงพาณิชย์ ([itick สรุป](https://blog.itick.org/en/market-data/finnhub-alternative), [GitHub สรุป 2026](https://github.com/RaquazaCode/Fintech-AI-SaaS-Using-Google-Antigravity-Skills-Stitch/blob/main/Finnhub%20API%20Free%20Tier%20Capabilities%20(2026).docx.md)) | มี WebSocket (trades) แต่ฟรีเน้นหุ้น US; **forex/crypto แยกเป็นโมดูลราคาแยก** ([Massive เปรียบเทียบ](https://massive.com/compare/massive-vs-finnhub)). ว่า forex WS/candles ฟรีใช้ได้ไหม → **open** (หน้า docs/pricing ดึงไม่ได้) | XAUUSD/EURUSD ผ่าน symbol `OANDA:XAU_USD` — **open** ยังไม่ยืนยัน | ต้องมี key; ส่งเป็น query `token=` | ฟรี = ใช้ส่วนตัว; แอปที่หาเงินหรือแจกจ่ายข้อมูลต้องจ่าย |
| **Massive (เดิม Polygon.io)** | เปลี่ยนชื่อเป็น Massive เมื่อ 2025-10-30 ([blog](https://massive.com/blog/polygon-is-now-massive)). Basic ฟรี 5 req/นาที, **ไม่ realtime, ไม่มี WebSocket** ([KB](https://massive.com/knowledge-base/article/what-is-the-difference-between-restful-apis-and-websockets), [WS connections](https://massive.com/knowledge-base/article/how-many-massive-websocket-connections-can-i-use-at-one-time)) | Realtime ต้องเสียเงินต่อ asset class (Currencies = forex+crypto ~1,200 + ~600 คู่ ([KB](https://massive.com/knowledge-base/article/what-asset-classes-are-availalbe-through-massives-currencies-subscription))); WS `wss://socket.massive.com/forex` ราคา Currencies ที่แน่นอน **open** | forex + crypto ใช่; **XAUUSD เป็น `C:XAUUSD` ในกลุ่ม forex หรือไม่ → open** | ต้องมี key | แผนส่วนบุคคลต่างจาก Business ที่ "แสดงข้อมูลให้ลูกค้า" ([compare](https://massive.com/compare/massive-vs-finnhub)); ราคาจริง **open** |
| **Alpha Vantage** | ฟรี **25 req/วัน** ([support](https://alphavantage.co/support/)) | ไม่มี WebSocket/streaming ([itick](https://blog.itick.org/en/market-data/alpha-vantage-alternative)) | forex + crypto มี (REST) | key ใน query | ไม่เหมาะ: 25 req/วัน แม้แต่ polling ก็ไม่พอ → **ตัดออก** |
| **Binance spot** (ที่ Demo ใช้) | ฟรี ไม่ต้อง key; endpoint `data-api.binance.vision` / `data-stream.binance.vision` สำหรับ public market data ([docs](https://developers.binance.com/en/docs/products/spot/faqs/market_data_only)) | Realtime + WebSocket | คริปโตครบ; **XAUUSD = PAXG (ไม่ใช่ราคา spot ทอง)**, EURUSD/GBPUSD = คู่ `*USDT` ที่ไม่ใช่ forex จริง (`extras.ts:30`) | ไม่ต้อง key; ใช้งานได้แล้วในแอป | public market data; ใช้ในแอปส่วนตัว/ฝึกได้ — ToS ฉบับเต็มไม่ได้อ่าน (open) |
| **Binance USDⓈ-M futures `XAUUSDT`** | ฟรี ไม่ต้อง key | Realtime + WebSocket (fapi). Binance ออก perpetual ทองและเงินแล้ว ([academy](https://www.binance.com/en/academy/articles/how-to-trade-gold-and-silver-on-binance-futures)) | ทองใกล้ราคา spot ทองกว่า PAXG แต่เป็น perpetual (มี funding/basis); ไม่มี EURUSD/GBPUSD จริง | host ต่างจาก `data-api.binance.vision` (fapi) และ **บางประเทศ/ภูมิภาคถูกบล็อก (open ไม่ได้เช็กไทย/มือถือไทย)** | public data |
| **OKX / Bybit** | ฟรี ไม่ต้อง key สำหรับ public WS ([dev.to](https://dev.to/codelong888/what-the-public-liquidation-streams-of-binance-okx-bybit-and-bitget-do-not-tell-you-3dk)) | Realtime + WebSocket | OKX มี commodity perpetual `XAUUSDT` (เปลี่ยนชื่อจาก XAUTUSDT เมื่อ 2026-01-15) ([OKX](https://www.okx.com/en-gb/help/okx-will-rename-xautusdt-perpetual-to-xauusdt-perpetual), [commodity perps](https://www.okx.com/en-us/help/commodity-perpetuals)); Bybit มี XAUT spot ([Bybit](https://learn.bybitglobal.com/en/bybit-guide/bybit-xaut-gold-spot-trading)) — Bybit linear XAUUSDT **open** | ไม่มี forex EURUSD/GBPUSD จริง | ไม่ต้อง key; CORS REST **open** | เหมือน Binance |
| **TradingView ฟรี** | — | ไม่มี API ราคาให้เรียกจากแอปเรา; widget/embedded chart เป็น iframe ของ TradingView ใช้แทนกราฟของแอปไม่ได้ (แอปวาดกราฟเอง, indicators, replay, paper trade ทำงานบน `S.candles`) | — | — | ไม่ได้ค้นหาเอกสาร ToS ของ widget; **ไม่แนะนำ** scrape (ผิด ToS) |

หมายเหตุวันที่: หน้า Twelve Data ฟรี/trial ที่อ้างถึงแก้ไขล่าสุด 2026-11-13 (จาก JSON-LD `dateModified` ของหน้า trial); Binance announcement อัปเดต WS 2026-03-06; หน้าอื่นไม่มีวันที่ในหน้า (ดึงเมื่อทำรายงานนี้). ตัวเลขใน blog บุคคลที่สามเป็นข้อมูลรอง ไม่ใช่ข้อมูลทางการ.

### B.1 สิ่งที่ยืนยันได้ vs ไม่ได้
- ยืนยันจากเอกสารทางการ: Twelve Data (limit ฟรี, WS ต้อง Pro, 1 credit/symbol, URL WS), OANDA (host, limit REST/stream, ต้อง token), Massive (Basic ไม่ realtime ไม่มี WS), Alpha Vantage (25/วัน)
- ไม่ยืนยัน / open: ทองบน Twelve Data แพ็กฟรี, CORS ของ Twelve Data/OANDA/OKX/Bybit REST, Finnhub forex ฟรี, ราคา Massive Currencies, การบล็อกตามภูมิภาคของ Binance futures

## C. ข้อสรุป

### C.1 คำแนะนำพร้อมข้อแลกเปลี่ยน
| ทางเลือก | ข้อดี | ข้อเสีย |
|---|---|---|
| 1. ใช้ Demo/Binance ต่อ (ไม่ทำอะไร) | ฟรี, ไม่ต้อง key, มีอยู่แล้ว | ทอง = PAXG, forex ไม่ใช่ราคา forex จริง; เหมาะกับคริปโตเท่านั้น |
| 2. เพิ่ม source `oanda` (BYO token) | ราคา XAUUSD/EURUSD/GBPUSD เป็น CFD จริง, realtime, ไม่มีค่า API | ผู้ใช้ต้องมีบัญชี OANDA; streaming เป็น HTTP chunked (ไม่ใช่ WS) ต้องทดสอบบน CapacitorHttp; CORS ยังไม่ยืนยัน; token มีสิทธิ์เทรด |
| 3. เพิ่ม source `twelvedata` (BYO key) | ใช้ง่าย, key ฟรีสมัครได้ทันที, มี WS แบบ JSON ตรงกับโครง Demo มากที่สุด | WS เต็มต้อง Pro $99/เดือน; ฟรี = 8 symbol จากรายการ trial; ทองอาจไม่รวมในแพ็กฟรี (open); ถ้าแจกจ่ายเป็นแอปให้คนอื่น ต้อง Venture |
| 4. Binance/OKX perp `XAUUSDT` เพิ่มจาก Demo | ฟรี ไม่ต้อง key, ทองใกล้ spot กว่า PAXG | ไม่ได้แก้ forex; ติดเรื่องภูมิภาค; perpetual ไม่ใช่ spot |
| 5. proxy ของเราเอง (เก็บ key ฝั่งเซิร์ฟเวอร์) | key ไม่หลุด, คุม rate limit ได้ | ต้องมีเซิร์ฟเวอร์ + ต้นทุน + license แบบ redistribution (แพงกว่า); ขัดกับสถาปัตยกรรมปัจจุบันที่เป็น client ล้วน |

**ผมแนะนำ**: เริ่มจากทางเลือก 3 หรือ 2 แบบ BYO key ตามที่ผู้ใช้มีบัญชี และเก็บ Demo ไว้เป็น fallback ฟรี. เหตุผล: ทั้งคู่เพิ่มได้โดยไม่แตะ bridge/CSP, ไม่มีการฝัง key ในแอป, และความเสี่ยงเรื่อง license ตกอยู่กับ key ของผู้ใช้แต่ละคน. ยังไม่ควรเลือกก่อนรู้ symbol ที่ต้องการ (C.2).

ข้อเสนอเสริมที่เกี่ยวข้อง (ไม่ได้ทำ): ถ้าเพิ่ม source ใหม่ ควรทำให้ `chartReq` / ตัวเช็ก `'demo'` กลายเป็นตารางเดียว (registry ของ source) เพื่อไม่ต้องแก้ 8 ไฟล์ทุกครั้งที่เพิ่ม provider — เป็นการ refactor ที่ต้องให้ผู้ใช้ตัดสินใจก่อน.

### C.2 คำถามที่ต้องถามผู้ใช้
1. สัญลักษณ์ที่ต้องการจริง ๆ คืออะไร: ทอง XAUUSD อย่างเดียว, forex หลัก, หรือคริปโตด้วย? (ถ้าคริปโตอย่างเดียว ไม่ต้องทำอะไรเพิ่ม)
2. มีบัญชี/API key กับผู้ให้บริการรายใดอยู่แล้วไหม (OANDA, Twelve Data, อื่น ๆ)? ยอมเปิดบัญชี OANDA Practice หรือจ่ายแผนรายเดือนไหม และงบประมาณเท่าไร?
3. ราคาต้อง "เท่ากับโบรกเกอร์ที่เทรดอยู่" (เช่น VCG/MT5 ของโบรกเกอร์นั้น) หรือราคาตลาดอ้างอิงก็พอ? (ราคา CFD ต่างกันตามโบรกเกอร์; source ภายนอกจะไม่เท่ากับราคาที่กดเทรดจริง)
4. ใช้แอปคนเดียว หรือแจกจ่ายให้ผู้ใช้หลายคน? (กระทบ license redistribution และการเลือก BYO key vs proxy)
5. "realtime" ต้องระดับใด: tick ทุกวินาที หรือแท่งอัปเดตทุกไม่กี่วินาทีก็พอ (polling REST ได้ถ้าไม่ต้อง WS)?
6. ต้องรองรับ plain web (browser) ด้วยหรือเฉพาะ Android? (กระทบ CORS)

### C.3 งานที่ยัง open ก่อนลงมือ
- ทดสอบจริง: WebSocket ไป provider จาก Android WebView (Origin `https://localhost`), fetch streaming ของ OANDA ผ่าน `CapacitorHttp`, CORS ของ REST
- ที่เก็บ key บนมือถือ: `store.set` (ผมไม่ได้อ่านการ implement `store` ว่าเป็น localStorage หรืออื่น) ควรตรวจก่อนว่าเข้ารหัสหรือไม่ และเตือนผู้ใช้ว่า key ถูกเก็บในเครื่อง
- ยืนยันว่า XAU/USD อยู่ในรายการ trial/ฟรีของ Twelve Data และ Finnhub forex ฟรีก่อนสัญญากับผู้ใช้
- อ่านโฟลเดอร์ `tests/` ว่ามี test ครอบ Demo / `setSource` ไหม
- Merge state ที่ยังไม่ resolve (`UU package.json`, `UU scripts/build-core.mjs`) ต้องแก้ก่อน build ได้

## แหล่งอ้างอิง (ดึงเมื่อทำรายงานนี้)
- Twelve Data: https://twelvedata.com/pricing , https://twelvedata.com/docs/websocket , https://support.twelvedata.com/en/articles/5335783-trial
- OANDA: https://developer.oanda.com/rest-live-v20/development-guide/ , https://help.oanda.com/us/en/faqs/api-user-guide.htm
- Massive/Polygon: https://massive.com/blog/polygon-is-now-massive , https://massive.com/knowledge-base/article/what-is-the-request-limit-for-massives-restful-apis , https://massive.com/knowledge-base/article/how-many-massive-websocket-connections-can-i-use-at-one-time
- Alpha Vantage: https://alphavantage.co/support/
- Finnhub (รอง): https://blog.itick.org/en/market-data/finnhub-alternative
- Binance: https://developers.binance.com/en/docs/products/spot/faqs/market_data_only , https://www.binance.com/en/academy/articles/how-to-trade-gold-and-silver-on-binance-futures
- OKX: https://www.okx.com/en-gb/help/okx-will-rename-xautusdt-perpetual-to-xauusdt-perpetual
