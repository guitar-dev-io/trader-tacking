# รายงานตรวจสอบ: ความครอบคลุมของ Indicator (อ่านอย่างเดียว ไม่แก้โค้ด)

Repo: `/Users/anuwat.t/_private/trader-tacking` · branch `feat/offline-periodic-sync` (63e07c2) · worktree `.worktrees/offline-periodic-sync`
คอมมิตที่เพิ่มไลบรารี: `19e2bbd` (อยู่ใน history ของ branch นี้)

---

## 1. สรุปคำตอบ (อ่านส่วนนี้ส่วนเดียวก็พอ)

1. **ไลบรารีมี 104 indicator จริง** (นับจากการ build `src/core/indicators/index.ts` แล้วอ่าน `ALL`, ไม่ได้เชื่อ commit message): เส้นค่าเฉลี่ย 18, แนวโน้ม 16, โมเมนตัม 25, ความผันผวน 16, วอลุ่ม 16, ราคา/ระดับ 5, สถิติ 6, แท่งเทียน 2. เป็นโค้ดคำนวณล้วน (ไม่มี DOM) มี registry, `normalize` พารามิเตอร์, `search` ภาษาไทย/อังกฤษ. unit test 23 ข้อ **ผ่านทั้งหมด** (รันแล้ว: `node --test tests/unit/indicators.test.js` → pass 23, fail 0).
2. **UI ใน repo นี้ยังไม่ได้ใช้ไลบรารีใหม่เลย** ไม่มีไฟล์ใดใน `src/` (นอก `src/core/indicators/`) import `core/indicators` หรือ `gen/indicators.js`. กราฟยังใช้ตารางเก่า `src/chart/indicators.ts` ที่มีแค่ **11 ตัว** (SMA, EMA, WMA, Bollinger, Donchian, Keltner, RSI, MACD, Stochastic, ATR, CCI) + สคริปต์ JS ที่ผู้ใช้เขียนเอง (`src/chart/custom.ts`). ไฟล์ `src/chart/ind-*.ts` และ `src/ui/indicators/` **ไม่มีอยู่** ใน worktree นี้ (ตรวจแล้ว) ตรงกับที่ผู้ใช้บอกว่าอยู่อีกเครื่อง.
3. **จำนวน 104 ใกล้เคียงชุด built-in ของ TradingView ในรุ่น Charting Library** (รายการเอกสารอย่างเป็นทางการมีราว 100+ รายการ และเอกสารเขียนว่า "more than 100 indicators") และมากกว่า MetaTrader 5 ที่มี built-in 38 ตัว. คำว่า "หลายร้อย" ที่ผู้ใช้เห็นส่วนใหญ่มาจาก (ก) สคริปต์ชุมชน (TradingView อ้าง 100,000+), (ข) รูปแบบแท่งเทียน (~60 ใน TA-Lib), (ค) เครื่องมือวาด, ไม่ใช่ indicator คำนวณ built-in ล้วน ๆ.
4. **ช่องว่างที่ใหญ่ที่สุดและถูกที่สุดที่จะปิด** เรียงตามคุ้มค่า: (a) แท่งเทียนจาก 8 → ~40-60 รูปแบบ, (b) เปิดไลบรารี 104 ตัวให้สคริปต์ JS ของผู้ใช้เรียกใช้ได้ (ตอนนี้ `ta` ใน custom.ts มีแค่ 12 ฟังก์ชัน), (c) indicator ที่ยังขาดอีก ~60-100 ตัวตามตารางหัวข้อ 4, (d) เครื่องมือวาดเพิ่ม (Pitchfork, Fib fan/arc/time, Gann, Elliott, ellipse, triangle). การนำเข้า Pine Script จริงเป็นงานใหญ่สุดและเสี่ยงสุด ไม่แนะนำเป็นขั้นแรก (ให้ผู้ใช้ตัดสิน, ดูหัวข้อ 6).

---

## 2. หลักฐาน (1): ไลบรารี indicator ที่มีอยู่

### 2.1 โครงสร้างไฟล์ (`src/core/indicators/`)
| ไฟล์ | หน้าที่ |
|---|---|
| `types.ts` | `IndicatorDef`, `InputDef`, `OutputDef`, `CalcResult`, `CATEGORIES` (8 หมวด) |
| `index.ts` | `ALL`, `BY_ID`, `get`, `defaults`, `normalize`, `compute`, `search`, `label`, `valuesAt`, `count`, `byCategory`, `offsetOf` |
| `util.ts` | ฟังก์ชันพื้นฐาน O(n) (sma, ema, rma, wma, highest/lowest, linreg ฯลฯ) |
| `ma.ts` `trend.ts` `momentum.ts` `volatility.ts` `volume.ts` `levels.ts` `stats.ts` `patterns.ts` | ตัวนิยามแยกตามหมวด |
| `scripts/build-core.mjs` | `NODE_DIRS = ['indicators']` → build เป็น `gen/indicators.js` (ใช้ใน test) |
| `tests/unit/indicators.test.js` | test (391 บรรทัด) |

