# รายงาน: นำ feat/framework-migration กลับไปรวมกับ feat/price-tracker-app (v2.16.3)

อ่านอย่างเดียว ไม่แก้โค้ด ไม่เปลี่ยน branch ไม่ push. Refs ที่ใช้: `origin/feat/price-tracker-app` = c678cea (v2.16.3), `origin/feat/framework-migration` = f3d6a11 (package.json ยังเป็น **2.16.0**), merge-base 171d0749.
ไม่ได้รัน unit/UI test และไม่ได้ลองเปิดแอปจริงตอนอัปเกรด ทุกข้อด้านล่างมาจากการอ่านโค้ด + trial merge. จุดที่ไม่แน่ใจติดป้าย **[ไม่แน่ใจ]**

---

## 1. สรุปคำตอบ (อ่านส่วนนี้ส่วนเดียวก็พอ)

1. **ทั้ง 4 คอมมิตที่มีเฉพาะ price-tracker-app มีผลอยู่บน framework-migration แล้ว** (พอร์ตเป็น Svelte/TS ไว้แล้ว) ไม่ต้องพอร์ตเนื้อหาเพิ่ม สิ่งที่ยังต้องทำคือแก้ conflict ตอน merge และเลขเวอร์ชัน
   - 098897e (บั๊กปุ่ม "อัปเดต EA ตอนนี้"/"เปิด MetaEditor"): **บั๊กไม่มีบน F** ปุ่มใช้ `onclick={updateEA}` / `onclick={openEditor}` ตรง ๆ ใน `src/ui/settings/Settings.svelte:307` และมี regression test ที่คลิกปุ่มจริง (`tests/ui/run.js:909-910`)
   - 0636500 (guitar-dev): มีแล้ว `src/ui/about/support.ts:4`, `src/main/main.ts:966`, `tests/ui/run.js:713`
   - 9cf79a4 (เวลา Investing.com 29–31 นาที): มีแล้ว `tests/ui/run.js:398`
   - c678cea (privacy/terms/Windows MT5): พอร์ตแล้วในคอมมิต `811a644` ("ported from feat/price-tracker-app c678cea") และ F ใหม่กว่า (f6ced7d, 9d0161f)
2. **Trial merge ได้ conflict 9 ไฟล์ ทั้งสองทิศทาง ชุดเดียวกัน** (รายการในหัวข้อ 2) ทุกไฟล์แก้ได้โดยเลือกฝั่ง framework-migration ยกเว้น `package.json` (ต้องตั้งเลขเวอร์ชันใหม่ **สูงกว่า 2.16.3**)
3. **ข้อมูลผู้ใช้เก่าส่วนใหญ่ไม่พัง** localStorage key ชื่อเดิมทั้งหมด รูปทรงข้อมูลเดิม (indicator, drawings, alerts, scripts, an, prefs ฯลฯ) และ F มีโค้ด migrate settings.json จริง (single-account → `accounts[]`, `source:'vcg'` → `'mt5'`). **ตัวอย่างที่ถามไว้ (id indicator ต่างกัน) ตรวจแล้วยังไม่เกิดบน F**: กราฟยังใช้ตาราง 11 ตัวใน `src/chart/indicators.ts` (id เดิม sma, ema, wma, bb, donchian, keltner, rsi, macd, stoch, atr, cci) ส่วนไลบรารี 104 ตัวใน `src/core/indicators` ถูก import เฉพาะใน `src/chart/custom.ts` (`ta.ind()` ในสคริปต์ผู้ใช้) ไม่ถูกเขียนลง `S.inds` **ความเสี่ยงเกิดทีหลัง** ถ้าวันหนึ่งเปลี่ยนให้กราฟใช้ไลบรารีใหม่ต้องเขียน migration ของ `inds` ก่อน (ดูหัวข้อ 3.3)
4. **สิ่งที่ผู้ใช้เดิมจะเห็นเปลี่ยนจริง (ไม่ใช่ข้อมูลหาย แต่เป็นพฤติกรรม)**: (ก) แอปคอม **ไม่มี VCG WebTrader แล้ว** ผู้ใช้ที่ใช้ VCG ถูกบังคับเป็น MT5 พร้อมประกาศครั้งเดียว ถ้าไม่มี MT5 จะไม่มีราคาสด (ข) หน้าตั้งค่า MT5 เปลี่ยนเป็นหลายบัญชี (ค) EA ใหม่ build 107 จะถูก copy+compile ทับ EA 103 อัตโนมัติ
5. **ความเสี่ยงหลักตอนปล่อย**: ไม่มี auto-updater (แค่ toast ลิงก์ไป GitHub Releases `/releases/latest`), เลขเวอร์ชัน F ต่ำกว่า v2.16.3 (ถ้าไม่ bump ผู้ใช้ 2.16.3 จะไม่เห็นอัปเดต), workflow ของ F มี guard `contains(github.ref_name,'framework')` ที่ปิด site/release ต้องตัดสินใจก่อนรวม, และ **ไม่มีทางกลับ (rollback) แบบสะอาด** เพราะ F เขียนทับ `settings.json` (source/accounts)
6. **แผนที่แนะนำ**: merge ทิศ **price-tracker-app → framework-migration ก่อน** (บน branch ชั่วคราวจาก F) แก้ 9 ไฟล์เป็นฝั่ง F, bump เวอร์ชัน, รัน typecheck+unit+UI test, เพิ่ม test อัปเกรดข้อมูลเก่า แล้วค่อย merge F เข้า price-tracker-app (จะเป็น fast-forward เพราะ price-tracker-app กลายเป็น ancestor) รายละเอียดหัวข้อ 5

