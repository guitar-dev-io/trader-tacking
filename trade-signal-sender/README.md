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
