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

## โหมดด่วน
ติ๊ก "โหมดด่วน" บนหน้าเว็บ: เหลือแค่ Passcode / Symbol / Entry / SL กับปุ่ม BUY และ SELL ใหญ่ๆ กดแล้วส่งทันที (ไม่ส่ง TP/Note). เบราว์เซอร์จำ Symbol ล่าสุด, โหมดที่เลือก และ Passcode (ตลอด session ของแท็บ) ให้. Server ยังเช็ค SL ฝั่งถูกต้องเหมือนเดิม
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

## รูปแบบข้อความ
```
🟢 BUY XAUUSD
Entry: 2300.5
SL: 2295
TP: 2310
Note: ...
```
Server เช็คว่า BUY: SL < Entry, SELL: SL > Entry ก่อนส่ง.
