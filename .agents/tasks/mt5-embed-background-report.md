# รายงาน: MT5 "built in" ในแอป และการให้ MT5 ทำงานเบื้องหลัง

อ่านจาก worktree `.worktrees/offline-periodic-sync` (commit 63e07c2) · เป็นการสืบค้นอย่างเดียว ไม่ได้แก้โค้ด
**ไม่ใช่คำปรึกษาทางกฎหมาย** ส่วนที่ไม่แน่ใจมีป้าย `[ไม่แน่ใจ]`

## 1. สรุปคำตอบ

1. **แอปยังไม่มี MT5 ฝังอยู่ในตัว** แอปไม่ได้แถม `terminal64.exe` หรือ Wine ไปด้วย สิ่งที่มีคือ
   - EA ชื่อ `mt5/PriceTrackerBridge.mq5` (v1.05, อ่านอย่างเดียว) ที่แอปแถมไป แล้วคัดลอกและ compile ลงใน MT5 ของผู้ใช้
   - TCP server บน `127.0.0.1:<port>` ในแอป ที่ EA เป็นฝ่ายต่อเข้ามา
   - ตัวช่วยที่หา MT5 ที่ผู้ใช้ติดตั้งเอง (จาก metatrader5.com หรือเว็บโบรกเกอร์) แล้วสั่งเปิดเอง ผู้ใช้ติดตั้ง MT5 ก่อน (Setup มีลิงก์ดาวน์โหลด)
   - ใช้ได้เฉพาะ Mac และ Windows บน Mac ใช้ Wine ที่มากับแอป MetaTrader.app ที่ผู้ใช้ติดตั้งเอง (ไม่ใช่ของแอปเรา) ของ MetaQuotes Android/web ใช้ VCG แทน
2. **การฝัง MT5 ไปกับแอป (ส่งต่อไฟล์ MT5 เอง) เสี่ยงทางกฎหมายสูง และไม่แนะนำ** EULA ของ MT5 ให้สิทธิ์ใช้แบบจำกัด ไม่ให้ sublicense และไม่ให้โอนสิทธิ์ ทางที่ปลอดภัยกว่าคือแบบเดิม: ให้ผู้ใช้ดาวน์โหลดและยอมรับ EULA เอง แล้วแอปแค่สั่งเปิด/ต่อเข้า
3. **ให้ MT5 ทำงานเบื้องหลังได้บางส่วนแล้ว และขยายต่อได้** โค้ดปัจจุบันเปิด MT5 แบบย่อหน้าต่าง เปิดใหม่เมื่อตาย (ตรวจทุก 5 วินาที) และปิด MT5 ที่แอปเปิดเมื่อออกจากแอป ปิดหน้าต่างแอปแค่ซ่อนไปที่ tray ไม่ได้ปิดโปรเซส แต่ **ถ้าปิดแอปจริง (Quit) MT5 ที่แอปเปิดจะถูกปิดตาม** (ตั้งค่าได้) และ **ถ้าผู้ใช้ปิดหน้าต่าง MT5 เอง** แอปจะเปิดใหม่ให้ ไม่เกิน 3 ครั้งต่อชั่วโมง ส่วนการให้ MT5 รันหลังแอปปิด ต้องมี launch agent / service แยก (ดูข้อ 4)

## 2. หลักฐานในโค้ด

