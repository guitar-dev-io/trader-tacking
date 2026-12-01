# Relay ข้อมูล MT5/EA จาก Desktop → Mobile ภายใน (ไม่มี cloud server)

การสืบค้นแบบ read-only ไม่ได้แก้โค้ด ไม่ได้แตะ merge state (`UU package.json`, `UU scripts/build-core.mjs` ยังค้างอยู่ตามรายงานก่อนหน้า)

## 1. สรุปคำตอบ

- **ทำได้ และไม่ต้องมี cloud.** Desktop มี HTTP server + SSE อยู่แล้ว (`src/main/api.ts`) และรับ tick จาก EA อยู่แล้ว มือถือในวง Wi-Fi เดียวกันต่อเข้า `http://<IP desktop>:8787` ได้
- **API ปัจจุบัน "ยังไม่พอ" สำหรับกราฟมือถือ**
  - Live tick: **พอใช้** ผ่าน `GET /api/stream` (event `quote`) และ `GET /api/quotes`
  - History: **ไม่มี**. `GET /api/chart` คืนแค่แท่งของกราฟที่ *เปิดอยู่ในหน้าต่างเดสก์ท็อป* (`state.chart`, ถูก push จาก window; `main.ts:85`, `:241`). ไม่รับ `symbol`/`tf`/`limit`/`to` จึงให้มือถือเลือกกราฟเองไม่ได้
  - Bar อัปเดตสด (event `bar`/`updates`): **ไม่ถูก broadcast ออก SSE**. SSE ส่งเฉพาะ `quote`, `positions`, `accounts`, `network`, `log` และ event ที่ผ่าน `main.ts:937` (signal/alert). มือถือต้องสร้างแท่งจาก bid เอง (ทำอยู่แล้วใน `tickToCandle`, `app-data.ts:130-143`)
- **ต้องเพิ่มฝั่ง desktop อย่างน้อย 1 endpoint**: history ต่อ `symbol`+`tf` (+`limit`,`to`) ที่ขอแท่งจาก EA ผ่าน `HIST|…` โดยไม่ชนกับ slot ของหน้าต่างเดสก์ท็อป
- **Bind LAN ได้แล้ววันนี้** ผ่านติ๊ก "ให้เครื่องอื่นในวง Wi-Fi เดียวกันเข้าได้" (`apiLan` → `cfg.lan` → `0.0.0.0`) แต่ **มีช่องโหว่ด้านความปลอดภัยที่ควรแก้ก่อนเปิดจริง** (ดูข้อ 3): หน้า `/` ไม่ต้อง auth และฝัง token ลงใน HTML, ไม่มี HTTPS, `Access-Control-Allow-Origin: *`, และ token เดียวใช้ได้ทั้งอ่านและสั่งงาน
- **ฝั่ง Android** ต้องแก้ cleartext HTTP (ยังไม่ได้ตั้ง `usesCleartextTraffic`/`networkSecurityConfig`) และ `EventSource` น่าจะไม่ผ่าน CapacitorHttp (open, ต้องทดสอบบนเครื่อง)
- **นอกบ้าน**: ใช้ Tailscale (หรือ WireGuard) ลงทั้งเครื่อง desktop และมือถือ แล้วต่อผ่าน IP `100.x` ไม่ต้องเปิด port สาธารณะ
- **ออกแบบเล็กสุด**: source ใหม่ `lan` (หรือ `rt` ตาม A.3) + endpoint history 1 ตัว + SSE `quote` ที่มีอยู่ + token แยกสำหรับมือถือ (read-only)

## 2. หลักฐาน: Local API ปัจจุบัน (คำถามที่ 1)

ไฟล์เซิร์ฟเวอร์: `src/main/api.ts` (157 บรรทัด). เริ่มจาก `main.ts:342-344` (`api.start(...)`). Hooks ใน `main.ts:236-263` (`apiHooks`)

