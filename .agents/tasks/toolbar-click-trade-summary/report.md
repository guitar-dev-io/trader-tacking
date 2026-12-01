# Top bar "กดไม่ได้" + missing trade summary screen (v3.0.0 = 6dfb195)

## Summary

1. **Four of the nine bar controls cannot be clicked with the mouse: the wallet, the 2x2 grid, the half-circle (theme) and the `«` (side panel) buttons.** The cause is an invisible full-width overlay, `<div class="drag">`, styled `position: absolute; inset: 0` (style.css:41). CSS paints positioned elements above non-positioned siblings, so the overlay sits on top of every title-bar child that is not `position: relative`. The four broken buttons are `position: static`. The buttons that work (newspaper, เรียนรู้, gear) and the status chips have `position: relative` set elsewhere. Their keyboard shortcuts still work because those don't go through the mouse hit test.
2. **The trade results screen ("ผลการเทรด") is behind the wallet icon**, which is one of the four buttons that can't be clicked. That is why the user can't find it. It is not behind a setting, a feature flag, or a dashboard widget. Workarounds today: **⌘J** opens it, or click a position-closed toast ("บันทึกไม้นี้").
3. **Not a v3 regression.** The same CSS is in v2.16.3 (c678cea:style.css:41 and :217) and goes back to the first commit (17f17ac). The v3-fixes port (774bc43..6dfb195) did not touch the title-bar CSS or the journal button.
4. The Layout (`#layout-btn`) and fullscreen (`#full`) buttons are **not in the title bar**. They are at the right end of the chart toolbar, one row below. The screenshot showing only the title bar does not mean the user has an old build.

## Probe (DOM hit test, confirmed)

Method: I extracted 6dfb195 with `git archive` to /tmp/pt-v3 (the repo was not touched) and made `probe.html`. It loads the real index.html `<head>`, so every v3 stylesheet applies, plus the title-bar markup in the runtime DOM order. I served it on 127.0.0.1:8765 (since stopped) and opened it in Playwright Chromium. Then I clicked each button's centre with `page.mouse.click`, recorded which `click` listeners fired, and checked `document.elementFromPoint`.

| Control | computed position | element under cursor | click fired |
|---|---|---|---|
| `#journal-btn` (wallet) | static | `div.drag` | **no** |
| `#news-btn` (newspaper) | relative | itself | yes |
| `#learn-btn` (เรียนรู้) | relative | itself | yes |
| `#dash-btn` (grid) | static | `div.drag` | **no** |
| `#theme-btn` (half circle) | static | `div.drag` | **no** |
| `#side-btn` (`«`) | static | `div.drag` | **no** |
| `#settings-btn` (gear) | relative | itself | yes |

After I injected `#titlebar > *:not(.drag) { position: relative; }`, all 7 buttons fired. The result held at 1200 px and 1440 px viewports.

This matches the user's clarification that some icons work and some don't. Electron's renderer uses the same Blink hit test, so the result carries over. A check in the packaged Mac app is still worth doing, but I expect the same result.

## (a) Bar controls in 6dfb195 (left to right as in the screenshot)

DOM order: `index.html:25-35`. The wallet, newspaper, เรียนรู้ and grid buttons are inserted at runtime in front of `#theme-btn`.

| # | Screenshot | id | Defined / wired | Action | Tooltip / label | Clickable? |
|---|---|---|---|---|---|---|
| 1 | green dot "ปกติ" | `#net` (div) | index.html:30; text/title set in src/ui/net.ts:20-23 | none, status only | `title` with CPU, ping and tick age. Probably not shown on Mac because the div is inside the drag region (needs repro) | No click handler by design. Clicking or dragging it moves the window |
| 2 | green dot "MT5: Brex Capital (Pty) Ltd" | `#conn` (div) | index.html:31; text set in src/app/app-data.ts:239-240 | none, status only | no title | No click handler by design. Part of the window-drag area |
| 3 | wallet | `#journal-btn` | src/pages/journal/index.ts:114-118 | opens the **ผลการเทรด** page (`PAGES.open('journal')`) and folds the right panel while it is open (:121-127); shortcut ⌘/Ctrl+J (:129-131) | title "ผลการเทรด — สรุปกำไร/ขาดทุน รายวัน รายเดือน จาก MT5 (Ctrl/⌘ + J)", no text label | **Broken (covered)** |
| 4 | newspaper | `#news-btn` | src/pages/news/index.ts:52-55 | ข่าวและปฏิทินเศรษฐกิจ page | title only | works (learn.css:4 sets relative) |
| 5 | graduation cap "เรียนรู้" | `#learn-btn` | src/pages/learn/index.ts:103-106 | ศูนย์การเรียนรู้ page, ⌘/Ctrl+L | title + text label (label hidden below 1180 px, learn.css:9) | works |
| 6 | 2x2 grid | `#dash-btn` | src/pages/dashboard/index.ts:94-96 | Dashboard page, ⌘/Ctrl+D | title only | **Broken (covered)** |
| 7 | half circle | `#theme-btn` | index.html:32; handler src/ui/settings/index.ts:33 (`THEME.next()` + toast) | cycles theme: dark / light / high contrast | title + aria-label | **Broken (covered)** |
| 8 | `«` | `#side-btn` | index.html:33; icon and handler src/app/ui.ts:26-27 (`setUI('side', …)`) | shows/hides the right panel, ⌘\ per its title | title only | **Broken (covered)** |
| 9 | gear | `#settings-btn` | index.html:34; opens the Settings window (src/ui/settings/index.ts) | Settings, ⌘, | title only | works (style.css:217 sets relative) |

