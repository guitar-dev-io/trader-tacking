# Trade Signal Sender

เว็บ static สำหรับส่ง Symbol / Buy-Sell / ราคาเข้า (Entry) / SL (และ TP, Note ถ้ามี) ไปที่ห้อง Telegram และ Discord พร้อมกัน
Deploy บน Cloudflare Pages. Token ไม่อยู่ใน client เลย อยู่ใน Pages Function (`functions/api/send.js`) ผ่าน env var.

## ตัวแปร (Environment variables / Secrets)
| ชื่อ | คำอธิบาย |
|---|---|
| `ACCESS_PASSCODE` | รหัสผ่านที่ต้องกรอกในฟอร์ม กันคนนอกยิงเข้าห้อง (ถ้าไม่ตั้ง API จะปฏิเสธทุก request) |
| `TELEGRAM_BOT_TOKEN` | token จาก @BotFather |
| `TELEGRAM_CHAT_ID` | chat id ของห้อง/กลุ่ม/channel (เพิ่มบอทเข้าห้องและให้สิทธิ์ส่งข้อความก่อน) |
| `DISCORD_WEBHOOK_URL` | Webhook URL ของ channel (Channel settings → Integrations → Webhooks) |

## โหมดด่วน (ช่องเดียว)
ติ๊ก "โหมดด่วน" บนหน้าเว็บ: เหลือ Passcode กับช่องข้อความช่องเดียว พิมพ์บรรทัดเดียวแล้วกด Enter (หรือกดปุ่ม BUY / SELL) ฟอร์มปกติ (หลายช่อง, TP, Note) ยังใช้ได้เมื่อไม่ติ๊ก
รูปแบบ: ไม่สนลำดับ ไม่สนตัวพิมพ์เล็กใหญ่ คั่นด้วยช่องว่าง `:` `=` หรือ `,`
- Symbol: คำแรกที่ไม่ใช่คีย์เวิร์ด (เช่น `XAUUSD`)
- Side: `buy` / `long` / `ซื้อ` หรือ `sell` / `short` / `ขาย`. ถ้าไม่พิมพ์ ต้องกดปุ่ม BUY/SELL (Enter อย่างเดียวจะ error)
- Entry: ตัวเลขแรกที่ไม่มีคีย์เวิร์ด หรือตามหลัง `entry` / `@` / `เข้า` / `ราคาเข้า`
- SL (บังคับ): ตามหลัง `sl` / `stop` / `stoploss` / `สต็อป`
- TP (ไม่บังคับ): ตามหลัง `tp` / `target` / `takeprofit`
- จุดเติม (ไม่บังคับ, ได้สูงสุด 5 จุด): ตามหลัง `add` / `avg` / `เติม` / `จุดเติม` ตามด้วยตัวเลขหนึ่งตัวหรือหลายตัว เช่น `add 2340 2330`. `จุดเข้า` ใช้แทน Entry ได้
ตัวอย่าง:
```
XAUUSD buy 2350 sl 2340 tp 2370
XAUUSD buy 2350 add 2340 2330 sl 2320 tp 2370
ซื้อ xauusd จุดเข้า 2350 เติม 2340 2330 sl 2320
sell eurusd @1.0850 sl:1.0900
ซื้อ btcusd เข้า 60000 sl 59000
xauusd 2350 sl 2340      (แล้วกดปุ่ม BUY)
```
ตัวเลขห้ามมีตัวคั่นหลักพัน (ใช้ `2350` ไม่ใช่ `2,350`). โหมดด่วนใช้ห้องปลายทางที่ตั้งในหน้าเว็บเหมือนโหมดปกติ
ข้อความที่อ่านไม่ออกจะแจ้ง "อ่านไม่ออก ลองรูปแบบ: XAUUSD buy 2350 sl 2340 tp 2370". การแยกข้อความทำที่ server (`parseQuick` ใน `functions/api/send.js`, ส่งเป็น field `text`) แล้วเช็ค SL/TP ฝั่งถูกต้องเหมือนเดิม. เบราว์เซอร์จำข้อความล่าสุด, โหมด และ Passcode (ตลอด session ของแท็บ)
## ส่งทีละชิ้น (short pieces)
บางคนส่งทีละข้อความ แต่ละชิ้นจะถูกส่งเข้า Telegram และ Discord เป็นข้อความสั้นของตัวเองทันทีที่กด Enter แล้วช่องพิมพ์จะล้างและโฟกัสกลับให้พิมพ์ชิ้นต่อไป (ถ้าส่งไม่สำเร็จทั้งสองห้อง ข้อความจะไม่ถูกล้างเพื่อกดส่งซ้ำ)