| Endpoint | ข้อมูล | ใช้กับกราฟมือถือ |
|---|---|---|
| `GET /` | dashboard HTML | ไม่เกี่ยว |
| `GET /api/status` | สถานะ (`statusObj`, `main.ts:163`; token ถูกมาสก์ `***`) | ใช้เช็กการเชื่อมต่อ |
| `GET /api/quotes`, `/api/quotes/<SYM>` | `state.quotes`: `{symbol,time,bid,ask,digits,spread,change,changePct}` (`types.ts:5-13`) | ใช้เป็น snapshot ราคา |
| `GET/POST/DELETE /api/symbols` | watchlist (`settings.symbols`) | อ่านรายชื่อ symbol ได้ แต่ POST/DELETE แก้ได้ด้วย token เดียวกัน |
| `GET /api/chart` | `state.chart` = `{symbol, tf, candles}` ของกราฟที่เปิดในหน้าต่างเดสก์ท็อป | **ไม่พอ**: ไม่เลือก symbol/tf เองได้ |
| `GET /api/analysis`, `/api/journal`, `/api/positions`, `/api/deals?days=` | วิเคราะห์ / journal / โพซิชัน / ดีล | ข้อมูลเสี่ยง (บัญชีเทรด) |
| `POST /api/cmd/<name>` | สั่งงานหน้ากราฟ (`view, open_chart, candles, analysis, indicator, draw, …`) | เสี่ยง: สั่งแอปจากระยะไกล |
| `GET /api/screenshot` | PNG base64 ของกราฟ | เสี่ยง |
| `GET /api/logs` | log | เสี่ยง (อาจมีข้อมูลบัญชี) |
| `GET /api/stream` | SSE: `hello` (status) แล้ว `quote` (`main.ts:139` ทุก tick), `positions`, `accounts`, `network`, `signal`/`alert`, `log` (ถ้า `?logs=1`) | **ใช้ได้** สำหรับ tick สด |

- **Symbols**: มีแค่รายชื่อ watchlist. Quote ถูกกรองให้เหลือ symbol ที่อยู่ใน `settings.symbols` เท่านั้น (`acceptQuote`, `main.ts:129`) และถ้า broker ใช้ชื่อต่างกันจะมี alias ส่งมาทั้งสองชื่อ (`mt5.ts` case `tick`)
- **Timeframes**: ไม่มี endpoint ระบุ TF ที่รองรับ. ตาราง `TF` ใน `mt5.ts` ใช้ map `o.candleType` → ค่าที่ส่งให้ EA (`mt5.ts:236-239`; ฉันไม่ได้อ่านค่าตารางทั้งหมด → open: รายการ TF ที่ EA รองรับจริง)
- **History จริงมาจากไหน**: หน้าต่างเดสก์ท็อปส่ง IPC `chart-request` → `requestChart` (`main.ts:417`) → `bridge.request` (`mt5.ts:241-249`) ส่ง `HIST|id|symbol|TF|limit|to` ให้ EA แล้วรับ `bars` กลับ (`mt5.ts:176-181`) ส่งเข้า `k.chart(...)` → `send('chart', ...)` ไปหน้าต่าง (`main.ts:599`, `:632`). **ผลลัพธ์ไม่ผ่าน API เลย** และ `request()` เก็บ `st.last[slot]` ซึ่งถ้ามือถือใช้ slot เดียวกันจะไปทับ subscription ของกราฟเดสก์ท็อป
- **Live bar update**: EA ส่ง `bar` (`mt5.ts:183-186`) → `k.chart` ไปหน้าต่างเท่านั้น ไม่ออก SSE
- **ช่องว่างสรุป (ต้องเพิ่มถ้าจะให้พอ)**
  1. `GET /api/history?symbol=&tf=&limit=&to=` ที่ใช้ request id/slot เฉพาะ (เช่น slot `lan`) และรอ `bars` กลับมา (ต้องมี hook ใหม่ใน `ApiHooks` + ตัวรับ promise ใน `mt5.ts`, ทำนองเดียวกับ `deals()` ที่ใช้ `dealWait`, `mt5.ts:257`)
  2. (ไม่บังคับ) broadcast `bar` ผ่าน SSE; ถ้าไม่ทำ มือถือสร้างแท่งจาก `quote` ได้เหมือน VCG/Demo
  3. `GET /api/timeframes` หรือค่าคงที่ฝั่งมือถือ (open)
- **ข้อควรรู้**: ข้อมูลนี้มาจากบัญชีเดียวเท่านั้น (primary account) ถ้ามีหลายบัญชีต้องเลือก `account` (open: ต้องการให้มือถือเลือกบัญชีไหม)

## 3. Bind LAN, auth และความเสี่ยง (คำถามที่ 2)