---

## 2. หลักฐานข้อ (1): 4 คอมมิตเฉพาะ price-tracker-app

`git log --oneline origin/feat/framework-migration..origin/feat/price-tracker-app` ได้ 4 คอมมิต; `git diff --stat 171d0749 origin/feat/price-tracker-app` = 10 ไฟล์ (about.js, index.html, main.js, package.json, settings.js, setup.js, site/index.html, site/privacy.html, site/terms.html, tests/ui/run.js), +286/-14.
สำคัญ: **price-tracker-app ใช้ไฟล์ JS ที่ root (`main.js`, `settings.js`, `setup.js`, `about.js`, `app-*.js`) ส่วน F ย้ายไป `src/**` (TS/Svelte) และลบไฟล์ root** จึง conflict แบบ "modified/deleted"

| คอมมิต | เนื้อหาบน P | สถานะบน F (ผมตรวจที่ f3d6a11) | ต้องทำ |
|---|---|---|---|
| 098897e v2.16.1 | `settings.js`: `else` ที่วางผิดที่ทำให้ปุ่ม EA ไม่ถูกผูก + เพิ่ม check ใน `tests/ui/run.js` | `Settings.svelte:184-185,307` ผูกปุ่มตรง ๆ; `src/ui/settings/index.ts:38` มี `onMt5Auto`; `tests/ui/run.js:909-910` คลิกปุ่มแล้วเช็ก `__eaCalls` ว่าเรียก update+editor จริง (แรงกว่าเทสต์ของ P ที่เช็กแค่ `typeof onclick`) | ไม่ต้องพอร์ต; ตอน merge ทิ้ง `settings.js` ของ P |
| 0636500 v2.16.2 | `guiar-dev` → `guitar-dev` ใน `about.js`, `main.js` (About panel), `tests/ui/run.js`, site | `src/ui/about/support.ts:4`, `src/main/main.ts:966`, `tests/ui/run.js:713` เป็น `guitar-dev` แล้ว; grep `guiar` ใน src/site/tests/README/docs = 0 รายการ | ไม่ต้องพอร์ต |
| 9cf79a4 | `invTime` regex `(29\|30\|31) นาที` | `tests/ui/run.js:398` มี regex เดียวกันพร้อมคอมเมนต์ | ไม่ต้องพอร์ต |
| c678cea v2.16.3 | `site/privacy.html`, `site/terms.html`, ลิงก์ใน `about.js`/`index.html`/`setup.js`, ขั้นตอนติดตั้ง MT5 บน Windows | ลิงก์ใน `About.svelte:23`, `Setup.svelte:67`, `Settings.svelte:460`; ขั้นตอน Windows ใน `src/ui/setup/content.ts:96-99`; `site/terms.html` **เหมือนกันทุกตัวอักษร** (merge ผ่านไม่ conflict); `site/privacy.html` ต่างกัน 3 จุดแล้ว F ถูกต้องกว่า (ดูล่าง) | ไม่ต้องพอร์ต เลือก privacy.html ของ F |

ความต่างของ `site/privacy.html` (P → F), เก็บฝั่ง F ทั้งหมด:
- cookie VCG: F ระบุ "(แอป Android)"
- รายการ VCG WebTrader: F ระบุ "เฉพาะแอป Android ... แอปบนคอมไม่มีการเชื่อมต่อนี้"
- Local API/Claude: F ละเอียดกว่า (ส่งเฉพาะตอนผู้ใช้ถาม Claude: ราคา ผลวิเคราะห์ สถิติ 30 เทรดล่าสุด + โน้ต ไม่ส่งรูป)
- `site/index.html` ต่าง 10 บรรทัดที่เป็นข้อความ VCG/หลายบัญชี ฝั่ง F ตรงกับพฤติกรรมของ F

**[ไม่แน่ใจ]** ผมไม่ได้ตรวจว่า privacy.html ของ F ครอบคลุม network host ใหม่ ๆ ที่ F เพิ่ม (offline-periodic-sync, calendar-source) ควรตรวจก่อนเผยแพร่

### Trial merge (ทำใน worktree ชั่วคราว ลบแล้วทั้ง worktree และ branch ชั่วคราว; `git worktree list` ไม่เหลือ `_trial*`)

