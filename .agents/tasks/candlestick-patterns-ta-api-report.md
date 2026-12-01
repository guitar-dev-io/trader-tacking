# รายงาน: รูปแบบแท่งเทียนเพิ่ม + `ta` API สำหรับสคริปต์ผู้ใช้
Repo: `/Users/anuwat.t/_private/trader-tacking` · branch `feat/candlestick-patterns-ta-api` (base `63e07c2`) · worktree `.worktrees/candlestick-patterns-ta-api`
คอมมิต: `95b27a7` (ส่วน A: patterns) และ `09eb06b` (ส่วน B: `ta.ind` / `ta.list`) · head = `09eb06b7f6d9f598e2ef2209ec3fb2cf71b87bd8`
---
## 0. ข้อควรรู้ก่อน (สำคัญ)
**UI ของกราฟยังใช้ตารางเก่า 11 ตัวใน `src/chart/indicators.ts` และไม่ได้ import ไลบรารีใหม่ (`src/core/indicators/`)** ดังนั้นรูปแบบแท่งเทียนที่เพิ่มในงานนี้ **จะยังไม่เห็นบนหน้าจอ** จนกว่าจะเชื่อมไลบรารีเข้ากับ UI (picker / การวาด marker). สิ่งที่ผู้ใช้เข้าถึงได้จริงตอนนี้คือผ่านสคริปต์ JS ของตัวเอง: `ta.ind('candles2', ...)` (ดูหัวข้อ 3). `src/chart/custom.ts` เป็นไฟล์เดียวใน `src/chart/` ที่ import ไลบรารีนี้ (เพิ่มในงานนี้).
---
## 1. รูปแบบที่เพิ่ม (ส่วน A, `src/core/indicators/patterns.ts`)
detector แยกใหม่ ผลลัพธ์เป็น labels/markers อย่างเดียว ไม่แตะ `src/core/analysis.ts` และไม่แตะ 8 รูปแบบเดิม/indicator `candles` เดิม. เพิ่ม **19 กลุ่ม (25 ชื่อรูปแบบ)**:
Bullish/Bearish Harami, Harami Cross, Piercing Line, Dark Cloud Cover, Three White Soldiers, Three Black Crows, Three Inside Up/Down, Three Outside Up/Down, Bullish/Bearish Marubozu, Spinning Top, Dragonfly / Gravestone / Long-legged Doji, Hanging Man, Inverted Hammer, Tweezer Top/Bottom, Morning/Evening Doji Star, Bullish/Bearish Abandoned Baby.
กฎเขียนจากนิยามสาธารณะ เกณฑ์ (threshold) อธิบายไว้ในคอมเมนต์โค้ด.

## 2. ที่ข้าม
ตามข้อความคอมมิต `95b27a7` ที่ข้ามคือกลุ่ม P2/P3 ทั้งหมด (ยังไม่ได้เริ่ม):
- **P1 ไม่ทำ: ไม่มี** (กลุ่มที่เพิ่มด้านบนคือรายการที่ทำ; คอมมิตไม่ได้ระบุ P1 ที่ค้าง)
- **P2 ไม่ทำ:** Belt Hold, Kicking, Three-Line Strike, Rising/Falling Three Methods, Tristar, Breakaway, Hikkake, Matching Low, Stick Sandwich, Advance Block, Counterattack, Separating Lines, Tasuki Gap, Upside/Downside Gap Three Methods
- **P3:** ทั้งหมดไม่ทำ

## 3. การลงทะเบียน (registry) และ test ที่เกี่ยวข้อง
- ลงทะเบียนเป็น **indicator เดียว `candles2`** ("Candlestick Patterns (extended)", `nameTh` รูปแบบแท่งเทียน (ชุดขยาย), category `patterns`, placement `overlay`) มี input แบบ bool สลับเปิด/ปิดต่อกลุ่ม + สวิตช์ `bull`/`bear`/`neutral` + trend lookback + tweezer tolerance. เลือกแบบนี้แทนการแยก ~19 indicator เพื่อไม่ให้ picker เต็ม และใช้ ATR ครั้งเดียวต่อรอบ marker.
- **test จำนวน registry:** `count()` เพิ่ม 104 → 105 ข้ออ้าง `count() >= 100` ไม่ต้องแก้และยังผ่าน.
- **test รายการ repaint:** `candles2` เป็น causal (ไม่ repaint) จึง **ไม่ใส่ `repaints: true`** รายการยังเป็น `['fractals','linregch','vprofile','zigzag']` และ test นั้นไม่ถูกแก้. test ทั่วไปของ registry/alignment/no-look-ahead ครอบคลุม `candles2` อัตโนมัติ.
- test ใหม่ใน `tests/unit/indicators.test.js`: 1 test ต่อกลุ่ม × ทิศทาง (positive, negative, no look-ahead, เคสกลับด้าน) + test registry.