หลักฐาน:
- `api.ts:31` `const host = cfg.lan ? '0.0.0.0' : '127.0.0.1'`; `main.ts:343` `lan: !!(a.enabled && a.lan)` ⇒ LAN ใช้ได้เฉพาะเมื่อผู้ใช้เปิด API เอง (ไม่ใช่แค่ Claude). UI: `Settings.svelte:442` (ติ๊ก `st-api-lan`), ค่าเริ่มต้น `api: {enabled:false, port:8787, token:'', lan:false}` (`main.ts:93`)
- Auth (`api.ts:60-65`): token ใน `Authorization: Bearer` หรือ `?token=`. `tokens` = token ของ API + token ของ Claude (`main.ts:344`) ⇒ **token ของ Claude ก็เปิด API ผ่าน LAN ได้**เมื่อ LAN เปิด. ถ้า API เปิดแต่ token ว่าง ⇒ `openNoToken = true` ⇒ **ไม่มี auth เลย**
- ไม่มี TLS: `http.createServer` (`api.ts:30`) เป็น HTTP ล้วน
- CORS: `Access-Control-Allow-Origin: *` ทุก response (`api.ts:44`, SSE `:85`)

ความเสี่ยงบน Wi-Fi บ้าน/ออฟฟิศ:
1. **หน้า `/` ไม่ต้อง auth และฝัง token** (`api.ts:63` ยกเว้น `pathname === '/'`; `dashboardHtml` ใส่ `?token=${cfg.token}` ใน script และตัวอย่าง curl ที่ `api.ts:118-138`). ใครในวง LAN เปิด `http://<IP>:8787/` ก็อ่าน token ได้ ⇒ **auth ถูกข้ามได้ทั้งหมดเมื่อเปิด LAN** (ยืนยันจากโค้ด ไม่ได้รันทดสอบ). แก้ก่อนใช้จริง
2. Token ส่งเป็นข้อความธรรมดา (HTTP) และเป็น `?token=` ใน URL (จำเป็นสำหรับ `EventSource` เพราะตั้ง header ไม่ได้) ⇒ ดักฟังได้บน Wi-Fi ที่ไม่ปลอดภัย, อาจติด log/ประวัติ
3. สิทธิ์ใหญ่เกินจำเป็น: token เดียวทำได้ทั้ง `POST /api/symbols`, `/api/cmd/*`, อ่าน `positions`/`deals`/`journal`/`screenshot`/`logs` ⇒ มือถือที่ถูกขโมยหรือเครื่องอื่นในวงเห็นข้อมูลบัญชีเทรดและสั่งแอปได้ (ไม่มี endpoint ส่งออเดอร์ที่ผมเห็นใน api.ts แต่ `command` ครอบคลุมอะไรบ้างไม่ได้ไล่ทั้งหมด → open)
4. CORS `*` ทำให้เว็บเพจใดในเบราว์เซอร์ของเครื่องใน LAN เรียก API ได้ถ้ารู้ IP/token (DNS-rebind/CSRF ระดับต่ำเมื่อไม่มี token)
5. ไม่มี rate limit/ ไม่มี allowlist IP; token สุ่มจากปุ่ม "สุ่ม" ของ UI (ความยาวไม่ได้อ่าน → open); Claude token สุ่ม 18 byte (`main.ts:297`)
6. Windows Firewall / macOS firewall อาจบล็อกขาเข้า (open: ยังไม่ได้ทดสอบ)

## 4. ฝั่งมือถือ: source `lan` (คำถามที่ 3)

ใช้แม่แบบ `DEMO` ใน `src/app/extras.ts:28-98` และรายการไฟล์ A.3 ของ `.agents/tasks/realtime-source-non-vcg.md` (เปลี่ยนชื่อ source `rt` → `lan` หรือใช้ `rt` แล้วมีโหมดย่อย). ไฟล์/ฟังก์ชันที่ต้องแตะ (ยึด A.3, ยืนยันบรรทัดบางจุดเท่าที่อ่านแล้วเท่านั้น):