**ทิศ A: merge `origin/feat/price-tracker-app` เข้า branch ที่แตกจาก `origin/feat/framework-migration`** → conflict 9 ไฟล์:

| ไฟล์ | ชนิด | วิธีแก้ที่เสนอ |
|---|---|---|
| `about.js` | modify/delete (F ลบ P แก้) | ลบ (ใช้ `src/ui/about/*` ซึ่งมีผลเดียวกันแล้ว) |
| `main.js` | modify/delete | ลบ (ใช้ `src/main/main.ts`) |
| `settings.js` | modify/delete | ลบ |
| `setup.js` | modify/delete | ลบ |
| `index.html` | content | เลือกฝั่ง F; ลิงก์ privacy/terms อยู่ใน Svelte แล้ว **[ไม่แน่ใจ]** ว่าข้อความ "ไม่เก็บข้อมูลของคุณ" ใน about ของ F ครบเท่า P ให้เทียบกับ `Settings.svelte:~455-460` |
| `package.json` | content | ฝั่ง F + `version` ใหม่ (> 2.16.3) |
| `site/index.html` | content | ฝั่ง F |
| `site/privacy.html` | add/add | ฝั่ง F |
| `tests/ui/run.js` | content | ฝั่ง F (มีทั้ง 3 การแก้อยู่แล้ว) |

**ทิศ B: merge `origin/feat/framework-migration` เข้า branch ที่แตกจาก `origin/feat/price-tracker-app`** → conflict **9 ไฟล์ชุดเดียวกัน** (4 modify/delete เป็นแบบ UD, 4 UU, 1 AA) ส่วนที่เหลือ merge อัตโนมัติ (167 add, 26 modify, 21 rename, 29 delete). ต้องเลือก "theirs" (F) ทุกไฟล์ และ **ต้องรักษาการลบไฟล์ root เดิมไว้** ไม่งั้นได้ repo ครึ่ง ๆ กลาง ๆ
ข้อสังเกต: ผลรวมสุดท้ายเหมือนกันทั้งสองทิศ ทิศ A ปลอดภัยกว่าเพราะ P ไม่ถูกแตะจนกว่าจะ fast-forward

---

## 3. หลักฐานข้อ (2): การย้ายข้อมูลผู้ใช้

### 3.1 P เก็บข้อมูลอะไร ที่ไหน
- **localStorage ของหน้าต่างหลัก** ผ่าน `store.get/set` (JSON) ใน `app-core.js:11-14` (P) คู่กับ `src/state.ts:13-17` (F) ทั้งสองโหลดจาก `file://` (`main.js:172` `loadFile(index.html)` ↔ `src/main/main.ts:205` `loadFile(dist-renderer/index.html)`) → origin เดียวกัน (`file://`) จึงควรเห็น localStorage เดิม **[ไม่แน่ใจ ต้องทดสอบจริงบน Mac และ Windows หนึ่งครั้ง]**
- **ไฟล์ใน userData**: `settings.json` (`main.js:58`), `journal/<server>-<hash>.json` (`journal-store.js`), `logs/`, `claude/price-tracker-mcp.js`; โหมด portable ของ Windows ใช้ `Price Tracker Data/` ข้างไฟล์ .exe (`main.js:15-24`; F เหมือนกันที่ `main.ts:54`)
- ไม่มี electron-store (ไม่พบในทั้งสอง ref)
- cookie/login VCG อยู่ที่ partition `persist:vcg` (P `main.js:189`); F ไม่ใช้บนคอม (ข้อมูลค้างอยู่ในดิสก์ ไม่เป็นอันตราย)