### 2.2 รายชื่อครบทั้ง 104 (id · `*` = วาดบนราคา, ไม่มี `*` = แยกหน้าต่างล่าง)
**เส้นค่าเฉลี่ย (18, ทั้งหมด overlay):** sma, ema, wma, dema, tema, trima, hma, kama, alma, vwma, smma, zlema, t3, lsma, mcginley, frama, vidya, supersmoother
**แนวโน้ม (16):** ichimoku*, supertrend*, psar*, adx, aroon, vortex, trix, massindex, chandekroll*, linregch* (repaint), chop, alligator*, gator, fractals* (repaint), zigzag* (repaint), vhf
**โมเมนตัม (25):** rsi, stoch, stochrsi, macd, ppo, roc, mom, willr, cci, cmo, uo, ao, ac, dpo, tsi, fisher, coppock, elderray, rvgi, smi, crsi, stc, bop, kst, qstick
**ความผันผวน (16):** atr, natr, bb*, bbpctb, bbw, keltner*, donchian*, stdev, hv, chaikinvol, ulcer, envelopes*, starc*, chandelier*, rvi, squeeze
**วอลุ่ม (16, ต้องมี volume; บน MT5 เป็น tick volume):** volume, obv, ad, chaikinosc, cmf, mfi, vwap*, avwap*, vprofile* (repaint), force, eom, pvt, nvi, pvi, klinger, volosc
**ราคา/ระดับ (5):** pivots* (5 สูตร), prevhl*, sessionhl*, ha* (Heikin Ashi), adr*
**สถิติ (6):** correl (ต้องมี symbol ที่สอง), lrslope, rsquared, zscore, median*, percentrank
**แท่งเทียน (2):** candles* (8 รูปแบบ), tdseq* (TD Sequential setup)

ที่ commit message ว่า "104" ถูกต้อง (18+16+25+16+16+5+6+2).

### 2.3 วิธีลงทะเบียน
แต่ละหมวดเป็น array `const MA / TREND / MOMENTUM / VOLATILITY / VOLUME / LEVELS / STATS / PATTERNS: IndicatorDef[]` แล้ว `index.ts` ต่อกัน: `export const ALL = [...MA, ...TREND, ...]` และสร้าง `BY_ID` จาก `ALL`. ไม่มี side-effect registration, ต้องแก้ array ในไฟล์หมวด.

### 2.4 พารามิเตอร์ (inputs) และผลลัพธ์ (outputs)
- `InputDef`: `key, label, type ('int'|'float'|'select'|'bool'|'source'|'time'|'symbol'), default, min, max, step, options`. ตัวอย่าง: rsi `period=14, source=close`; macd `fast=12, slow=26, signal=9`; bb `period=20, mult=2`; ichimoku `tenkan=9, kijun=26, senkou=52, disp=26`; vwap `anchor=session, source=hlc3, b1=1, b2=2, dayStart=0`; kst มี 9 พารามิเตอร์.
- `OutputDef`: `key, label, kind ('line'|'histogram'|'dots'|'step'|'candles'|'value'), color, color2, width, style, hidden, offset (เลื่อนบาร์ เช่น Ichimoku cloud), gaps`.
- ค่าที่คืน `CalcResult`: `values` (array ยาวเท่า bars, `null` = ช่วง warm-up), `colors` (สีต่อแท่ง), `markers` (ป้ายบนแท่ง), `profile` (Volume Profile).
- `calc(bars, params, ctx)`; `ctx` = `tfSec, tzOffset, secondary (สัญลักษณ์ที่สอง), range (ช่วงที่มองเห็น)`.
- metadata: `id, name, nameTh, tags, category, placement, desc (ไทย 1 ประโยค), levels, format, volume, secondary, repaints`.
- `compute(id, bars, params, ctx)` ใช้ `normalize` ตัดคีย์แปลกปลอม, บีบค่าให้อยู่ใน min/max, เติมค่า default.

### 2.5 วิธีเพิ่ม indicator ใหม่ (ตามแพตเทิร์นในโค้ด)
1. เพิ่ม object `IndicatorDef` ลงใน array ของหมวดที่เหมาะสม (เช่น `momentum.ts`) โดยใช้ helper ใน `util.ts` (`I.int/…`, `src`, `sma`, `rma`, `runs`, `zip` ฯลฯ ตามที่ไฟล์หมวดอื่นใช้). ต้องมี `nameTh` และ `desc` เป็นภาษาไทย (test บังคับ), สีเป็น hex, default อยู่ในช่วง min/max.
2. ไม่ต้องแก้ `index.ts` ถ้าเพิ่มในหมวดเดิม. หมวดใหม่ต้องเพิ่มใน `Category` + `CATEGORIES` (types.ts) และ array ใน `index.ts`.
3. ถ้า repaint ได้ ต้องใส่ `repaints: true` และอัปเดต `assert.deepEqual(... repaints ..., ['fractals','linregch','vprofile','zigzag'])` ใน test (test ล็อกรายการนี้ไว้).
4. `npm test` (มี `pretest` = `build:core`) เพื่อ build `gen/indicators.js` ก่อน.
หมายเหตุ: มี test ชื่อ `registry` ที่ตรวจว่า `count() >= 100` และรายการ `classic` ต้องไม่หาย.