## 4. `ta` API ใหม่ (ส่วน B, `src/chart/custom.ts`)
ฟังก์ชันเดิม 13 ตัวไม่เปลี่ยน. เพิ่ม:
| ฟังก์ชัน | signature | หมายเหตุ |
|---|---|---|
| `ta.ind` | `ta.ind(id: string, params?: Record<string, unknown>): Record<outputKey, (number\|null)[]>` | รัน indicator ใดก็ได้ในไลบรารี (ทั้ง `ALL` รวม `candles2`) บนแท่งของสคริปต์; array ยาวเท่า bars (`null` = ยังไม่มีค่า); `params` ผ่าน `normalize` ของไลบรารี; id ไม่มี → throw `ta.ind: indicator '<id>' ไม่มี (ดู ta.list())` แสดงเป็น script error |
| `ta.list` | `ta.list(): string[]` | id ทั้งหมดของไลบรารี |
sandbox เดิมไม่เปลี่ยน. ฟังก์ชันที่ export เพิ่ม: `libInd`, `libList`. เพิ่ม example "Library: MACD histogram" และบรรทัดในคอมเมนต์ `TEMPLATE`.
ตัวอย่าง:
```js
const m = ta.ind('macd', { fast: input('fast', 12), slow: input('slow', 26), signal: input('signal', 9) });
plot('MACD hist', m.hist, { pane: 'sub', type: 'histogram' });
const b = ta.ind('bb', { period: 20 });   // {upper, middle, lower, ...}
```
หมายเหตุ: `ta.ind` คืนเฉพาะ `values` (ต่อ output key). markers ของ `candles2` ไม่ถูกส่งผ่านทาง `ta.ind` ตามโค้ดปัจจุบัน (`compute(...).values` เท่านั้น).

## 5. ผลการตรวจ (รันใน worktree ที่ head `09eb06b`)
| รายการ | ผล |
|---|---|
| `npm run typecheck` | ผ่าน: `svelte-check found 0 errors and 0 warnings` (tsc ทั้งสองโปรเจกต์ผ่าน) |
| `npm test` | ผ่าน: tests 176, pass 176, fail 0 (base มี 104 indicator; หลังเพิ่มมี test ใหม่รวม `user script ta.ind`) |
| `npm run test:ui` | **70/74 ผ่าน** ล้ม 4 ตัว ตรงกับ base ที่ทราบ (ล้มที่ `19e2bbd` และ `63e07c2` อยู่แล้ว): (1) `tools section: buttons, CSV toggle and API line render`, (2) `smart alerts: preset button ... Demand/Supply-zone rule`, (3) `smart alerts: simulated candle into the zone ...`, (4) `suite crashed "Cannot read properties of null (reading 'click')"` |
- **ล้มใหม่เทียบ base: ไม่มี** (เหลือ 4 ตัวเดิมพอดี จึงไม่ต้องสร้าง worktree ของ `63e07c2` เทียบเพิ่ม). ไม่ได้แก้ 4 ตัวนี้ตามที่สั่ง.

## 6. ตรวจไฟล์ที่ต้องไม่เปลี่ยน
`git diff 63e07c2...HEAD --stat` มี 3 ไฟล์เท่านั้น: `src/chart/custom.ts`, `src/core/indicators/patterns.ts`, `tests/unit/indicators.test.js` (240 บรรทัดเพิ่ม, 4 ลบ). ไม่มีการเปลี่ยนใน `countdown.ts`, `bar-close.ts`, `chart/link.ts`, `mtf-link.ts`, `data-trust.ts`, `backtest-stats.ts`, `src/ui/backtest/`, `ref-feed.ts`, `RefPriceToggle.svelte`, `src/pages/news/*`, `src/chart/ind-*.ts`, `src/ui/indicators/`, `Watchlist.svelte`, `wl-symbols.ts`, `side-panel.css` และ `src/core/analysis.ts` ไม่เปลี่ยน.

## 7. สิ่งที่ต้องให้ผู้ใช้ตัดสินใจ/ทราบ
1. ต้องเชื่อมไลบรารี (105 indicator) เข้ากับ UI กราฟ ก่อนผู้ใช้จะเห็นรูปแบบใหม่บนจอ (หัวข้อ 0).
2. `ta.ind` ยังไม่ส่ง markers ของ `candles2` กลับให้สคริปต์ ถ้าต้องการให้สคริปต์วาดป้ายรูปแบบจากไลบรารีได้ ต้องขยาย API เพิ่ม.
3. รูปแบบ P2/P3 ยังไม่ทำ (หัวข้อ 2).