### 3.2 key ใน localStorage ที่ P เขียน และสถานะบน F (เทียบจาก `store.get/set` ทั้งสอง ref)
P มี key (ตัดตัวที่ซ้ำ): alerts, an, autoUpdateCheck, chartCfg, ctype, dash.layout, dash.note.<id>, defaultsV, drawings:<SYMBOL>, fibExtLevels, fibLevels, fibReverse, folds, groupSel, headlines.*, inds, jr.custom/range/sample, lc.*, locked, magnet, mmPlan, mmQuiz, mtf, news.*, note.<SYMBOL>, notified, np.calAll, pageActive, pageTabs, plan, pos, posDays, posHist, posOnChart, prefs, quiz.results, schema, scripts, sessions, sessionsCfg, setupDone, showAsk, sideW, sim.*, source, symbol, tf, theme, txtStyle, tz, ui, ui.m, pwaHide
- **F อ่านทุก key ข้างบนด้วยชื่อเดิม** (`src/state.ts:114` ระบุ "same keys as the legacy code, so saved user data carries over")
- key ที่ F เพิ่ม (ไม่ชนของเก่า): chartAcc, jr.acc, jr.sampleNotes, jr.tags, mt5draw, posAcc, risk.*, salerts.*, sync, sync.last, vcgNoticeShown
- รูปทรงที่ตรวจเทียบแล้ว:
  - `inds` `{id,type,params,color?,scriptId?}`: `src/chart/chart.ts:20` interface `Ind` เหมือนเดิม; ตาราง `DEFS` 11 ตัวชื่อเดียวกัน
  - `drawings:<sym>`: `normalize()` รองรับรูปแบบเก่า (`pts`/`p1,p2`/`hline.price`) ทั้ง P (`draw.js:36`) และ F (`src/chart/draw.ts:67`)
  - `alerts` `{id,symbol,price,dir,fired}`: `app-data.js:315` = `src/app/app-data.ts:254`
  - `scripts` และ API `ta.*` ของสคริปต์ผู้ใช้: F ขยายเพิ่ม (`ta.ind`, `ta.list`) 13 ฟังก์ชันเดิมยังอยู่ครบ → สคริปต์เก่าทำงานต่อได้
  - `an`, `prefs`, `chartCfg`, `mtf`, `plan`, `mmPlan`, `sessionsCfg`: F ใช้รูปแบบ `{...DEFAULT, ...store.get(key, {})}` เหมือนเดิม (`state.ts:81,90`, `draw.ts:474`, `mtf.ts:26`, `planner.ts:21`, `mm-learn.ts:163`); `sessionsCfg` ผ่าน `withNewSessions()` (เติมอย่างเดียว)
  - migration เดิมของ renderer `defaultsV < 2` ยังอยู่ (`state.ts:~65`)
- **ไม่มี schema/version migration แบบอ่านค่าแล้วแยกทาง** ทั้งสองฝั่ง: `schema` ถูกเขียนเป็น 3 ครั้งแรกเท่านั้น (`settings.js:249` P, `Settings.svelte:~215` F) ไม่มีโค้ดอ่านเพื่อ migrate ไฟล์สำรอง (backup `{app, schema:3, local, main}`) ของ P กู้เข้า F ได้ตรง ๆ (ตรวจแล้วรูปแบบ `backup()`/`restore()` เหมือนกันทุกบรรทัด)

### 3.3 สิ่งที่ F migrate ให้จริง (main process, `src/main/main.ts:98-115`)
1. **`source` ใน settings.json** ถ้าไม่ใช่ `'mt5'` (รวมค่า default เก่า `'vcg'`) → `'mt5'` + เพิ่ม notice `'vcg-removed'` + บันทึกไฟล์ (เป็นการเปลี่ยนค่าถาวร)
2. **`mt5.port` เดี่ยว → `accounts[0]`** (`ACC.migrateAccounts`, `src/main/mt5-accounts.ts:63`): id `a1`, nickname "บัญชีหลัก", ค่า autoLaunch/eaSeen ย้ายมา, `mt5Folder:''` (= MT5 ที่ติดตั้งในเครื่อง) ทำซ้ำได้ปลอดภัย (idempotent) มี unit test `tests/unit/mt5-accounts.test.js`
3. **renderer**: `localStorage.source === 'vcg'` ถูกอ่านก่อน `extras.ts` สลับเป็น MT5 และแสดง modal แจ้งครั้งเดียว (`src/app/accounts.ts:90-98`, key `vcgNoticeShown`)
4. **journal**: ชื่อไฟล์/hash `keyOf` เหมือนกันทุกตัวอักษร (`journal-store.js:15-18` ↔ `journal-store.ts:61-63`), field `v:1` เดิม; F เพิ่ม `acc` ให้ deal ตอนอ่านโดยไม่เขียนทับสคีมา → **ข้อมูล journal เก่าอ่านได้**
5. **Claude/MCP**: ตำแหน่งสคริปต์ที่ copy ไป `userData/claude/price-tracker-mcp.js` เหมือนเดิม (`main.ts:289` ↔ `main.js:351`) config ของ Claude Desktop ที่ชี้ไปที่ path เดิมยังใช้ได้

