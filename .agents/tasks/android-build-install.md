# คู่มือรันแอปบน Android (กราฟใช้ได้ด้วย VCG หรือ Demo)

Read-only investigation. ไม่ได้แก้ไฟล์ใดในโปรเจกต์

## สรุปคำตอบ

1. **ทางลัดที่ง่ายที่สุด: ไม่ต้อง build เอง** GitHub Release `v3.1.0` (latest, ไม่ใช่ pre-release) มี `Price-Tracker-android-3.1.0.apk` อยู่แล้ว (ยืนยันจาก `https://api.github.com/repos/guitar-dev-io/trader-tacking/releases/latest`). โหลดแล้วลงมือถือได้เลย. ไม่มีไฟล์ `.apk` ใน repo (`git ls-files | grep apk` ว่าง) และไม่มี `android/app/build/`.
2. **ไม่ต้องตั้ง flag/env เพื่อให้ `HAS_VCG` เป็น true** ใน build ของ Android. `npm run build:www` เรียก Vite `--mode web` ซึ่งตั้ง `__VCG__ = true` เอง (`vite.config.mjs:24`, `src/platform/flags.ts:5`).
3. **Merge conflict ไม่บล็อก build Android** ถ้าจะ build เอง ต้องแก้ก่อน เพราะ `package.json` มี conflict marker (JSON พัง ทำให้ `npm`/`node` อ่านไม่ได้). ดูข้อ 4.
4. เครื่องนี้ (จากการตรวจ): Node v22.23.2, JDK 21 (openjdk 21.0.12.1), `~/Library/Android/sdk` มี `platforms/android-36`, `build-tools`, `platform-tools`, `ANDROID_HOME` ตั้งแล้ว. จึงน่าจะ build ได้ทันทีหลังแก้ conflict.

---

## 1. สิ่งที่ต้องติดตั้ง (macOS)

| อย่าง | ค่าที่ต้องใช้ | หลักฐาน |
|---|---|---|
| Node.js | 22 (CI ใช้ 22) | `.github/workflows/build.yml` `node-version: 22` |
| JDK | 21 | `android/app/capacitor.build.gradle:5-6` (`VERSION_21`), CI `java-version: 21` temurin |
| Android SDK | compileSdk/targetSdk 36, minSdk 24 (Android 7.0+) | `android/variables.gradle` |
| Gradle | 8.14.3 (wrapper โหลดเอง) | `android/gradle/wrapper/gradle-wrapper.properties` |
| Capacitor | 8.6.x (`@capacitor/cli` + `@capacitor/android`) ติดตั้งผ่าน `npm install` ไม่ต้องลงแยก | `package.json` |
| Android Studio | ไม่จำเป็นถ้ามี SDK + cmdline tools (ใช้ `./gradlew`). ใช้ Android Studio ติดตั้ง SDK ได้สะดวก | README ใช้ `./gradlew` |
| adb | อยู่ใน `platform-tools` ของ SDK | |

```bash
# ติดตั้ง (ข้ามถ้ามีแล้ว)
brew install node@22 openjdk@21
brew install --cask android-studio     # เปิดครั้งแรกเพื่อให้โหลด SDK 36 + platform-tools
# ตั้ง env (ใส่ใน ~/.zshrc)
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$PATH:$ANDROID_HOME/platform-tools"
node -v; java -version; adb version
```
เปิดใช้ Android SDK Platform 36 ใน Android Studio → Settings → Android SDK ถ้ายังไม่มี (เครื่องนี้มีแล้ว).
`android/local.properties` ไม่มีในเครื่อง. ถ้า Gradle บ่นว่าหา SDK ไม่เจอ ให้สร้าง `android/local.properties` ที่มี `sdk.dir=/Users/<ชื่อ>/Library/Android/sdk` (ปกติ `ANDROID_HOME` พอ).

## 2. คำสั่ง build + ติดตั้ง

### ทาง A: ใช้ APK สำเร็จรูป (แนะนำ)
```bash
cd ~/Downloads
curl -L -o PriceTracker.apk https://github.com/guitar-dev-io/trader-tacking/releases/download/v3.1.0/Price-Tracker-android-3.1.0.apk
adb devices                       # ต้องเห็นเครื่องเป็น "device"
adb install -r PriceTracker.apk
```
(ชื่อ asset ยืนยันจาก API. URL ดาวน์โหลดสร้างตามรูปแบบเดียวกับ asset ของ Windows ที่เห็นใน API; ยังไม่ได้ทดลองดาวน์โหลดจริง: open)