### 2.1 แอปคุยกับ MT5 อย่างไร
- `README.md` บรรทัด 26: EA ส่งราคา/แท่งเทียนเข้าแอปผ่าน TCP 127.0.0.1 อ่านอย่างเดียว Mac/Windows เท่านั้น
- `src/main/mt5.ts`: `createBridge(id)` สร้าง `net.createServer` ฟังที่ `127.0.0.1:<port>` ต่อบัญชี (retry ด้วย backoff เมื่อพอร์ตไม่ว่าง) `parseEAMessage` อยู่ใน `src/core/mt5-protocol.ts`
- `mt5/PriceTrackerBridge.mq5`: EA เป็นฝ่ายต่อออก ใช้ `InpHost/InpPort/InpTimerMs`; ไม่ส่งคำสั่งซื้อขาย
- `findExpertDirs` (mt5.ts ~254) หาโฟลเดอร์ `MQL5/Experts` ของ MT5 ที่ติดตั้งไว้ (Mac: Wine bottle ใน `~/Library/Application Support/<bottle>/drive_c` หรือ `~/.wine`; Windows: `%APPDATA%\MetaQuotes\Terminal`, Program Files)
- `findWine` (mt5.ts ~274): หา Wine ที่มากับแอป MetaTrader (`Contents/SharedSupport/wine/bin`) ก่อน แล้วค่อย Homebrew/Wine.app
- `planLaunch` (mt5.ts ~309): สร้างคำสั่งเปิด `terminal64.exe /portable /config:<ini>` (Mac ผ่าน wine + `WINEPREFIX`)
- `src/main/ea-update.ts` + `main.ts` ~675-700: คัดลอกและ compile EA ใหม่เมื่อเวอร์ชันเก่า
- commit 9d0161f: ตัด VCG ออกจาก desktop (`src/platform/flags.ts` `HAS_VCG=false`; `main.ts` บรรทัด 102-106 ย้ายแหล่ง VCG เป็น MT5; เหตุผลในข้อความ commit: "legal review: hidden WebTrader scraping") และเพิ่มหลายบัญชี (`src/main/mt5-accounts.ts`: หนึ่งบัญชี = หนึ่ง terminal + โฟลเดอร์ portable + พอร์ต EA ของตัวเอง สูงสุด `MAX_ACCOUNTS = 8`)
- `package.json` "files": ไม่มี MT5 binary แถม ไม่มี `extraResources` ของ MT5 (ตรวจเฉพาะการตั้งค่า build ไม่ได้เปิดไฟล์ผลลัพธ์)
- `src/ui/setup/content.ts` บรรทัด 14, 93-99: Setup ให้ผู้ใช้ไปดาวน์โหลด MT5 จาก `https://www.metatrader5.com/en/download` เอง (Windows: ตัวติดตั้ง; Mac: .pkg)
- `src/main/main.ts` ~740-772: "เพิ่มบัญชี MT5" คัดลอกโฟลเดอร์ MT5 ที่ผู้ใช้ติดตั้งแล้วเป็นโฟลเดอร์ portable ใหม่ (ไม่คัดลอกรหัสผ่าน/ประวัติ) **ข้อสังเกต:** ขั้นตอนนี้ทำสำเนา MT5 ในเครื่องผู้ใช้เอง ซึ่งเป็นการใช้ในเครื่องเดียวกัน ไม่ใช่การแจกจ่าย แต่ดูหัวข้อ 3 `[ไม่แน่ใจ]`