### 3.4 สิ่งที่อาจพัง/หาย/เปลี่ยน สำหรับผู้ใช้ที่อัปจาก v2.16.3
| # | เรื่อง | ไฟล์ | ผล | ระดับ |
|---|---|---|---|---|
| 1 | แหล่งราคา VCG บนคอมถูกถอด | `src/main/main.ts:98-115`, `src/platform/flags.ts` (`HAS_VCG` เป็น `false` ใน build desktop) | ผู้ใช้ VCG-only ไม่มีราคาสดจนติดตั้ง MT5 + EA; ข้อมูล login VCG (partition) ค้างแต่ไม่ถูกใช้ | **สูง (การตัดสินใจเชิงผลิตภัณฑ์/กฎหมาย)** |
| 2 | `settings.json` ถูกเขียนใหม่ (source→mt5, เพิ่ม `accounts`, `notices`) | `main.ts:109-115` | เปิดแอปรุ่นเก่ากลับ (rollback) แล้ว `source` เป็น mt5 ไม่ใช่ vcg; `accounts` ถูกเมินเฉย | กลาง |
| 3 | default `closeOnQuit` เปลี่ยน true→false | P `main.js:~72` `closeOnQuit: true` ↔ F `mt5-auto.ts:18` `DEFAULT_CLOSE_ON_QUIT = false` | ผู้ใช้ที่ settings.json มีค่าอยู่แล้วคงค่าเดิม; ผู้ใช้ที่ไม่เคยบันทึก key นี้จะได้ค่า false **[ไม่แน่ใจ]** ว่ามีกี่คน (P เขียนทั้งอ็อบเจ็กต์ทุกครั้งที่ `saveSettings`) | ต่ำ |
| 4 | indicator: ปัจจุบันไม่พัง | `src/chart/chart.ts:88,121,163` | ถ้า `ind.type` ไม่อยู่ใน `IND.DEFS` บรรทัด 121 ข้าม แต่ **บรรทัด 88 (legend label) และ 163 (`DEFS[x.ind.type].calc`) ไม่เช็ก null** → ถ้าวันหน้าเปลี่ยน id จะ throw ไม่ใช่แค่ข้าม | ต่ำตอนนี้ / **กลางถ้าเชื่อมไลบรารี 104 เข้ากราฟ** |
| 5 | EA อัปเกรดอัตโนมัติ 103 → 107 | `src/main/ea-update.ts`, `src/core/ea-version.ts` | ต้อง compile ผ่าน MetaEditor; ล้มเหลว → toast + ปุ่มมือ (หัวข้อ 4.4) | กลาง |
| 6 | PWA/เว็บแอปที่ `/app/` ใช้ localStorage เดียวกับ key เดิม | `scripts/build-site.js` | อัปเดตเงียบเมื่อ publish site (service worker) | ต่ำ |
| 7 | ผู้ใช้ Android | `android/` และ `capacitor.config.json` **ไม่มีความต่างใน diff** P↔F | ยังเป็น VCG ได้ (`HAS_VCG` true) | ต่ำ |

**ไม่พบสิ่งที่ "หาย" ถาวรเลย** (drawings, indicators, alerts, scripts, journal, ค่าตั้งค่า, ไฟล์สำรอง ล้วนอ่านได้) ข้อสรุปนี้ยังเป็นการอ่านโค้ด ไม่ใช่การทดสอบ (ดู 5: test ที่ต้องเพิ่ม)

---

## 4. หลักฐานข้อ (3): ความเสี่ยงการปล่อย/อัปเดต

### 4.1 เวอร์ชัน
- P: `package.json` 2.16.3 · F: **2.16.0** (ได้จาก base) → ถ้าปล่อยจาก F ตรง ๆ ผู้ใช้ 2.16.3 จะไม่ได้รับแจ้งอัปเดต
- ตัวเช็กอัปเดต `src/app/extras.ts:~250-265` (P: `extras.js:197`): เรียก `api.github.com/repos/guitar-dev-io/trader-tacking/releases/latest` เทียบ `tag_name` กับเวอร์ชันแอปแบบ semver ง่าย ๆ; **`/releases/latest` ไม่รวม pre-release** ดังนั้น build-N (pre-release) จาก branch ไม่ถูกเสนอให้ผู้ใช้ มีเฉพาะ tag `v*` เท่านั้น
- แอป Android: `versionName` มาจาก package.json, `versionCode` = `github.run_number` (`.github/workflows/build.yml`) ไม่ชนกันตราบใดที่ยังใช้ repo/workflow เดิม; ถ้าไม่มี secret keystore จะใช้ debug key ที่ cache ไว้ (อ่านจาก workflow; ไม่ได้ตรวจว่ายังมี cache) **[ไม่แน่ใจ]**

### 4.2 Packaging / ช่องทางอัปเดต
- ไม่มี electron-updater, ไม่มี `publish` ใน build config (`build:win` ใช้ `--publish never`); การอัปเดตคือผู้ใช้ดาวน์โหลดเอง
- `appId` `local.pricetracker.app`, `productName` "Price Tracker", ตัวติดตั้ง NSIS + portable x64 **ไม่เปลี่ยน** ใน diff ของ package.json → ติดตั้งทับของเก่าได้ และ userData path เดิม
- F: `main` เปลี่ยนเป็น `gen/main/main.js`; `files` ตัด `src,vite,site,docs,claude,tsconfig*,svelte.config.mjs`; ใช้ `asar:false` เหมือนเดิม; build ต้องผ่าน `vite build --mode desktop` (hook `prebuild:mac`/`prebuild:win`) ซึ่งตามเอกสาร `docs/MIGRATION.md` เรียก `buildCore` สร้าง `gen/` **[ไม่แน่ใจ]** ว่าแพ็กเกจ mac/win ที่ build จาก CI ของ F เคยถูกเปิดทดสอบบนเครื่องจริงแล้ว ต้องทดสอบก่อนปล่อย
- Mac: build ด้วย `electron-packager` + ad-hoc codesign ไม่ได้ notarize (เหมือนเดิม; ผู้ใช้ต้อง right-click Open) Electron ^39.8.10 ทั้งสองฝั่ง
- เว็บ/gh-pages: job `site` + `release` ใน `build.yml` ของ F มี guard `!contains(github.ref_name,'framework')` เพื่อไม่ให้ publish จาก branch นี้ (diff ของ workflow = 8 บรรทัดเพิ่ม) **หลัง merge เข้า price-tracker-app guard นี้ไม่ทำงานอีก** → ทุก push เข้า `feat/**` จะ publish เว็บไซต์ (privacy/terms/แอปเว็บ ฉบับใหม่ที่พูดว่า "คอมใช้ MT5") ทันที และ tag `v*` จะสร้าง Release ที่ผู้ใช้เห็นเป็น latest
- ขั้นตอนใน P ที่พบ: push ไป `feat/price-tracker-app` สร้าง pre-release `build-N` (เช่น tag build-106 ที่ c678cea)