| พิมพ์ | ความหมาย |
|---|---|
| `b 47` / `s 47` | เริ่มออเดอร์ใหม่: BUY / SELL จุดเข้า 47 (ใช้ Symbol จากช่อง Symbol, หรือพิมพ์เอง `b xauusd 47`) |
| `เติม 45` (หรือ `add 45`) | จุดเติม (พิมพ์หลายราคาในชิ้นเดียวได้ `เติม 45 40`) |
| `sl 35` | SL |
| `tp 60` | TP (ไม่บังคับ) |
| `ใหม่` / `new` หรือปุ่ม "ออเดอร์ใหม่" | ล้างออเดอร์ปัจจุบัน (ไม่ส่งอะไร). ส่ง `b`/`s` ใหม่ก็เริ่มออเดอร์ใหม่ให้เอง |

ตัวอย่างลำดับ (Symbol = XAUUSD):
```
b 47      →  🟢 BUY XAUUSD / 📅 15/05/2025 14:30 / จุดเข้า: 47
เติม 45   →  🟢 BUY XAUUSD / 📅 15/05/2025 14:30 / จุดเติม 1: 45
เติม 40   →  🟢 BUY XAUUSD / 📅 15/05/2025 14:30 / จุดเติม 2: 40
sl 35     →  🟢 BUY XAUUSD / 📅 15/05/2025 14:30 / SL: 35
```
- ข้อความสั้นแต่ละชิ้นมีหัว (ทิศทาง + Symbol) และวันที่-เวลา (Asia/Bangkok) เสมอ ตามด้วยบรรทัดของชิ้นนั้นบรรทัดเดียว. จุดเติมเรียงเลขตามลำดับที่ส่ง (ไม่เรียงใหม่เพราะส่งออกไปแล้ว). ถ้าเปลี่ยน SL/TP จะขึ้น `SL ใหม่:` / `TP ใหม่:`
- Symbol: ช่อง Symbol ในโหมดด่วนถูกจำไว้ในเบราว์เซอร์ (localStorage) และอัปเดตเองเมื่อพิมพ์ `b xauusd 47` หรือส่งบรรทัดเต็ม
- server ไม่เก็บสถานะ: หน้าเว็บเก็บออเดอร์ปัจจุบัน (side, symbol, entry, จุดเติม, SL, TP) ใน localStorage แล้วส่งเป็น field `context` ทุก request และ server ส่ง `context` ใหม่กลับมา (หน้าเว็บอัปเดตเมื่อส่งสำเร็จทั้งสองห้อง). แถบ "ออเดอร์ปัจจุบัน" แสดงสถานะ
- ตรวจกับออเดอร์ปัจจุบัน: จุดเติมต้องอยู่ถัดจาก Entry ไปทาง SL (BUY ต่ำกว่า, SELL สูงกว่า), ถ้ามี SL แล้วต้องอยู่ระหว่าง Entry กับ SL, ไม่ซ้ำ, ไม่เกิน 5 จุด. SL ต้องอยู่ฝั่งถูก และเลยจุดเติมทุกจุด. TP ต้องอยู่ฝั่งตรงข้าม SL. ถ้าส่ง `เติม`/`sl`/`tp` ก่อนมี `b`/`s` จะ error "ยังไม่มีออเดอร์" และไม่ส่งอะไร (SL ก่อนจุดเข้าไม่รองรับ)
- บรรทัดเต็มแบบเดิมยังใช้ได้และจะตั้งเป็นออเดอร์ปัจจุบันด้วย. Passcode, ห้องปลายทาง และกฎของฟอร์มเต็มไม่เปลี่ยน