1. **ไฟล์ใหม่** `src/app/lan-source.ts`: `requestChart(o, handler?)` เรียก `GET /api/history` (รองรับ `o.slot`, `limit`, `to`, `inclusive`), `connect()` เปิด SSE `/api/stream?token=…` ฟัง `quote` แล้วส่งเข้า `onQuotes`, reconnect 3 s, `stop()`, `map(symbol)` (ใช้ชื่อ symbol จาก `/api/symbols` ไม่ต้องแปลง), `setConn()` อัปเดต `#conn`
2. `src/app/extras.ts`: guard ที่ `:24`, `:113`, `:118-119`; `setSource` `:90-98`; `renderSourceSel` `:104`; `CACHE.key` ใช้ `S.source` อยู่แล้ว (cache แยกตาม source)
3. `src/app/app-data.ts`: `chartReq` `:27`; guard `:110`, `:171`; `:207`, `:216`; ข้อความ timeout `:37` (ตอนนี้ผิดสำหรับ source ใหม่ ควรบอก "ตรวจ IP/token/desktop เปิดอยู่")
4. `src/ui/setup/source-pill.ts` (`info()`, `menu()`), `src/chart/mtf.ts:80-81,313`, `src/pages/dashboard/feeds.ts:27`, `src/core/data-trust.ts:96`
5. UI ตั้งค่า: ช่องกรอก `host:port` และ `token` (เก็บใน settings ของ `bridge.ts`/localStorage ตามที่ source อื่นเก็บ → open: ยังไม่ได้อ่านกลไกเก็บ settings บนมือถือ), `src/ui/setup/index.ts:20-21`, `src/ui/settings/Settings.svelte:329-332`, `src/ui/connect/connect.ts`
6. `src/platform/bridge.ts`: `capabilities` เป็น `api:false` บนมือถือ (`:220`) แต่ที่ปิดคือ **เซิร์ฟเวอร์ API บนมือถือ** ไม่ใช่ client; source `lan` ไม่ต้องเปลี่ยนตรงนี้ แค่ต้องไม่ถูกบังคับกลับเป็น `vcg` ที่ `extras.ts:113`
7. ฝั่ง desktop (นอก A.3): endpoint `/api/history` ใน `api.ts` + hook ใน `ApiHooks`/`main.ts` + ฟังก์ชันขอ history ใน `mt5.ts`
8. Tests: ยังไม่ได้อ่าน `tests/` (open)

ข้อจำกัด Android/WebView:
- `capacitor.config.json`: `android.allowMixedContent:false`, `CapacitorHttp.enabled:true`. `AndroidManifest.xml` ไม่มี `usesCleartextTraffic` และไม่มี `networkSecurityConfig` (มีแค่ `res/xml/file_paths.xml`)
- **Cleartext**: ถ้า targetSdk ≥ 28 ค่าเริ่มต้นคือบล็อก HTTP ธรรมดา ⇒ ต้องเพิ่ม `network_security_config.xml` ที่อนุญาต cleartext เฉพาะ domain/IP ที่จำเป็น (แนะนำ: `100.64.0.0/10` ไม่รองรับเป็น CIDR ใน config; ใช้ `<domain>` ต่อ host หรือ MagicDNS ชื่อ `*.ts.net`) แทนการเปิด `usesCleartextTraffic="true"` ทั้งแอป (open: ยืนยัน targetSdk และการรองรับ IP ใน `domain-config`; Android ไม่รองรับ wildcard CIDR)
- **Mixed content**: Capacitor Android เสิร์ฟหน้าจาก `https://localhost` จึงโหลด `http://` จาก JS ได้เฉพาะเมื่อเรียกผ่าน native layer (CapacitorHttp) หรือเปิด `allowMixedContent` (ไม่แนะนำ)
- **`fetch`/XHR**: CapacitorHttp patch `fetch`/`XMLHttpRequest` ให้ผ่าน native ⇒ ไม่ติด mixed content/CORS ส่วนใหญ่ แต่ **response ถูกอ่านทั้งก้อนก่อนคืน** (โดยทั่วไป) จึง **ไม่น่า stream ได้** (open: ต้องทดสอบ ถ้า `fetch` + `ReadableStream` ใช้กับ SSE ไม่ได้)
- **`EventSource`**: ไม่ถูก patch โดย CapacitorHttp ⇒ ใช้ WebView ตรงๆ ⇒ ถูก mixed-content block เมื่อหน้าเป็น https และ cleartext block จาก network security config (open: ต้องทดสอบบนเครื่องจริง)
- **ทางเลี่ยงที่ปลอดภัยกว่า (แนะนำสำหรับ MVP)**: ไม่ใช้ SSE บนมือถือ แต่ **poll `GET /api/quotes` ทุก 1 s ผ่าน `fetch` (CapacitorHttp)** หรือเพิ่ม WebSocket endpoint ฝั่ง desktop (`ws://` ก็ยังติด cleartext/mixed content เช่นกัน). Polling เสถียรที่สุดกับ CapacitorHttp แต่หน่วง ~1 s และกิน battery มากกว่า
- **เว็บ (browser) build**: ถ้าเสิร์ฟจาก https จะเรียก `http://IP` ไม่ได้ (mixed content), ถ้าเสิร์ฟจาก `http://` ในวง LAN เดียวกันได้ (ให้ desktop เสิร์ฟหน้า web เอง) → open ว่าผู้ใช้ต้องการโหมดนี้ไหม
- **ผล UX**: มือถือต้องอยู่ในวง LAN เดียวกัน; ถ้า desktop หลับ/ปิด จะไม่มีข้อมูล; ต้องมีสถานะ "ออฟไลน์ · ข้อมูลจากแคช" (มีอยู่แล้วใน `offline-sync.ts`, ใช้ cache แยก source)