### 4.3 Windows vs Mac
- Windows: ขั้นตอนติดตั้ง MT5 แบบ Windows อยู่ใน `content.ts:96-99` แล้ว; portable ใช้ `PORTABLE_EXECUTABLE_DIR`/โฟลเดอร์ "Price Tracker Data" (เหมือนกัน); multi-account ใช้ MT5 portable แยกโฟลเดอร์ (`terminal64.exe /portable`, `mt5-accounts.ts`)
- Mac: MT5 รันผ่าน Wine ของแอป MT5 เอง; การ compile EA ใช้ wine (`ea-update.ts`) → พึ่งพา MetaEditor ใต้ wine, ต้องทดสอบบน Mac จริง
- **[ไม่แน่ใจ]** ไม่ได้ทดสอบบน Windows/Mac ใด ๆ ในงานนี้

### 4.4 เส้นทางอัปเดต EA และความเข้ากันได้ของโปรโตคอล
- EA บน P: build **103** (`#property version "1.03"`, hello `build:103`, caps `pos,deals,balance`) · EA บน F: build **107** (hello `build:107`, caps `pos,deals,balance,acct,draw`, เพิ่ม field `company`, ข้อความ `objs`)
- ตรรกะอัปเดต (เหมือนกันสองฝั่ง): `shouldUpdate`: ถ้า `helloBuild(info) >= bundled` → ไม่อัป; ถ้าเคยพยายามแล้วที่ build นี้ (`settings.mt5.eaAttempted[key]===bundled`) → ไม่ลองซ้ำ; ปิดได้ด้วย `autoUpdateEA`
  - **แอปใหม่ + EA เก่า (103)**: `main.ts:~696-719` copy `.mq5` + compile ด้วย MetaEditor แล้วรอ hello build ≥107; ล้มเหลว → toast "compile เอง (F7)". ระหว่างที่ยังเป็น 103 ฟีเจอร์ที่ต้องใช้ cap ใหม่ถูก gate: เส้นวาดไป MT5 ต้อง `supportsDraw(caps)` (`mt5.ts:233`, error "EA รุ่นเก่า"); `deals` ต้อง cap `deals` (`mt5.ts:215`) ซึ่ง 103 มี. ส่วน credit/bonus และ field ใหม่ของ `pos` (tick value ฯลฯ) **[ไม่แน่ใจ]** ว่า UI จัดการ field ที่ขาดหายจาก EA 103 ครบทุกจุด (ไม่ได้อ่านทุก consumer; มี unit test `money.test.js` แต่ไม่ได้ตรวจกับ payload จาก EA เก่า)
  - **EA ใหม่ (107) + แอปเก่า (2.16.3)**: แอปเก่าไม่ downgrade (`have 107 >= bundled 103` → "current"), `handle()` ใน `mt5.js` ไม่รู้จัก `t:'objs'` แต่ EA ส่ง `objs` เฉพาะตอบคำสั่งวาดซึ่งแอปเก่าไม่เคยส่ง; field เพิ่มเติมใน `hello`/`pos` ถูกมองข้ามเพราะ JS อ่านเฉพาะ field ที่รู้ → น่าจะทำงานได้ **[ไม่แน่ใจ]** ไม่มี test ยืนยัน (ไม่ได้รันแอปเก่ากับ EA ใหม่) ควรทดสอบ 1 รอบ เพราะผู้ใช้ที่ย้อนกลับแอป/เปิดหลายเครื่องจะเจอสถานะนี้
- พอร์ต: บัญชีแรกใช้ `mt5.port` เดิม (7788) → EA ที่ตั้ง `InpPort=7788` เดิมไม่ต้องแก้; บัญชีเพิ่มใช้พอร์ตถัดไปผ่านไฟล์ preset
- ข้อควรระวัง: EA เป็น "read-only" ตามข้อความ P; ข้อความ F เปลี่ยนเป็น "Never trades. Can draw the app's lines as PTD_ chart objects" ← EA 107 สร้าง object บนกราฟผู้ใช้ (เฉพาะเมื่อผู้ใช้กดส่งเส้น) ควรสื่อสารในโน้ตการปล่อยและ privacy/terms ให้ตรง