Other title-bar items not in the screenshot (all hidden in this state): `#netbanner`, `#sync-pill`, `#pnl-pill` (shown only while positions are open, positions.ts:219-230), and `#acc-bar` (shown only with 2+ MT5 accounts, accounts.ts:57-62).

## (b) Where the trade results summary is

- Screen: `src/pages/journal/Journal.svelte`, titled **"ผลการเทรด"** (Journal.svelte:140). It shows Balance/Equity KPIs (:172), best and worst day, daily/monthly P/L, Insights (`Insights.svelte`), a trade list and a trade drawer (`TradeDrawer.svelte`). It is mounted from src/pages/journal/index.ts and imported unconditionally by src/app.ts:40.
- Desktop entry points:
  1. The wallet button `#journal-btn`, which is broken.
  2. **⌘/Ctrl+J**, which works (journal/index.ts:129-131).
  3. The toast "บันทึกไม้นี้" after a position closes (`tagTrade`, journal/index.ts:136+).
  4. Once the page is open, a page tab in `#pagebar` (src/app/pages.ts). Custom pages are not restored on restart (`open = saved.filter(k => NAMES[k])`, pages.ts).
- Phone: the side menu item `[data-do=journal]` (src/app/mobile.ts:197).
- Gates: none apart from desktop vs phone. On web/phone the page shows "ผลการเทรดใช้ได้ในแอปบนคอม" (Journal.svelte:42). Data comes from MT5 history, and the user's MT5 is connected.
- Not to be confused with: the practice tab's "บันทึกการเทรด (ล่าสุด)" (src/ui/tabs/Sim.svelte:48, paper trades only) and the back-test stats in the Analysis tab (src/ui/tabs/Analysis.svelte:68).
- v2 → v3: same button, same title and same anchor (c678cea:journal-page.js:323-326 → 6dfb195:src/pages/journal/index.ts:115-118). Only the icon markup changed to `ICON.html('wallet')`. The port did not move, hide or remove the entry point. The button was already unclickable in v2.

## (c) Candidate causes, ranked by likelihood

1. **`.drag` overlay covering non-positioned buttons. Confirmed by code and probe.**
   - style.css:41 `#titlebar .drag { position: absolute; inset: 0; }` comes first in `#titlebar` (index.html:26).
   - The only title-bar children given `position: relative` are `#sym-title` (style.css:42), `#conn` (:45), `#net` and `#settings-btn` (:217), `#netbanner` (:346), and `#learn-btn`/`#news-btn` (learn.css:4).
   - `#journal-btn`, `#dash-btn`, `#theme-btn` and `#side-btn` have no positioning rule (they appear only in style.css:259/344/544 and dashboard.css:119, for colour and font). So they lie under `.drag`, and clicks land on `.drag`.
   - `-webkit-app-region: no-drag` is set correctly for all of them (style.css:351), so the window doesn't drag. The click just goes to the wrong element.
2. **`#net` / `#conn` are status chips with no click handler, inside the drag region. Confirmed by code.** No `onclick`/`addEventListener` exists for them in 6dfb195, and they inherit `-webkit-app-region: drag` from `#titlebar` (style.css:40). If the user clicked "ปกติ" or "MT5: Brex…", nothing happens or the window moves. On macOS the `#net` tooltip probably doesn't appear either (needs repro).
3. **Layout menu or focus mode: ruled out by code.** `#layout-menu` drops down from the chart toolbar (`.menu` top: 34px under `.dropdown`, style.css:76-77). Focus mode hides `#side`, `#tools` and `#bottombar` but not `#titlebar` (layout.css focus block). `#focus-exit` is inside the chart area.
4. **Auto-hide panel hot zone and slide-in panel: ruled out by code.** `#side-edge` and `#side` both start at `top: 38px` (layout.css), below the 38 px title bar.
5. **Toasts, net banner: ruled out by code.** `#toasts` is fixed at the bottom with `pointer-events: none` (style.css:227). `#netbanner` is forced into flow inside the title bar (style.css:345-346).
6. **Disabled while MT5 connects: ruled out.** No `disabled` is set on title-bar buttons. They are plain `.ib` buttons.
7. **Handlers not wired after the Svelte migration: ruled out.** All handlers exist (see table (a)), and the probe shows the non-covered ones fire. The four broken ones fire as soon as the overlay is out of the way.