## 5. ใช้นอกบ้าน (คำถามที่ 4)

ไม่เปิด port สาธารณะ ใช้ VPN แบบ mesh:
- **Tailscale (แนะนำ)**: ติดตั้งบน desktop และมือถือ, login บัญชีเดียวกัน (tailnet), ใช้ IP `100.x.y.z` หรือ MagicDNS ของ desktop เป็น host ในแอป. ไม่ต้อง port forward/NAT. ทราฟฟิกถูกเข้ารหัส WireGuard ระหว่างอุปกรณ์ ⇒ ลดปัญหา HTTP ล้วนบน Wi-Fi สาธารณะ (แต่ยังเป็น HTTP ภายใน tunnel)
- ค่าที่ต้องตั้ง: (1) desktop: เปิด API + LAN (หรือ bind เฉพาะ IP tailscale แทน `0.0.0.0` — ปัจจุบันไม่มีตัวเลือกนี้, `host` มีแค่ `0.0.0.0`/`127.0.0.1`), (2) firewall ให้พอร์ต 8787 รับจาก interface tailscale, (3) Tailscale ACL จำกัดมือถือให้เข้าพอร์ต 8787 ของเครื่องเดียว, (4) ใน Android network security config อนุญาต cleartext สำหรับ host นั้น, (5) ปิด battery optimization ของ Tailscale บนมือถือ (open), (6) desktop ต้องไม่หลับ
- **ทางเลือก**: WireGuard เอง (ต้องมีจุดเข้าที่ router เปิด UDP port), ZeroTier (เหมือน Tailscale), Cloudflare Tunnel (**ต้องมี Cloudflare** = เป็น cloud-ish, ไม่ตรง "ไม่มี cloud server")
- ข้อควรระวัง: การเปิด `lan:true` ทำให้ bind `0.0.0.0` ซึ่งรวมทั้ง Wi-Fi บ้านด้วยแม้ตั้งใจใช้แค่ tailnet ⇒ ควรเพิ่มตัวเลือก bind address ในอนาคต (open)
- ไม่มีค่า Tailscale สำหรับการใช้ส่วนตัวระดับเบื้องต้น (แผนฟรี personal) — ไม่ได้ตรวจเงื่อนไขล่าสุด → open

## 6. ออกแบบที่เล็กที่สุด + trade-off (คำถามที่ 5)

### ตัวเลือก
| ตัวเลือก | สิ่งที่ทำ | ข้อดี | ข้อเสีย |
|---|---|---|---|
| **A. Polling (MVP แนะนำ)** | desktop: เพิ่ม `/api/history`, แก้ `/` ไม่ให้ใช้ token, token read-only แยก. มือถือ: source `lan` ใช้ `fetch` (CapacitorHttp) ดึง history + poll `/api/quotes` ~1 s; network security config | พึ่ง CapacitorHttp ที่ใช้อยู่แล้ว, ไม่เสี่ยง SSE/EventSource, โค้ดเล็ก | ไม่ realtime จริง (~1 s), ใช้ battery/ทราฟฟิกมากกว่า |
| **B. SSE** | เหมือน A แต่ใช้ `EventSource` `/api/stream` | tick ทุกครั้ง, desktop พร้อมแล้ว | ต้องทดสอบ cleartext/mixed content/ WebView; `?token=` ใน URL; ถ้าไม่ผ่านต้องกลับไป A |
| **C. Native plugin streaming** | plugin Android อ่าน SSE/WS นอก WebView (เหมือน `VcgWeb`) แล้วส่ง event เข้า JS | พ้นข้อจำกัด WebView/CORS | งาน Java เพิ่ม, ดูแลยาก |
| **D. Desktop เสิร์ฟหน้า web เอง (PWA)** | เปิดเบราว์เซอร์มือถือไป `http://IP:8787/app` | ไม่ต้อง APK, same-origin | ต้อง build หน้าเว็บเข้า desktop, ไม่มีแอป/แคชแบบ native, ยังเป็น HTTP |