### 4.5 อื่น ๆ
- ผู้ใช้ที่เปิดหน้า "เกี่ยวกับ" ของ F ได้ลิงก์ privacy/terms ที่ชี้ไป `guitar-dev-io.github.io/trader-tacking/privacy.html` → **ต้อง publish site ก่อนหรือพร้อมปล่อยแอป** ถ้าไม่ลิงก์ชี้หน้าเก่า (ซึ่งยังมี เพราะ c678cea ปล่อยไปแล้ว) แต่เนื้อหาไม่ตรงพฤติกรรม F
- backup tags: `backup/price-tracker-app-20261130-1708` (c678cea) และ `backup/framework-migration-20261130-1708` (f3d6a11) มีอยู่แล้ว (เห็นบน `git log --decorate`)

---

## 5. ข้อสรุปและข้อเสนอ

### 5.1 ลำดับ merge/อัปเกรด ที่แนะนำ
1. **เตรียม**: ยืนยัน tags backup ทั้งสองมี (มีแล้ว) และ worktree สะอาด
2. **สร้าง branch ชั่วคราวจาก `origin/feat/framework-migration`** (เช่น `integration/merge-price-tracker-app`) แล้ว `git merge origin/feat/price-tracker-app`
3. แก้ 9 ไฟล์ตามตาราง 2 (ฝั่ง F ทั้งหมด, ลบ `about.js main.js settings.js setup.js`) ห้ามให้ไฟล์ root `.js` ของ P หลงเหลือ
4. **bump เวอร์ชัน** ใน `package.json` (+ ถ้ามีที่อื่นให้ดู `package-lock.json`) เป็นเลขที่ > 2.16.3 (เลขตัดสินโดยผู้ใช้ ดูหัวข้อ 5.3)
5. รัน `npm run typecheck`, `npm test`, `npm run test:ui` (ตามสคริปต์ใน package.json และ CI) — **ยังไม่ได้รันในงานนี้**
6. **เพิ่ม test อัปเกรด** (5.2) แล้วทดสอบมือบน Mac และ Windows ด้วย userData ที่ copy มาจากเครื่องที่ใช้ 2.16.3 จริง (สำรอง userData ก่อน: Mac `~/Library/Application Support/Price Tracker` และ Windows `%APPDATA%\Price Tracker` **[ไม่แน่ใจ]** ชื่อโฟลเดอร์ที่แน่นอนจาก Electron `productName`; ให้ตรวจด้วย `app.getPath('userData')` ในเครื่อง)
7. ตัดสินใจเรื่อง guard ใน `.github/workflows/build.yml` (5.3 ข้อ 4) แล้วค่อย **merge F เข้า `feat/price-tracker-app`** (ควรเป็น fast-forward เพราะ P เป็น ancestor แล้ว) → CI จะ build + (ตาม guard) publish
8. ปล่อยด้วย tag `v<เวอร์ชันใหม่>` ไม่ใช่แค่ push branch (ผู้ใช้เห็นอัปเดตผ่าน `/releases/latest` เฉพาะ release ปกติ) ตรวจ Release ว่ามี apk/zip/exe ครบ แล้วทดสอบ "ตรวจอัปเดต" จากแอป 2.16.3 จริง
9. ไม่ควร merge ย้อนทิศ B เป็นเส้นทางหลัก: ได้ผลเท่ากันแต่เสี่ยงคงไฟล์ root เก่าไว้