Everything except the data-trust chip was checked. I did not check where the data-trust chip sits, but it is not in the title bar's DOM in index.html.

## (d) Layout and fullscreen buttons

`#layout-btn` and `#full` are in `#tb-end` of the **chart toolbar** (index.html:77-78), next to `#cs-btn` (chart settings gear) and `#shot` (camera). That row sits under the title bar and is pinned right (`#tb-end { flex: 0 0 auto }`, style.css:381), so width overflow does not hide it. Only `#tb-scroll` scrolls. They are missing from the screenshot only because it covers the title bar. If the chart toolbar is also missing the Layout icon (the `scan`-style icon between the chart-settings gear and the fullscreen icon), the user is on a pre-v3 build.

To see the running version: Settings (gear, which works) → **เกี่ยวกับ** shows "เวอร์ชัน x.y.z" (Settings.svelte:466). Settings → ข้อมูล also shows "Price Tracker vx.y.z" (:447). For v3 it should read 3.0.0 (package.json:4).

## (e) Dashboard entry points (added after the user's follow-up)

- **Desktop entry points in 6dfb195:**
  - **2x2 grid button `#dash-btn`**, created at src/pages/dashboard/index.ts:94-98. Its title is "แดชบอร์ด — หลายกราฟ + widget (Ctrl/⌘ + D)", there is no text label, and it is inserted just before `#theme-btn`. Its handler toggles `open()`/`close()`, which run `PAGES.open/activate`. The page itself is registered as `'dashboard'` / "แดชบอร์ด" at :91.
  - **Shortcut ⌘/Ctrl+D**, at :99-101. It calls `btn.click()` directly, so it skips the mouse hit test and works even though the button is covered. It is ignored while focus is in an input, textarea or select. No Electron menu accelerator in src/main claims ⌘D.
  - Once the dashboard is open, its tab in `#pagebar` (src/app/pages.ts).
- **Phone:** side menu item `[data-do=dash]` (src/app/mobile.ts:196).
- **Does the grid icon open the dashboard?** Its handler would, but a mouse click never reaches it. `#dash-btn` is one of the four buttons covered by `#titlebar .drag`: the probe showed `position: static`, `div.drag` under the cursor, and the click did not fire. With the CSS fix, the click fires.
- **v3 vs c678cea:** the code is the same. c678cea:dashboard.js:519-529 has the identical button id, title, icon, anchor (`$('theme-btn').before`), handler and ⌘D shortcut. The v3 port only moved it into src/pages/dashboard/index.ts. The button was unclickable in v2 for the same reason, and the entry point was neither moved nor removed.
- So the dashboard and "ผลการเทรด" have the same root cause, and recommended fix 1 restores both. Until then, use **⌘D** for the dashboard and **⌘J** for ผลการเทรด.

## Recommended fixes (not implemented)

1. In style.css, after line 41, add `#titlebar > *:not(.drag) { position: relative; }`. This was verified in the probe to fix all four buttons and any future title-bar button. Alternatively, `#titlebar .drag { pointer-events: none; }` works because `#titlebar` itself already carries `drag`. Either way, remove the now-redundant per-id `position: relative` patches only if you want to; it isn't required.
2. Add a UI test (tests/ui/run.js): for each `#titlebar button:not(.hidden)`, assert `document.elementFromPoint(centre)` is the button or inside it. This catches the regression class.
3. Optional UX: make `#conn` open Settings → แหล่งราคา, and `#net` open Settings → เน็ต / ความเสถียร (`ui.settings.open('conn')`, as sync-pill already does in offline-sync.ts:98). Mark them `no-drag` with `cursor: pointer`. This is a behaviour change, so confirm with the user first.
4. Optional: give the wallet button a visible label ("ผลการเทรด"), like เรียนรู้, so the trade summary is easier to find.

## Questions for the user

1. Which icons don't respond? I expect the wallet, the grid, the half circle and `«`. Do the newspaper, เรียนรู้ and gear respond?
2. Do ⌘J ("ผลการเทรด") and ⌘D (แดชบอร์ด) open for you? They should, even before the fix.
3. What version does Settings → เกี่ยวกับ show?
4. Should the status chips ("ปกติ", "MT5: …") open the related settings when clicked?