**แนะนำ: เริ่มที่ A, ทดสอบ B บนเครื่องจริง, ถ้าผ่านค่อยสลับเป็น SSE** (โค้ด `connect()` แยกเป็นโหมด poll/sse ได้)

### ขั้นต่ำฝั่ง desktop (ก่อนเปิดใช้ LAN)
1. แก้ไม่ให้ `/` ฝัง token และบังคับ auth ทุก path เมื่อ `lan:true` (อย่าให้ `openNoToken` ใช้กับ LAN; ถ้า token ว่างและ LAN เปิด ให้ปฏิเสธหรือสุ่มให้)
2. เพิ่ม token ชนิด read-only (อ่าน `quotes`/`history`/`symbols`/`stream` เท่านั้น) สำหรับมือถือ; ปิด `cmd`, `symbols POST/DELETE`, `screenshot`, `logs`, `positions`, `deals`, `journal` สำหรับ token นี้
3. `GET /api/history` ใช้ slot เฉพาะ ไม่แตะ `st.last['main']`
4. จำกัด CORS (`*` → ไม่จำเป็นเมื่อ CapacitorHttp เรียกผ่าน native)

### Open questions สำหรับผู้ใช้
1. ใช้แค่ **Wi-Fi บ้าน/ออฟฟิศ** หรือต้องการ **นอกบ้าน** ด้วย (Tailscale)? desktop เปิดทิ้งไว้ตลอดได้ไหม?
2. ต้องการ **tick สดทุกครั้ง** หรือ polling ~1 วินาทีพอ?
3. ยอมรับ **HTTP ธรรมดา** (ภายใน LAN/Tailscale) หรือต้องการ HTTPS (ต้องมีใบรับรองบน desktop)?
4. มือถือต้องดูอะไรบ้าง: แค่ราคา+กราฟ หรือรวมโพซิชัน/journal ด้วย? (ถ้ารวมต้องออกแบบ scope token)
5. ใช้ **บัญชี MT5 เดียว** หรือหลายบัญชี? ต้องเลือกบัญชีจากมือถือไหม?
6. symbol ที่ต้องการ: เฉพาะที่อยู่ใน watchlist ของ desktop ได้ไหม (ปัจจุบัน quote ถูกกรองตาม watchlist)
7. ต้องการเป้าหมาย **Android APK เท่านั้น** หรือเว็บ/PWA ด้วย?
8. แพลตฟอร์ม desktop หลัก: Mac หรือ Windows (firewall และ bind ต่างกัน)?
9. ยอมรับให้แก้ช่องโหว่ `/` + token ฝังใน HTML (เปลี่ยนพฤติกรรมของ dashboard เดิม) หรือไม่?
10. ทดสอบ SSE/CapacitorHttp บนเครื่อง Android จริงได้ไหม (ผมยังไม่ได้ทดสอบ)

## 7. รายการที่ยังไม่แน่ใจ (open)
- ค่า `TF` ครบถ้วนที่ EA รองรับ; `command()` ใน `rendererCommand` ทำอะไรได้บ้าง
- targetSdk ของ Android และพฤติกรรม cleartext กับ IP/CIDR ใน network security config
- `fetch` streaming/`EventSource` ภายใต้ CapacitorHttp บน Capacitor 8.6.x
- ความยาว token จากปุ่ม "สุ่ม" ใน Settings (`genToken`)
- กลไกเก็บ settings ฝั่งมือถือ, โฟลเดอร์ `tests/`
- การทดสอบจริงบน LAN/Tailscale/Firewall ยังไม่ได้ทำ (read-only)

## 8. ข้อสรุป/คำแนะนำ
1. ทำได้ด้วยโครงสร้างที่มีอยู่ โดยเพิ่ม `/api/history` และ source `lan` ฝั่งมือถือ
2. **อย่าเปิด `lan` ตามที่เป็นอยู่ในวันนี้**: token รั่วจากหน้า `/` และไม่มี TLS; แก้ข้อ 3.1-3.3 ก่อน
3. เริ่มด้วยโหมด polling ผ่าน CapacitorHttp, ทดสอบ SSE แยก
4. นอกบ้านใช้ Tailscale + Android network security config เฉพาะ host
5. ยังไม่ได้ลงมือแก้โค้ดใดๆ