### ทาง B: build เอง (หลังแก้ conflict ตามข้อ 4)
```bash
cd /Users/anuwat.t/_private/trader-tacking
npm ci                            # หรือ npm install
npm run android:sync              # = node scripts/build-www.js && npx cap sync android
cd android
./gradlew assembleRelease         # คำสั่งที่ README และ CI ใช้
# ผลลัพธ์: android/app/build/outputs/apk/release/app-release.apk
adb install -r app/build/outputs/apk/release/app-release.apk
```
- `assembleRelease` ไม่ต้องมี keystore: ถ้าไม่ตั้ง `KEYSTORE_FILE` จะเซ็นด้วย debug key (`android/app/build.gradle:21-32`), debug key อยู่ที่ `~/.android/debug.keystore` (สร้างอัตโนมัติ). จึงติดตั้งได้ทันที.
- ถ้าอยากใช้ `./gradlew assembleDebug` ก็ใช้ได้ แต่ repo ไม่ได้บันทึกว่าลองแล้ว (open). ผลอยู่ที่ `app/build/outputs/apk/debug/app-debug.apk`.
- อัปเดตทับแอปที่ติดตั้งจาก Release: ต้องเซ็นด้วยกุญแจเดียวกัน. APK จาก CI ใช้ keystore ใน secrets หรือ debug key ที่แคชใน CI (README บรรทัด "กุญแจเซ็น Android") ซึ่งต่างจาก debug key บนเครื่องนี้ → ถ้า `adb install -r` ขึ้น `INSTALL_FAILED_UPDATE_INCOMPATIBLE` ต้อง `adb uninstall io.guitardev.pricetracker` ก่อน (appId จาก `capacitor.config.json`) แล้วติดตั้งใหม่ (ข้อมูลในแอปหาย, ต้อง login ใหม่).
- เวลา build ครั้งแรกนาน (Gradle โหลด dependency). ผมไม่ได้รัน build จริง: open ว่าผ่านเลยหรือไม่.

### เปิด USB debugging บนมือถือ
1. ตั้งค่า → เกี่ยวกับโทรศัพท์ → แตะ "หมายเลขรุ่น/Build number" 7 ครั้ง
2. ตั้งค่า → ตัวเลือกนักพัฒนา → เปิด **USB debugging**
3. เสียบสาย USB, กด "อนุญาต" บนมือถือ แล้ว `adb devices`
ทางเลือกไม่ใช้ adb: ส่งไฟล์ APK เข้ามือถือ (AirDrop ไม่ได้, ใช้ Drive/สาย) แล้วเปิดไฟล์และอนุญาต "ติดตั้งแอปที่ไม่รู้จัก".

## 3. HAS_VCG

- `vite.config.mjs:24`: `__VCG__: JSON.stringify(web)` โดย `web = mode === 'web'`.
- `src/platform/flags.ts:5`: `HAS_VCG = __VCG__`.
- `scripts/build-www.js` เรียก `build({ mode: 'web' })` → `www/` ซึ่ง Capacitor ใช้ (`capacitor.config.json` `webDir: "www"`).
- ดังนั้น **ห้ามใช้** `npm run build:renderer` (โหมด desktop, `__VCG__=false`) สำหรับ Android. ใช้ `npm run android:sync` หรือ `npm run build:www` เท่านั้น. ไม่ต้องตั้ง env ใดๆ.
- ถ้ารัน `cap sync` โดยไม่ build www ใหม่ จะได้ของเก่าใน `www/` (ตอนนี้ `www/` ไม่มีในเครื่อง).

## 4. สถานะ merge conflict (git status: กำลัง merge ค้างอยู่)

branch `main` แยกจาก `origin/main` (local 7 commit, remote 25 commit); `origin/main` ล่าสุด `be26f0a "bump version to 3.1.0"`. ไฟล์ที่ยัง unmerged 6 ไฟล์ (มากกว่า 2 ไฟล์ที่ระบุในโจทย์):

| ไฟล์ | สถานะ | ส่วนที่ชนกัน | สิ่งที่ต้องตัดสินใจ |
|---|---|---|---|
| `package.json` | UU | `version`: HEAD `3.0.0` vs theirs `3.1.0` | ปกติเลือก `3.1.0` (ตรง tag v3.1.0 และ Release) |
| `scripts/build-core.mjs:13-17` | UU | `NODE_ONLY`: theirs เพิ่ม `'candles', 'drawing-ops'` | ปกติเอาของ theirs (ไฟล์ `src/core/candles.ts`, `drawing-ops.ts` ถูกเพิ่มเข้า index แล้ว) |
| `src/main/mt5.ts:300-304` | UU | `send(toWire(rid, it))` vs `send(toWire(rid, it), true)` | ฝั่ง theirs มี commit "refuse control characters and unsolicited TRADE lines to the EA (F1)"; พารามิเตอร์ที่สองน่าจะเป็นธง trade (ต้องเช็คว่า `send` ฝั่งที่ merge แล้วรับ arg นี้): open |
| `src/pages/dashboard/index.ts:124-128` | UU | `feeds()` theirs เพิ่ม field `min` | เอาของ theirs (เป็นฟิลด์เพิ่ม) แต่ต้องดูว่าเทสต์ใน HEAD ไม่พึ่งรูปเดิม: open |
| `tests/ui/run.js` | UU | ไม่ได้ตรวจเนื้อหา | ต้องดูเอง: open |
| `tests/unit/mt5-trade-bridge.test.js` | AA (ทั้งสองฝั่งเพิ่ม) | ไม่ได้ตรวจเนื้อหา | ต้องรวมสองฝั่ง: open |