### 2.6 test ครอบคลุมอะไร (`tests/unit/indicators.test.js`, 23 test, ผ่านหมด)
- **Registry**: id/ชื่อไม่ซ้ำ, หมวดถูกต้อง, ชื่อ/คำอธิบายไทย (<140 ตัวอักษร), สี, default อยู่ในช่วง, รายการ repaint ถูกล็อก.
- **ค้นหา** อังกฤษ/ไทย/alias.
- **ทุกตัว**: array ยาวเท่า bars, ค่าเป็น finite หรือ null, เติม default ได้.
- **ไม่มี look-ahead**: ต่อแท่งใหม่แล้วค่าเก่าไม่เปลี่ยน (ยกเว้น 4 ตัวที่ติดธง repaint).
- **ค่าอ้างอิง**: primitive เทียบ brute-force, MA ด้วยมือ, RSI ตามตาราง StockCharts, MACD/PPO/TRIX, Bollinger/Keltner/Donchian/Envelopes/STARC/StdDev, ATR/NATR, ADX ตามขั้นตอน Wilder, Stoch/WillR/CCI/CMO/ROC/MOM/UO/StochRSI, ช่วงค่า oscillator, Ichimoku/Aroon, SuperTrend/PSAR/Chande Kroll/Vortex/Mass Index/Alligator/Gator, Fractals/ZigZag, LinReg และสถิติ, กลุ่มโมเมนตัมอื่น, ความผันผวน, วอลุ่ม (OBV…Volume Profile), ระดับ (pivots 5 สูตร, Heikin Ashi, ADR), แท่งเทียน + TD Sequential, ความเร็ว 20k บาร์.
- **ข้อจำกัดของ test**: ค่าอ้างอิงส่วนใหญ่ทำมือ/สูตร brute-force ที่ผู้เขียนเดียวกันเขียน ไม่ได้เทียบกับ TA-Lib/TradingView จริง (มีแค่ RSI ที่เทียบกับตารางเผยแพร่). ผมไม่ได้ตรวจสูตรทีละตัว.

---

## 3. หลักฐาน (2): UI hook ที่มีใน repo ตอนนี้

### มีอะไร
- `src/chart/indicators.ts` (117 บรรทัด): `DEFS: Record<string, IndicatorDef>` แบบเก่า รูปแบบ `{name, pane:'main'|'sub', params:{period…}, lines:{key:color}, levels, calc(candles, params) → {key: Point[]}}`. มี 11 ตัวตามข้างบน และ `heikinAshi`. export เป็น `IND` (`src/app.ts:6` import).
- `src/chart/chart.ts`: `buildIndicators()` (บรรทัด ~99), `updateIndicators()`, `addIndicator()`, `editIndicator()` (เมนูแก้ค่า), `openIndicatorMenu()` (เมนูเพิ่ม: รายการ `IND.DEFS` + สคริปต์ผู้ใช้ + "เขียน indicator ใหม่…"), ปุ่ม `#ind-btn`. สถานะเก็บที่ `S.inds` / `store 'inds'` (`src/state.ts:78`), เป็น `{id, type, params, scriptId?}`.
- `src/chart/custom.ts`: ตัวรันสคริปต์ JS ของผู้ใช้ผ่าน `new Function(...)` ให้ `candles, open, high, low, close, input(), ta, plot(), hline(), marker()`. `ta` มีเพียง sma, ema, rma, wma, stdev, highest, lowest, change, rsi, tr, atr, crossover, crossunder, และมีตัวอย่าง (`EXAMPLES`) + `TEMPLATE`.
- `src/core/pine-export.ts`: ส่งออก **รูปวาด** เป็น Pine Script v6 (ทิศทางออกเท่านั้น ไม่ใช่นำเข้า indicator).
- ในโค้ดไลบรารี `index.ts` มี comment ว่าจะใช้กับเครื่องมือ Claude `get_indicator` แต่ไม่พบการลงทะเบียนเครื่องมือนั้นใน `src/` (grep เจอแค่ comment).

### สิ่งที่ขาดถ้าไม่มี UI ที่ยังไม่ push
- ตัวเลือก/ค้นหา indicator (ตัว `search()` และ `CATEGORIES` พร้อมแล้ว แต่ไม่มี dialog).
- หน้าตั้งค่าที่สร้างจาก `inputs` (int/float/select/bool/source/symbol).
- ตัวเรนเดอร์ที่รู้จัก `OutputDef.kind` ทั้ง 6 แบบ, `offset` (Ichimoku), `colors` ต่อแท่ง, `markers` (แท่งเทียน/TD), `profile` (Volume Profile), `levels`/`format`, การวางหลาย pane.
- ตัวแปลง: ไลบรารีคืน array ยาวเท่า bars (null = ว่าง) และเวลาเป็น "UTC + tzOffset" ส่วนกราฟเดิมใช้ `Point[]` `{time,value}`; ต้องมี adapter.
- การย้ายข้อมูลที่บันทึกไว้ (`S.inds` แบบ `{type:'sma'…}` ของเก่า) ไปยัง id ของไลบรารีใหม่.
- การส่ง `ctx` (tfSec, tzOffset, secondary สำหรับ correl, range สำหรับ Volume Profile) และข้อมูลวอลุ่ม.
- ผลคือ ผู้ใช้เห็น **11 ตัว** ในแอปที่ build จาก repo นี้ ไม่ใช่ 104.
- อย่าสมมติว่า UI บนอีกเครื่องเสร็จหรือเข้ากันได้ ตรวจรูปแบบ state `S.inds` ก่อนผสาน.