### 2.2 วงจรชีวิต MT5 ในโค้ดปัจจุบัน
| เรื่อง | ที่อยู่ | พฤติกรรม |
|---|---|---|
| ตัดสินใจเปิด | `src/main/mt5-auto.ts` `decide()` (ฟังก์ชัน pure มี unit test) | เปิดเมื่อ source=mt5, ยังไม่เชื่อมต่อ, ไม่มีโปรเซสรัน, ผ่านไป ≥4 วินาทีหลังแอปเริ่ม, ไม่เกิน 3 ครั้ง/ชม., เว้น ≥45 วินาทีระหว่างครั้ง |
| เปิดแบบย่อ | `startCmd()` + `launchAccount()` (`main.ts` ~614) | Windows: `cmd /c start "" /min terminal64.exe …`; Mac: `wine start /min …`; `spawn(..., {detached:true, stdio:'ignore', windowsHide:true}).unref()` |
| ตรวจ/เปิดใหม่ | `mt5AutoCheck` / `mt5AutoStart` (`main.ts` ~628-650) | `setInterval` ทุก 5 วินาที, ตรวจโปรเซสต่อบัญชี (`listProcs`) |
| เชื่อมต่อใหม่ | `mt5.ts` `createBridge` | server ยังฟังอยู่ รอ EA ต่อกลับเองเมื่อ MT5 เปิดใหม่; ถ้าพอร์ตไม่ว่างจะ backoff |
| ปิดตอนออก | `mt5AutoQuit` (`main.ts` ~652) ผูกกับ `before-quit` (บรรทัด 969) | ปิดเฉพาะ MT5 ที่แอปเปิดเอง (`launchedByApp`) ด้วย `taskkill /PID` (Win) หรือ wine `taskkill`/`kill -TERM` (Mac) ปิดได้ผ่านค่า `settings.mt5.closeOnQuit` (ค่าเริ่มต้น true) |
| ปิดหน้าต่างแอป | `main.ts` บรรทัด 205 | `win.on('close')` → `preventDefault` + `hide()`; `window-all-closed` ว่างเปล่า; แอปคงอยู่ใน tray (Win ไอคอน, Mac ข้อความ menu bar) |
| เปิดแอปตอน login | `settings.openAtLogin` (main.ts 92; Settings.svelte 61,101) | มีตัวเลือกให้เปิดแอปตอน login อยู่แล้ว |
| ปุ่มเปิดทันที | IPC `mt5-auto-now` (main.ts 668) | ล้างตัวนับความพยายามและเช็คทันที |

ข้อจำกัดของโค้ดปัจจุบัน
- **MT5 ผูกกับอายุของแอป**: Quit แอป → MT5 ที่แอปเปิดถูกปิด (ถ้าเปิด `closeOnQuit`) ถ้าปิด `closeOnQuit` MT5 จะรันต่อ (spawn แบบ detached) แต่ไม่มีใครเปิดใหม่ถ้ามันตาย และ EA ไม่มีที่ให้ส่งข้อมูล
- ผู้ใช้ยังต้อง login บัญชีโบรกเกอร์ใน MT5 เอง (บัญชีแรกและบัญชีใหม่) แอปไม่เก็บรหัสผ่าน
- "ล้มเหลว 3 ครั้ง/ชม. แล้วหยุด" ไม่มีตัวนับที่รีเซ็ตเองนอกจากครบชั่วโมง
- ไม่มี launchd plist หรือ Windows service ใน repo (ค้น `launchd`, `LaunchAgent`, `openAtLogin` เจอเฉพาะ `openAtLogin`)
- Mac: หลายบัญชีในหนึ่ง bottle ใช้ wineserver เดียวกัน การปิดแบบเลือกทีละ terminal ต้องใช้ SIGTERM ซึ่งไม่สุภาพเท่า WM_CLOSE (commit 9d0161f ระบุว่า "Mac multi-instance marked as not tested on real hardware")

## 3. กฎหมาย/ใบอนุญาต (ค้นเว็บ ไม่ใช่คำปรึกษาทางกฎหมาย)