สิ่งที่ผู้ใช้ต้องตัดสิน: (ก) จะ merge `origin/main` ต่อ (แก้ 6 ไฟล์แล้ว `git commit`) หรือ (ข) `git merge --abort` แล้วไม่ใช้โค้ดฝั่ง 7 commit ในเครื่อง (commit ล่าสุดของ HEAD เกี่ยวกับ trading UI) หรือ (ค) ข้ามทั้งหมดโดยใช้ APK จาก Release v3.1.0. ผมไม่ได้แก้ไฟล์ใดๆ.
ถ้าต้องการ build เร็วเพื่อทดลองโดยไม่ยุ่งกับ merge: ทำใน worktree สะอาด เช่น `git worktree add ../pt-build v3.1.0` แล้ว build ที่นั่น (มี `.worktrees/` อยู่แล้วใน repo). เป็นข้อเสนอ ยังไม่ได้ลอง.
หมายเหตุ: ไม่ต้องแก้ conflict ใน `src/*` เพื่อให้ได้ Android ที่ใช้งานได้ถ้าใช้ tag v3.1.0 หรือ APK สำเร็จรูป.

## 5. การใช้งานครั้งแรก

อ้างอิงจากรายงานก่อนหน้า `.agents/tasks/chart-no-signal-mobile.md`:
- **VCG:** เปิดแอปครั้งแรก หน้า login ของ VCG WebTrader (WebView native) เปิดเอง (`src/platform/bridge.ts:269-271`) → ใส่อีเมล+รหัสผ่านบัญชี VCG (ต้องมีบัญชี). ต้องมีอินเทอร์เน็ต. ถ้ารอเกิน 2.5 วินาทีจะเห็นแผงเชื่อมต่อเต็มจอ (`src/ui/connect/connect.ts:28-31`) พร้อมปุ่ม login / ลองใหม่ / "เริ่มใช้ Demo". ถ้า login แล้วไม่มีราคา 45 วินาที ให้กดเชื่อมต่อใหม่.
- **Demo โดยไม่ต้องมีบัญชี:** กด "เริ่มใช้ Demo" ในแผงเชื่อมต่อ หรือกด source pill ในหัว watchlist แล้วเลือก "Demo (ฝึก)" (คำอธิบายในเมนู: ไม่ต้อง login; `src/ui/setup/source-pill.ts:37`). ข้อมูลจาก Binance (XAUUSD = PAXG; EURUSD/GBPUSD = คู่ `*USDT`), ไม่ใช่ราคาโบรกเกอร์.
- **MT5 / EA:** ใช้ไม่ได้บนมือถือ (ซ่อนและปิดใน Android; `src/app/extras.ts:108-113`).

## 6. Prebuilt APK
มี: Release `v3.1.0` (published 2026-12-01 ตาม API) แนบ `Price-Tracker-android-3.1.0.apk`; Windows zip ก็มี. ยังมี pre-release `build-N` จาก branch `feat/**` (tags `build-5` … `build-71`). ไม่ได้ตรวจว่า `build-71` มี APK หรือยัง: open. APK ใน Release เซ็นด้วยกุญแจของ CI ซึ่งไม่ทราบว่าเป็น release key หรือ debug key ที่แคช: open.

## ข้อแนะนำ
1. ถ้าเป้าหมายคือ "ได้กราฟบนมือถือเร็วที่สุด": ใช้ APK จาก Release v3.1.0 + `adb install` + เลือก Demo ถ้ายังไม่มีบัญชี VCG.
2. ถ้าต้องการโค้ดที่มี 7 commit ในเครื่อง (trading UI): ต้องแก้ conflict 6 ไฟล์ก่อน แล้วค่อย `npm run android:sync` + `./gradlew assembleRelease`. ควรให้ผู้ใช้ตัดสินใจเรื่อง merge เอง.
3. ถ้าติดตั้งทับแล้ว error เรื่องลายเซ็น ให้ uninstall ก่อน.