### 5.2 Test ที่ควรเพิ่ม (ยังไม่มีในรีโป — ผมค้นแล้วไม่พบ fixture ของข้อมูล v2.16.3)
1. **Unit/UI: fixture localStorage v2.16.3** ใส่ key ทุกตัวจากหัวข้อ 3.2 (`inds` แบบ `{id,type:'rsi',params:{period:14}}`, `drawings:XAUUSD` รูปแบบเก่า `{type,p1,p2}`/`hline.price`, `alerts`, `scripts`, `an`, `prefs`, `source:'vcg'`) → เปิดแอป F (UI test) → ยืนยัน: กราฟมี indicator เดิม, drawings ขึ้น, ไม่มี console error, source สลับเป็น mt5 + แสดง notice ครั้งเดียว
2. **Unit: `settings.json` v2.16.3** (ไม่มี `accounts`, `source:'vcg'`, `mt5:{port:7788,...}`) → `loadSettings` ได้ `accounts[0].port===7788`, `source==='mt5'`, `notices` มี `vcg-removed`, เขียนไฟล์ซ้ำแล้วไม่เปลี่ยน (idempotent) ปัจจุบัน `mt5-accounts.test.js` ครอบ `migrateAccounts` อย่างเดียว ไม่ครอบ `loadSettings` เพราะอยู่ใน `main.ts` (อาจต้องแยกฟังก์ชันเป็น pure)
3. **Journal: ไฟล์ v:1 เก่า** อ่านด้วย `createJournal` ของ F (มี `journal-store.test.js` อยู่แล้ว ให้เพิ่ม fixture จาก P)
4. **Backup/restore round-trip** ไฟล์สำรองจริงจาก 2.16.3 (`schema:3`) กู้เข้า F
5. **สคริปต์ผู้ใช้เก่า** (ที่ใช้เฉพาะ `ta.sma/ema/rsi/atr/crossover`) รันบน `src/chart/custom.ts` ผลเท่าเดิม
6. **EA เก่า**: จำลอง hello build 103 (caps `pos,deals,balance`) ผ่าน `mt5.ts` → ไม่ throw, ปุ่ม/panel ที่ต้องใช้ cap ใหม่ถูกซ่อนหรือแจ้งอย่างสุภาพ (ใช้แพทเทิร์นใน `tests/unit/mt5.test.js`)
7. **Guard สำหรับอนาคต**: ถ้าจะเชื่อมไลบรารี 104 ตัวเข้ากราฟ ต้องมี migration `inds` (ตารางแปลง id เก่า→ใหม่ + ค่า default ของ params) และทำ `chart.ts:88,163` ให้ข้าม type ที่ไม่รู้จัก

### 5.3 การตัดสินใจที่ผู้ใช้ต้องเลือก
1. **เลขเวอร์ชันที่จะปล่อย** (เช่น 2.17.0 หรือ 3.0.0 เพราะเปลี่ยนสถาปัตยกรรม+ถอด VCG บนคอม) และชื่อ tag
2. **ถอด VCG บนคอมจริงหรือไม่** (F ถอดเพราะ "legal review" ตามคอมเมนต์ใน `main.ts`) ผู้ใช้เก่าที่ใช้ VCG จะถูกบังคับไป MT5; ถ้าต้องการให้เลือกได้ต้องย้อนฟีเจอร์ (ไม่แนะนำให้ทำเงียบ ๆ)
3. **รูปแบบการแจ้งผู้ใช้เก่า**: ใช้ modal ที่มีอยู่ (`accounts.ts:showVcgNotice`) พอไหม หรือต้องเขียนโน้ตการปล่อย/หน้าเว็บเพิ่ม
4. **Guard ใน `build.yml`**: เอาออกเมื่อรวมแล้ว (ให้ publish site/release ปกติ) หรือคงไว้ชั่วคราวและปล่อยด้วยมือ ผมแนะนำเอาออกพร้อมกับ tag แรกที่ตั้งใจปล่อย ไม่ใช่ตอน merge (เพื่อไม่ให้ push ธรรมดา publish site โดยไม่ตั้งใจ)
5. **ลำดับเผยแพร่**: เว็บไซต์ (privacy/terms ใหม่) ก่อน/พร้อม/หลังแอป
6. **ค่า default `closeOnQuit`** ที่ต้องการ (F เปลี่ยนเป็น false จากฟีเจอร์ keep-running; ผู้ใช้เก่าที่ไม่เคยบันทึก key นี้จะเห็นพฤติกรรมเปลี่ยน)
7. **นโยบาย rollback**: ยอมรับว่าย้อนกลับ 2.16.3 หลังอัปจะได้ `source:'mt5'` หรือไม่ (ถ้าไม่ยอม ต้องทำให้ F ไม่เขียนทับ `source` หรือเก็บสำรอง `settings.json` ก่อน migrate) — ผมแนะนำให้ F copy `settings.json` เป็น `settings.json.v2.16.bak` ครั้งแรกที่ migrate (ยังไม่ได้ทำ ไม่ได้อยู่ในโค้ด)
8. **ขอบเขตทดสอบก่อนปล่อย**: ต้องทดสอบมือบน Windows และ Mac หรือพึ่ง CI เท่านั้น
9. **สถานะ PWA/Android**: ปล่อยพร้อมกัน (Android ไม่มีความต่างใน diff จึงเพียงเพิ่ม versionName) หรือแยก

### 5.4 ข้อสังเกตเพิ่มเติม
- `.worktrees/integration-framework-migration` อยู่ที่ f3d6a11 เท่ากับ `origin/feat/framework-migration` (ใช้เป็นแหล่งอ่านไฟล์ในรายงานนี้ ไม่ได้แก้ไข)
- สิ่งที่ผมไม่ได้ตรวจ: การทำงานของแอปจริง, ผลรัน test, payload ของ EA 103 กับทุก consumer ฝั่ง UI, การใช้ข้อมูลใน `.agents` อื่น ๆ นอกจากรายงาน indicator ที่ยืนยันข้อเท็จจริงตรงกัน (ไลบรารี 104 ตัวยังไม่ถูกต่อกับ UI กราฟ)