แหล่งข้อมูลที่ใช้ (บางส่วนเป็นสรุปจากบุคคลที่สาม ต้องอ่านข้อความจริงของ EULA ก่อนตัดสินใจ)
- EULA ของ MT5 terminal (ต้นฉบับ): <https://www.metaquotes.net/licenses/terminal/mt5> (ผมอ่านผ่านสรุปของ [Licenseware](https://wiki.licenseware.io/wiki/metaquotes-metatrader-end-user-license-agreements/) เท่านั้น ยังไม่ได้อ่านข้อความเต็มของต้นฉบับ)
- ภาพรวมโมเดลใบอนุญาต: [Licenseware – MetaQuotes licensing](https://wiki.licenseware.io/wiki/metaquotes-licensing/), [MetaQuotes for Brokers](https://www.metaquotes.net/en/metatrader5/brokers)
- Python package: [MQL5 docs – Python integration](https://www.mql5.com/en/docs/python_metatrader5), [`initialize()`](https://www.mql5.com/en/docs/python_metatrader5/mt5initialize_py)
- Web API / Manager API: [fxsupport.net](https://fxsupport.net/es/metatrader-api-integration/), [dev.to เทียบ Manager vs Web API](https://dev.to/ezmnysniper7/mt5-manager-api-vs-web-api-which-one-should-your-back-office-use-3008)

สิ่งที่พบ (เรียบเรียงใหม่ ไม่ได้คัดลอกข้อความ)
- ผู้เทรดได้ terminal ฟรีภายใต้ EULA สิทธิ์เป็นแบบจำกัด ไม่ผูกขาด ไม่ sublicense ไม่โอน เพิกถอนได้ ใช้ร่วมกับซอฟต์แวร์ของ MetaQuotes เพื่อทำ workstation ของเทรดเดอร์และเทรดผ่านสถาบันการเงินที่ผู้ใช้มีสัญญาด้วย กฎหมายที่ใช้คือไซปรัส
- **ฝัง/แจกจ่าย MT5 ไปกับแอป**: จากสิทธิ์ที่ไม่ให้ sublicense/โอน และขอบเขตการใช้งานที่ระบุ ผมประเมินว่า **ไม่มีสิทธิ์แจกจ่ายต่อโดยไม่ได้รับอนุญาตเป็นลายลักษณ์อักษร** `[ไม่แน่ใจ]` ต้องอ่านข้อความเต็มของข้อห้ามคัดลอก/แจกจ่าย/reverse engineer และถามกับ MetaQuotes หรือทนายก่อน
- **terminal ที่มีแบรนด์โบรกเกอร์**: โบรกเกอร์ได้ license ฝั่งเซิร์ฟเวอร์ (แบบ White Label) และแจก terminal ที่ใส่แบรนด์ตัวเอง จึงเป็นเรื่องของสัญญาระหว่างโบรกเกอร์กับ MetaQuotes ไม่ใช่สิทธิ์ที่แอปของเราจะได้ไปโดยอัตโนมัติ การเป็นพันธมิตรกับโบรกเกอร์ที่แจก installer ของตัวเองคือทางที่ถูกต้องกว่า `[ไม่แน่ใจ]`
- **Wine บน Mac**: Wine เองเป็นซอฟต์แวร์โอเพนซอร์ส (LGPL) แจกได้ภายใต้เงื่อนไขของมัน แต่การแถม Wine **พร้อม** `terminal64.exe` ยังติดเรื่องข้างบน ปัจจุบันแอปใช้ Wine ที่ติดมากับ MetaTrader.app ที่ผู้ใช้ติดตั้งเอง (`findWine`) ซึ่งหลีกเลี่ยงปัญหานี้
- **Python package `MetaTrader5`**: เป็นแพ็กเกจทางการของ MetaQuotes เชื่อมกับ terminal ที่ติดตั้งในเครื่องเดียวกันผ่าน IPC (`initialize()` เปิด terminal ให้เองถ้าจำเป็น) รายงานจากชุมชนระบุว่าใช้ได้บน **Windows เท่านั้น** (ต้องมี terminal รันในเครื่อง) จึงไม่ช่วยเรื่อง "ฝัง" และไม่เหมาะกับ Mac `[แหล่งข้อมูล: dev.to; ยืนยันกับเอกสารทางการยังไม่ครบ]`
- **Web API / Manager API**: เป็น API ฝั่งเซิร์ฟเวอร์สำหรับโบรกเกอร์ที่ได้ license จาก MetaQuotes และใช้บัญชี manager ไม่ใช่ทางสำหรับแอปของเทรดเดอร์ทั่วไป ใช้ไม่ได้ตามจุดประสงค์นี้
- **ทางอื่นที่ถูกต้องตามกฎ**: (ก) แบบปัจจุบัน EA + ผู้ใช้ติดตั้ง MT5 เอง (EA ที่เขียนเองและรันบน terminal ของผู้ใช้ เป็นการใช้งานปกติของ MQL5) (ข) ให้ผู้ใช้ export/พุชข้อมูลจาก MT5 (ค) ใช้แหล่งข้อมูลที่ได้ license ถูกต้อง เช่น Binance (มีอยู่แล้ว "Binance Demo") หรือผู้ให้บริการข้อมูล (ง) ให้โบรกเกอร์ที่มี API ทางการของตัวเอง (จ) บริการ third-party เช่น MetaApi (เสียเงิน ข้อมูลผ่านคลาวด์ ต้องประเมินความเสี่ยงเรื่องรหัสบัญชี) `[ไม่แน่ใจ ต้องอ่านเงื่อนไขของแต่ละราย]`
- ข้อควรระวังของ "เพิ่มบัญชี MT5" ที่คัดลอกโฟลเดอร์ MT5 บนเครื่องผู้ใช้เอง: เป็นสำเนาในเครื่องเดียวกันของผู้ใช้คนเดิม น่าจะอยู่ในขอบเขตการใช้งานส่วนตัว แต่ **ไม่ได้ตรวจกับข้อความ EULA** `[ไม่แน่ใจ]`

## 4. ให้ MT5 ทำงานเบื้องหลัง: ตัวเลือก

| ตัวเลือก | ทำอย่างไร | ข้อดี | ข้อเสีย/ความเสี่ยง |
|---|---|---|---|
| A. ที่มีอยู่แล้ว: เปิดแบบย่อ + watchdog ในแอป | `mt5-auto.ts` + `mt5AutoCheck` | ใช้งานได้เลย ไม่มีบริการเพิ่ม | MT5 ตายเมื่อ Quit แอป (ถ้า `closeOnQuit`); ต้องให้แอปรันอยู่ |
| B. ปิด `closeOnQuit` ให้ MT5 รันต่อหลังแอปปิด | ตั้งค่า `settings.mt5.closeOnQuit=false` (มี UI ใน Settings) | ไม่ต้องแก้โค้ดมาก | ไม่มีใครเปิดซ้ำถ้า MT5 ตาย ผู้ใช้ปิดแอปแล้วก็ลืมว่า MT5 ยังรัน |
| C. launch agent (macOS) / Scheduled Task หรือ Startup (Windows) ที่เปิด MT5 ตอน login และเปิดใหม่เมื่อตาย | สร้าง `~/Library/LaunchAgents/*.plist` (`KeepAlive`, `RunAtLoad`) หรือ Task Scheduler "At log on" ให้สั่ง `terminal64.exe /portable /min` | MT5 กลับมาเองหลัง reboot/ปิดผิด แม้แอปไม่ได้เปิด | ต้องมีขั้นตอน opt-in และตัวถอนการติดตั้ง; ไฟล์ plist อยู่นอก sandbox ของแอป; ผู้ใช้ต้อง login MT5 ไว้แล้ว; Mac ต้องรัน wine ผ่าน plist อย่างระวัง |
| D. Windows service จริง | ห่อ MT5 ด้วย NSSM/WinSW | รันก่อน login ได้ | **MT5 เป็นแอป GUI** ใน session 0 มักมีปัญหา (ไม่มีเดสก์ท็อป) จึงไม่แนะนำ `[ไม่แน่ใจ]` |
| E. ซ่อนหน้าต่าง MT5 | Windows: `/min` อยู่แล้ว; ซ่อนจริงต้อง Win32 API; Mac: wine `start /min` | ไม่รบกวนหน้าจอ | ซ่อนสนิทต้อง native code เพิ่ม; ผู้ใช้อาจต้องเห็นหน้าต่างเมื่อ login/ติด error |
| F. โหมดออฟไลน์ของแอป (ที่ branch นี้ทำ) | `src/app/offline-sync.ts` | แอปยังเปิดกราฟจาก cache ได้เมื่อ MT5 ปิด | ไม่ได้ราคาสด |
| G. headless MT5 | ไม่มี option ทางการ | – | MT5 ไม่มีโหมด headless/daemon ที่เอกสารรับรอง `[ไม่แน่ใจ]` |

หมายเหตุ: ปิดแอปแล้วให้ราคายังเข้า ต้องมีโปรเซสอื่นรับ TCP จาก EA (EA ต่อ 127.0.0.1:<port>) เช่น ตัวรับเล็ก ๆ ที่รันเป็น daemon แล้วแอปมาอ่านทีหลัง ตอนนี้ไม่มีใน repo

## 5. ข้อเสนอแนะ

1. **อย่าฝัง MT5 ไปกับแอป** คงรูปแบบเดิม (ผู้ใช้ติดตั้ง MT5 เอง + EA ของเรา) ถ้าต้องการ UX ที่ลื่นกว่า ให้ลิงก์ไปยัง installer ทางการและทำตัวช่วยตรวจ/ติดตั้ง EA ต่อไป
2. **เรื่องเบื้องหลัง** เริ่มจากตัวเลือก A + B (มีแล้ว) เสริมด้วยคำอธิบายใน UI ว่าเมื่อ Quit จะปิด MT5 ที่แอปเปิดเอง และ tray ทำให้แอปยังรันอยู่ ถ้าต้องการให้ MT5 กลับมาเองหลัง reboot ค่อยเพิ่มตัวเลือก C แบบ opt-in
3. สิ่งที่ต้องแก้ในโค้ดถ้าเลือก C (ไม่ได้ทำ):
   - สร้างโมดูล pure ใหม่ เช่น `src/main/mt5-agent.ts` สร้าง plist/Task XML จาก `planLaunch()` (ใช้ `startCmd`)
   - เพิ่ม IPC ติดตั้ง/ถอน (`src/main/ipc.ts`) และสวิตช์ใน `src/ui/settings/Settings.svelte`
   - แก้ `mt5AutoCheck` ให้ไม่ชนกับ agent (ไม่เปิดซ้ำถ้า agent เปิดไว้) และ `mt5AutoQuit` ไม่ปิด MT5 ของ agent
   - เขียน unit test แบบเดียวกับ `mt5-auto.ts` และทดสอบบนเครื่องจริงทั้ง Mac และ Windows
4. ถ้าอยากรับข้อมูลหลังปิดแอปด้วย ต้องแยกตัวรับ TCP เป็น daemon ต่างหาก (งานใหญ่ ต้องออกแบบใหม่)

## 6. ข้อที่ต้องให้ผู้ใช้ตัดสินใจ

- ต้องการ "ฝัง" จริง ๆ หรือแค่ให้ติดตั้ง/เปิดง่ายขึ้น? (ถ้าจะฝัง ควรขออนุญาตเป็นลายลักษณ์อักษรจาก MetaQuotes หรือปรึกษาทนายก่อน)
- ต้องการให้ MT5 รันต่อเมื่อ Quit แอปหรือไม่ (ค่าเริ่มต้นปัจจุบันคือปิดตาม)
- ต้องการให้ MT5 กลับมาเองหลัง reboot (launch agent / Scheduled Task) หรือไม่ แลกกับความซับซ้อนติดตั้ง/ถอน
- ต้องการให้ราคายังไหลเข้าแอปตอนแอปปิดหรือไม่ (ต้องมี daemon แยก)
- ยอมรับความเสี่ยงของ Mac multi-instance ที่ยังไม่ทดสอบบนเครื่องจริงหรือไม่

## 7. ขอบเขตการตรวจ
อ่านโค้ด: `src/main/{mt5,mt5-accounts,mt5-auto,main,ea-update}.ts`, `mt5/PriceTrackerBridge.mq5`, `src/ui/setup/content.ts`, `README.md`, `package.json`, commit 9d0161f (stat/ข้อความ) ไม่ได้รันแอปหรือทดสอบบนเครื่องจริง ไม่ได้อ่านข้อความเต็มของ EULA ต้นฉบับ