## ตั้งค่าห้องปลายทางจากหน้าเว็บ
เปิดส่วน "ตั้งค่าห้องปลายทาง" ใส่ Telegram bot token, Telegram chat id, Discord webhook URL ได้เอง. ค่าเก็บใน localStorage ของเบราว์เซอร์และส่งไปกับทุก request. ช่องที่เว้นว่างจะใช้ env var ด้านบนเป็นค่าเริ่มต้น (ตั้งทีละช่องได้). ยังต้องใส่ Passcode เสมอ
ข้อจำกัดด้านความปลอดภัย: webhook ต้องเป็น `https://discord.com|discordapp.com/api/webhooks/<id>/<token>` เท่านั้น (ไม่ตาม redirect), chat id เป็นตัวเลขหรือ `@username`, token ต้องตรงรูปแบบ BotFather. ไม่มีการ log ค่าเหล่านี้ และ error ที่ส่งกลับไม่มี token. ผู้ที่ได้ Passcode ส่งเข้าห้องใดก็ได้ผ่านบอท/webhook ของตัวเอง จึงควรใช้ Passcode ยาวและอย่ากรอกค่าบนเครื่องสาธารณะ (XSS ในหน้านี้จะอ่าน localStorage ได้)
## Deploy
1. push โฟลเดอร์นี้ขึ้น Git. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git
2. Build command: ว่าง. Build output directory: `public`. Root directory: `trade-signal-sender` (ถ้าเป็น subfolder ของ repo)
3. Settings → Variables and Secrets → เพิ่ม 4 ตัวด้านบน (ชนิด Secret) ทั้ง Production และ Preview แล้ว redeploy
4. หรือใช้ CLI: `npx wrangler pages deploy public --project-name trade-signal-sender` แล้วตั้ง secret ด้วย
   `npx wrangler pages secret put ACCESS_PASSCODE --project-name trade-signal-sender` (ทำซ้ำทั้ง 4 ตัว)

## ทดสอบ local
- `npm test` ทดสอบ logic ด้วย fetch จำลอง (ไม่ใช้ secret จริง)
- `cp .dev.vars.example .dev.vars` ใส่ค่าจริง แล้ว `npm run dev` เปิด http://localhost:8788

## รูปแบบข้อความ (Template)
ใช้ template เดียว ข้อความเหมือนกันทั้ง Telegram และ Discord (Discord ครอบด้วย code block):
```
🟢 BUY XAUUSD
📅 15/05/2025 14:30
จุดเข้า: 2350
จุดเติม 1: 2340
จุดเติม 2: 2330
SL: 2320
TP: 2370
Note: ...
```
- บรรทัดจุดเติมแสดงเฉพาะเมื่อมี, TP และ Note แสดงเฉพาะเมื่อกรอก. 🟢 = BUY, 🔴 = SELL
- วันที่-เวลา: server ใส่ให้อัตโนมัติตอนส่ง เวลา Asia/Bangkok รูปแบบ `dd/mm/yyyy HH:mm`. ฟอร์มเต็มมีช่อง "วันที่-เวลา" เพื่อกำหนดเอง (รูปแบบเดียวกัน) ถ้าเว้นว่างจะใช้เวลาตอนส่ง. โหมดด่วนใช้เวลาอัตโนมัติเสมอ
- ฟอร์มเต็ม: ช่อง "จุดเติม" ใส่หลายค่าคั่นด้วยเว้นวรรคหรือ `,` เช่น `2340 2330`

กฎตรวจสอบที่ server: BUY: SL < Entry, SELL: SL > Entry. จุดเติมต้องเป็นตัวเลข > 0, อยู่ระหว่าง Entry กับ SL (BUY: SL < จุดเติม < Entry, SELL: Entry < จุดเติม < SL), ไม่ซ้ำกัน, ไม่เกิน 5 จุด และจะเรียงจากใกล้ Entry ไปไกลก่อนส่ง.