---

## 4. หลักฐาน (3): เทียบกับชุดที่รู้จัก + รายการที่ขาด

### 4.1 แหล่งอ้างอิง (ที่เปิดอ่านได้จริง)
- TradingView Charting Library — [Indicators list](https://www.tradingview.com/charting-library-docs/latest/ui_elements/indicators/Indicators-List/) (รายชื่อ built-in ของ Advanced Charts ~100 รายการ; หน้าเอกสาร [Indicators](https://www.tradingview.com/charting-library-docs/latest/ui_elements/indicators/) ระบุ "more than 100 indicators"). หมายเหตุ: นี่คือชุดของ *Charting Library* ไม่ใช่เว็บ tradingview.com ทั้งหมด (เว็บมีมากกว่า) ผมหาตัวเลขรวมของ built-in บนเว็บจากแหล่งทางการไม่ได้ จึงไม่ยืนยันตัวเลข.
- TradingView [Social network](https://www.tradingview.com/social-network/): "hundreds of built-in indicators" และ "100,000+ free" จากชุมชน.
- TradingView [Automatic candlestick pattern detection](https://www.tradingview.com/support/solutions/43000584462-automatic-candlestick-pattern-detection/): รูปแบบแท่งเทียนอยู่ที่ Indicators → Technicals → Patterns.
- MetaTrader 5 / MQL5 — [ENUM_INDICATOR](https://www.mql5.com/en/docs/constants/indicatorconstants/enum_indicator) (built-in 38 ตัว ไม่นับ IND_CUSTOM) และ [ENUM_OBJECT](https://www.mql5.com/en/docs/constants/objectconstants/enum_object) (วัตถุบนกราฟ ~46 ชนิด รวมเครื่องมือวาด ลูกศร ปุ่ม ป้าย). หน้า help ของ metatrader5.com ที่ลองเปิดคืน 404/ว่าง จึงใช้ MQL5 docs แทน.
- TA-Lib — [Functions](https://ta-lib.org/functions/) (เว็บใหม่ จัดหมวด Cycle, Math, Momentum, Overlap, Pattern Recognition ~60 รูปแบบ `CDL*`, Price Transform, Statistic, Volatility, Volume. เว็บใหม่นี้มีฟังก์ชันที่เพิ่มจาก TA-Lib ดั้งเดิม เช่น SUPERTREND, ICHIMOKU, KDJ จึงเกิน ~150 ของรุ่นดั้งเดิมที่รู้จักทั่วไป).
- ข้อมูลเสริมจากความรู้ทั่วไป (ไม่ได้ตรวจกับแหล่งใหม่): TA-Lib รุ่นดั้งเดิมมีราว 150-160 ฟังก์ชัน; ผมจึงใช้รายการบนเว็บใหม่เป็นฐานเทียบ.

### 4.2 ตารางช่องว่าง แยกตามหมวด
ลำดับความสำคัญ: **P1** = ผู้เทรดรายย่อยใช้บ่อย ทำง่าย; **P2** = ใช้พอสมควร; **P3** = เฉพาะกลุ่ม/หายาก/ต้องข้อมูลพิเศษ. ที่มา: TV = รายการ Charting Library, MT5 = ENUM_INDICATOR, TA = ta-lib.org.

#### เส้นค่าเฉลี่ย / overlay
| ที่ขาด | พบใน | ลำดับ |
|---|---|---|
| Guppy Multiple MA (GMMA), MA Ribbon / Multiple MA | TV | P1 |
| MA Cross / EMA Cross / MA with EMA Cross (เส้นคู่พร้อมสัญญาณตัด) | TV | P1 (เป็น preset ของ sma/ema ที่มีอยู่) |
| Moving Average Channel / Price Channel | TV | P2 (Price Channel ≈ donchian ที่มี) |
| Hamming MA | TV | P3 |
| MAMA/FAMA (MESA), HT_TRENDLINE, MAVP (period แปรผัน), MIDPOINT/MIDPRICE | TA | P3 |
| MACDEXT/MACDFIX/MA เลือกชนิด (type selectable) | TA | P3 (ถ้าใส่ตัวเลือกชนิด MA ใน input จะครอบหลายตัว) |
| AMA (MT5) | MT5 | ซ้ำ kama ที่มี ไม่ต้องทำ |
| SAREXT, Chop Zone, ACCBANDS, CKSP(มีแล้ว) | TA/TV | P3 |

#### แนวโน้ม
| ที่ขาด | พบใน | ลำดับ |
|---|---|---|
| ADXR, ADXW (Wilder), DX, +DI/-DI แยก, +DM/-DM | MT5, TA, TV | P2 (adx มีแล้ว ให้ pdi/mdi) |
| Aroon Oscillator (แยก) | TA | P3 (aroon มี osc อยู่แล้ว) |
| Trend Strength Index | TV | P3 |
| Elder Impulse, Elder SafeZone | (นอกรายการหลัก) | P2 |
| Hilbert/Ehlers: HT_TRENDMODE | TA | P3 |

#### โมเมนตัม / ออสซิลเลเตอร์
| ที่ขาด | พบใน | ลำดับ |
|---|---|---|
| OsMA (MACD histogram แบบ MT5 — มี hist อยู่ใน macd แล้ว แค่แยกตัว) | MT5 | P2 |
| DeMarker | MT5 | P1 |
| APO / Price Oscillator | TA, TV | P2 |
| Stochastic Fast (STOCHF), KDJ, Premier Stochastic | TA | P2 |
| WaveTrend, Center of Gravity, CTI, Efficiency Ratio, IMI, IBS, MACD-V, Derivative Osc, Forecast Osc | TA | P2-P3 |
| ROCP / ROCR / ROCR100 | TA | P3 (ตัวแปรของ roc) |
| Williams AD (WAD), Swing Index / ASI | TA, TV | P3 |
| Relative Strength Comparison / Ratio / Spread | TV | P2 (ต้องมีสัญลักษณ์ที่สอง ไลบรารีมี `secondary`) |
| Rank Correlation Index | TV | P3 |
| Majority Rule | TV | P3 |
| Elder Force (มีแล้ว), Bears/Bulls Power (มีใน elderray) | MT5 | ไม่ต้องทำ |

#### ความผันผวน
| ที่ขาด | พบใน | ลำดับ |
|---|---|---|
| True Range (TR) เดี่ยว | TA | P2 |
| Volatility Close-to-Close, Zero Trend, O-H-L-C (Garman-Klass), Parkinson, Rogers-Satchell | TV, TA | P2 |
| Volatility Index (VIX) | TV | P3 (ต้องข้อมูลดัชนี ไม่ใช่การคำนวณ) |
| Standard Error, Standard Error Bands | TV | P2 |
| AVGDEV (average deviation) | TA | P3 |

#### วอลุ่ม
| ที่ขาด | พบใน | ลำดับ |
|---|---|---|
| Net Volume, Volume Delta / CVD | TV | P2 (CVD จริงต้อง tick/bid-ask ข้อมูลที่แอปอาจไม่มี) |
| PVO (Percentage Volume Oscillator), Relative Volume (RVOL) | TA | P1 (RVOL) / P2 (PVO) |
| Market Facilitation Index (Bill Williams) | MT5, TA | P2 |
| Volume Profile แบบ Fixed Range / Session | TV | P2 (มี visible-range อยู่แล้ว) |
| Advance/Decline, 52 Week High/Low | TV | P3 (ต้องข้อมูล breadth/ประวัติยาว) |

#### ราคา / ระดับ / transform
| ที่ขาด | พบใน | ลำดับ |
|---|---|---|
| Typical / Median / Average / Weighted Close price | TV, TA | P2 (ง่ายมาก) |
| Pivot แบบ Camarilla/Fib/Woodie/DeMark (ไลบรารีมี 5 สูตรแล้ว) | TV | ครอบแล้ว |
| Renko / Kagi / Line Break / Point & Figure / Range bars (ชนิดกราฟ ไม่ใช่ indicator) | TV | P2 (ต่างเลเยอร์: ชนิดกราฟ) |

#### วงจร (Cycles)
| ที่ขาด | พบใน | ลำดับ |
|---|---|---|
| HT_DCPERIOD, HT_DCPHASE, HT_PHASOR, HT_SINE, HT_TRENDMODE (Hilbert) | TA | P3 |
| Ehlers: SSF (มี supersmoother), Cyber/Cycle, Sine Wave | TA | P3 |
| Schaff Trend Cycle | TA, TV | มีแล้ว (`stc`) |
| ตอนนี้ไลบรารีไม่มีหมวด "cycles" | | P3 ทั้งหมด (ผู้เทรดรายย่อยแทบไม่ใช้) |

#### สถิติ
| ที่ขาด | พบใน | ลำดับ |
|---|---|---|
| Linear Regression Curve / TSF / Intercept / Angle | TA, TV | P2 |
| Variance, Skewness, Kurtosis, Percentile | TA | P3 |
| Beta (กับสัญลักษณ์อ้างอิง), Correlation-Log | TA, TV | P2 |
| Rolling Sharpe / Sortino | TA | P3 |

#### รูปแบบแท่งเทียน (ช่องว่างใหญ่สุด)
ไลบรารีมี 8 รูป (`PatternKey` ใน `src/core/analysis.ts:9`): Morning Star, Evening Star, Bullish/Bearish Engulfing, Hammer/Pin bar, Shooting Star, Doji, Inside Bar. TA-Lib มี ~60 `CDL*` ตามหน้า Functions. ที่ควรเพิ่มก่อน:
- **P1 (รูปที่คนรู้จักและใช้จริงมากสุด ~15):** Harami / Harami Cross, Piercing Line, Dark Cloud Cover, Three White Soldiers, Three Black Crows, Three Inside Up/Down, Three Outside Up/Down, Marubozu, Spinning Top, Dragonfly/Gravestone/Long-legged Doji, Hanging Man, Inverted Hammer, Tweezer Top/Bottom, Morning/Evening Doji Star, Abandoned Baby.
- **P2:** Belt Hold, Kicking, Three-Line Strike, Rising/Falling Three Methods, Tristar, Breakaway, Hikkake, Matching Low, Stick Sandwich, Advance Block, Counterattack, Separating Lines, Tasuki Gap, Upside/Downside Gap Three Methods.
- **P3:** ที่เหลือ (Two Crows, Concealing Baby Swallow, Ladder Bottom, Unique 3 River, In/On Neck ฯลฯ).
- นอกจากนี้ TradingView มีตัวตรวจ **chart pattern อัตโนมัติ** (Technicals → Patterns, เอกสาร [Auto chart patterns](https://in.tradingview.com/support/solutions/43000690464-auto-chart-patterns-on-tradingview/)): สามเหลี่ยม, หัวไหล่, ธง ฯลฯ (P2-P3, ยากกว่าแท่งเทียนมาก เพราะต้องกำหนดเกณฑ์ swing/ความเอียง).
- หมายเหตุสถาปัตยกรรม: `candles` เป็น indicator เดียวที่รวมทุกรูปและใช้ตัวตรวจร่วมกับระบบ analysis (`_patterns`). การเพิ่มรูปใน `analysis.ts` จะกระทบ **ระบบวิเคราะห์ราคา/สัญญาณ** ด้วย (ความเสี่ยง: ผลวิเคราะห์เดิมเปลี่ยน). ทางเลือก: แยกตัวตรวจชุดใหม่ใน `patterns.ts` เฉพาะแสดงป้าย. → **เป็นการตัดสินใจของผู้ใช้/ทีม (ข้อ D2)**.

#### เครื่องมือวาด
แอปมี `ToolKind` (`src/chart/types.ts`): trend, ray, hline, vline, channel, fib, fibext, rect, brush, long, short, text, callout, arrowUp, arrowDown (15 ชนิดที่เก็บเป็นรูปวาด) + measure และ alert (2 แอ็กชัน). MT5 มี ~46 ชนิดวัตถุ ที่ขาด:
| ที่ขาด | ลำดับ |
|---|---|
| Fibonacci time zones, fan, arcs, channel | P1-P2 (fib fan/time zones ใช้พอสมควร) |
| Andrews' Pitchfork (+ Schiff) | P1 |
| Ellipse, Triangle | P2 |
| Linear Regression Channel, StdDev Channel | P2 (มี indicator `linregch` แล้ว แต่ไม่ใช่วัตถุวาดแก้ไขได้) |
| Arrowed Line, Trend by Angle, Extended line, Info line, Cross line | P1-P2 |
| Gann line/fan/grid, Cycle lines | P2-P3 |
| Elliott Motive/Correction wave | P2 |
| Date range / Price range / Date&price range (กล่องวัด), Anchored VWAP แบบวาด | P2 |
| Emoji/ไอคอน (thumbs up, check, stop, buy/sell sign) | P3 |
| (TradingView มีเครื่องมือวาดมากกว่านี้อีกมาก เช่น ตัวชี้ pattern/ forecast / projection; ผมหาจำนวนทางการไม่ได้ จึงไม่ระบุตัวเลข) | |

---

## 5. หลักฐาน (4): "หลายร้อย" ในเครื่องมืออื่นหมายถึงอะไร

| แหล่งที่มาของตัวเลข | ขนาด (ที่ตรวจได้) | หมายเหตุ |
|---|---|---|
| Built-in ของ TradingView (Charting Library) | ~100+ ([list](https://www.tradingview.com/charting-library-docs/latest/ui_elements/indicators/Indicators-List/)) | ใกล้เคียง 104 ของเรา |
| Built-in ของ TradingView (เว็บ) | TV เขียนว่า "hundreds" ([social-network](https://www.tradingview.com/social-network/)) | ตัวเลขแน่นอนไม่ยืนยัน |
| สคริปต์ชุมชน TradingView | 100,000+ (ตามหน้าเดียวกัน) | นี่คือที่มาหลักของ "หลายร้อย/พัน" ที่ผู้ใช้เห็นเวลาค้นหา |
| MT5 built-in | 38 ([ENUM_INDICATOR](https://www.mql5.com/en/docs/constants/indicatorconstants/enum_indicator)) | น้อยกว่าไลบรารีของเรา; "หลายร้อย" ของ MT5 มาจาก Code Base/Market (ตัวเลขไม่ได้ตรวจ) |
| TA-Lib | ~150+ รวมแท่งเทียน ~60 ([ta-lib.org](https://ta-lib.org/functions/)) | ครึ่งหนึ่งไม่ใช่ indicator ที่วาดเป็นเส้น (math/transform) |
| เครื่องมือวาด | MT5 ~46 object type; TV มีมากกว่า | ถูกนับรวมใน "เครื่องมือ" เวลาคนบอกว่ามี "หลายร้อยเครื่องมือ" |

**ข้อสรุป:** ผู้ใช้บอกว่าเห็น "หลายร้อยอัน ... เครื่องมือ" น่าจะเป็นผลรวมของ built-in + แท่งเทียน + เครื่องมือวาด + (บางที่) สคริปต์ชุมชน. ตัวเลขนับเฉพาะ "built-in indicator ที่คำนวณและวาดเป็นเส้น" ของเครื่องมือส่วนใหญ่อยู่ราว 100-200. เราที่ 104 อยู่ในช่วงนั้นแล้ว (เมื่อต่อ UI) และเมื่อเพิ่มแท่งเทียน ~50 และตัวที่ขาด ~60-100 จะนับได้ ~250-300 ได้โดยไม่ต้องมีระบบสคริปต์ชุมชน.

---

## 6. เส้นทางที่เป็นไปได้: ความพยายาม / ความเสี่ยงกฎหมาย

ประมาณเวลาเป็นระดับสัมพัทธ์ (ผมไม่ได้วัดจริง) อ้างจากขนาดโค้ดที่มี: ไลบรารี 104 ตัวเป็นโค้ด ~1,300 บรรทัดรวม test 391 บรรทัดใน 1 commit.

| เส้นทาง | งาน | ความพยายาม | ความเสี่ยงกฎหมาย/ธุรกิจ | ข้อสังเกต |
|---|---|---|---|---|
| **A. เพิ่ม built-in อีก** (~60-100 ตัวจากตาราง 4.2) | เขียน `IndicatorDef` ตามแพตเทิร์นเดิม + test | ต่ำ-กลาง ต่อตัวเล็ก ทำเป็นชุดได้ | ต่ำ: สูตรมาตรฐานเป็นความรู้ทั่วไป; เขียนเองจากนิยามสาธารณะ ห้ามคัดลอกโค้ด Pine ของ TradingView/สคริปต์ปิดซอร์ส | ต้องมี UI ที่รองรับ output ที่หลากหลาย |
| **B. แท่งเทียนเพิ่ม** (8 → ~40-60) | ตัวตรวจแบบกฎ (ขนาดตัวแท่ง/เงา/ทิศทางก่อนหน้า) + test ต่อรูป | ต่ำ-กลาง | ต่ำ: นิยามรูปแบบเป็นความรู้ทั่วไป; TA-Lib เป็นไลบรารีโอเพนซอร์ส (ตรวจสัญญาณอนุญาตใช้ของมันก่อนถ้าจะอิงโค้ด — ผมไม่ได้อ่าน license ในขั้นนี้) | ผลตอบแทนต่อความพยายามสูงสุดสำหรับ "จำนวน"; ผลของ trend context ต่างกันมากตามเกณฑ์ |
| **C. ให้สคริปต์ JS ผู้ใช้เรียกไลบรารี** (`ta.*` ขยายเป็น 104 ตัว) | ขยาย `TA` ใน `src/chart/custom.ts` หรือเพิ่ม `ind('rsi',{...})` | ต่ำ | ต่ำ | ทำให้ผู้ใช้ประกอบ indicator ใหม่เอง = "จำนวนไม่จำกัด" โดยไม่ต้องรอเรา. ข้อควรระวัง: `custom.ts` รันด้วย `new Function` ไม่มี sandbox จริง ถ้าจะ **แชร์/นำเข้าสคริปต์จากคนอื่น** ต้องคิดเรื่องความปลอดภัย (ปัจจุบันเป็นสคริปต์ของผู้ใช้เอง) |
| **D. นำเข้า Pine Script** | ต้องมี parser + interpreter ของ Pine (series semantics, `ta.*`, `request.security`, `plot*`, `strategy.*`, array/UDT, library import) | สูง มาก (เป็นโปรเจกต์แยก; นำเข้าได้เพียงชุดย่อยที่ทำงานตรงกับ Pine จริง ต้องมีชุดทดสอบเทียบกับผลบน TradingView) | **สูงสุด:** สคริปต์สาธารณะบน TradingView ถูกคุ้มครองด้วย Mozilla Public License 2.0 โดยค่าเริ่มต้น แต่ผู้เขียนเลือกไลเซนส์อื่นได้ ([style guide](https://www.tradingview.com/pine-script-docs/v5/writing/style-guide/) ผ่านผลค้นหา); สคริปต์แบบ protected / invite-only ไม่เปิดซอร์ส; กฎการเผยแพร่ ([Script publishing rules](https://www.tradingview.com/support/solutions/43000590599)) และข้อกำหนดการใช้งาน ([policies](https://www.tradingview.com/policies/)) ผมไม่ได้อ่านเงื่อนไขเต็ม ควรให้ผู้เชี่ยวชาญด้านกฎหมายตรวจก่อนทำเชิงพาณิชย์ | ถ้าทำ ควรเป็น "ผู้ใช้วางโค้ดของตัวเอง/โค้ดที่ได้สิทธิ์เอง" ไม่ใช่ marketplace ในแอป; ไม่แนะนำเป็นขั้นแรก |
| **E. นำเข้า MQL5 / ex5** | ภาษาและ API คนละชุด; MT5 รันบนเทอร์มินัลเอง | สูงมาก | สูง (ex5 ปิดซอร์ส, ผูกกับ MT5) | ถ้าต้องการ indicator แบบ MT5 อาจเรียกผ่าน MT5 เทอร์มินัลโดยตรง (นอกขอบเขตรายงานนี้) |
| **F. เครื่องมือวาดเพิ่ม** | เพิ่ม `ToolKind` + เรนเดอร์ + เก็บ/นำเข้า-ส่งออก (`drawings-io`, `pine-export`) | กลาง-สูงต่อชนิด (กระทบหลายไฟล์: types, draw, drawings-transfer, pine-export, test) | ต่ำ | ตัวเลขเครื่องมือในกลุ่ม "หลายร้อย" บางส่วนมาจากตรงนี้ |

เกี่ยวกับ license ที่ตรวจไม่ได้ในรอบนี้: ไลบรารีกราฟของแอปคือ lightweight-charts (ในเอกสาร migration) ซึ่งเป็นของ TradingView ผมไม่ได้อ่านเงื่อนไข license/ข้อกำหนดการแสดงที่มา; ควรตรวจแยกต่างหากถ้าจะเพิ่มฟีเจอร์ที่ทำให้แอปดูเหมือน/เลียนแบบ TradingView มากขึ้น.

---

## 7. ข้อสรุปและคำแนะนำ (ไม่ได้ลงมือทำ)

ลำดับที่ผมเสนอ (เรียงตาม ความคุ้มค่า/ความเสี่ยงต่ำ) แต่ **การเลือกเป็นของผู้ใช้**:
1. ต่อไลบรารี 104 ตัวเข้า UI (ต้องใช้ UI ที่ยังไม่ push) — ถ้าไม่ทำ ข้อ 2-5 ผู้ใช้จะมองไม่เห็นผล.
2. แท่งเทียนเพิ่ม P1 (~15-20 รูป) เป็นการเพิ่ม "จำนวน" ที่ถูกสุด.
3. ขยาย `ta` ในสคริปต์ผู้ใช้ให้เรียก 104 ตัวได้.
4. indicator P1 ที่ยังขาด: GMMA / MA ribbon, DeMarker, RVOL, preset MA Cross, price transforms, OsMA, Linear Regression Curve/TSF.
5. เครื่องมือวาด P1: Pitchfork, Fib fan/time zones, arrowed/extended line.
6. เลื่อนการตัดสินใจเรื่อง Pine/MQL5 ไว้ก่อน.

### ข้อตัดสินใจที่ยังเปิด (ให้ผู้ใช้เลือก — ผมไม่ได้เลือกให้)
- **D1.** เป้าหมาย "หลายร้อย" หมายถึงอะไร: นับเฉพาะ indicator, รวมแท่งเทียน, รวมเครื่องมือวาด, หรือรวมสคริปต์ชุมชน? (กระทบตัวเลขเป้าหมายและเส้นทาง)
- **D2.** แท่งเทียนใหม่ควรแก้ตัวตรวจร่วมกับระบบ analysis (`src/core/analysis.ts`, กระทบสัญญาณ/คะแนนเดิม) หรือแยกตัวตรวจแสดงป้ายอย่างเดียวใน `patterns.ts`?
- **D3.** จะรองรับ "นำเข้า Pine Script" หรือไม่ ถ้าใช่ ขอบเขต (เฉพาะโค้ดที่ผู้ใช้วางเอง? ชุดย่อยของ `ta.*`/`plot` เท่านั้น?) และใครรับผิดชอบการตรวจเงื่อนไขกฎหมาย.
- **D4.** สคริปต์ผู้ใช้: อนุญาตให้แชร์/นำเข้าสคริปต์ของคนอื่นหรือไม่ (ถ้าใช่ ต้องมี sandbox จริงแทน `new Function`).
- **D5.** ข้อมูลวอลุ่มบนฟอเร็กซ์ (tick volume) เพียงพอหรือไม่ — ตัวที่ต้องข้อมูลพิเศษ (CVD, breadth, VIX) จะไม่ทำ หรือหาแหล่งข้อมูล?
- **D6.** ต้องการให้ชนิดกราฟ Renko / Kagi / Point&Figure / Range อยู่ในขอบเขต "เครื่องมือ" หรือไม่ (เลเยอร์คนละส่วนกับ indicator).
- **D7.** ลำดับ P1/P2/P3 ข้างบนอิงความนิยมโดยประมาณของผู้เทรดรายย่อย ไม่ได้อิงข้อมูลการใช้งานของแอป: ผู้ใช้ต้องการแก้ลำดับตามสไตล์การเทรดของตัวเอง (ฟอเร็กซ์/ทอง/คริปโต) หรือไม่.

### สิ่งที่ไม่ได้ตรวจ
- ความถูกต้องของสูตรแต่ละตัวเทียบกับ TradingView/TA-Lib จริง (ตรวจเฉพาะว่า test ผ่านและวิธีอ้างอิงที่ test ใช้).
- UI บนอีกเครื่อง (ไม่มีใน repo).
- ตัวเลข built-in รวมบนเว็บ TradingView, ตัวเลข Code Base/Market ของ MT5, จำนวนเครื่องมือวาดของ TradingView (หาแหล่งทางการไม่ได้).
- เงื่อนไข license ฉบับเต็มของ TradingView, TA-Lib, lightweight-charts.

(สรุปเนื้อหาจากเว็บ เขียนใหม่ด้วยถ้อยคำของผมเพื่อให้สอดคล้องกับข้อจำกัดด้านลิขสิทธิ์ของแหล่งข้อมูล)
