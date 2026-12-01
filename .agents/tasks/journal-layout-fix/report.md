# Journal layout fix: page "ผลการเทรด" (src/pages/journal/)

Pushed head: `ae122056432a42adb99078006695e8bbc71af55a` on `origin/feat/v3-fixes` (fast-forward `be26f0a..ae12205`; the rebase was a no-op).

Commits (oldest first):
- `cc22f57` test: journal layout UI scenario (900/1024/1280/1440 + phone)
- `36188a9` fix: daily P/L chart fits its bars after the box is sized
- `ae12205` fix: journal page layout (calendar, monthly, symbol table, page frame)

Screenshot dirs: before = `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before`, after = `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after`. Per width W (900, 1024, 1280, 1440): `journal-W.png` (top), `-calendar`, `-tables`, `-symbols`. Phone: `journal-phone*.png` (the before set has only `journal-phone.png`).

## 1. P/L calendar cells overflow and overlap
- Root cause: the generic `.page` frame capped the page at 992px, so the calendar card was about 480px wide and each cell about 50px. Amounts such as +$130.25 and −$1,075.75 are wider than that, so cells 23–30 overflowed and day 30 wrapped.
- Fix: below a 600px grid width, a container query shows a short form (+$945, −$1.2k). The full amount stays in the tooltip. The frame is also widened (issue 5).
- Commit: `ae12205`
- Before: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1024-calendar.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-900-calendar.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1280-calendar.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1440-calendar.png
- After: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1024-calendar.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-900-calendar.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1280-calendar.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1440-calendar.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-phone-calendar.png

## 2. Daily P/L chart "กำไร/ขาดทุนรายวัน": one huge bar, one x-axis label
- Category: scale / bar-width (the chart's time scale was fitted before it had its width). It was not aggregation, because `byDay` has one entry per trading day, and it was not an x-axis formatting bug.
- Root cause: `fitContent()` ran before `autoSize` applied the container width. The bars were squeezed to one side, or drawn as one fat bar with a single tick.
- Fix: size the chart by hand and refit on every measure with a `ResizeObserver` (`src/pages/journal/charts.ts`).
- Commit: `36188a9`
- Before: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1024.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1280.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1440.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-900.png
- After: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1024.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1280.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1440.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-900.png
- A test covers bar count and spread (see Tests).

## 3. Monthly table "รายเดือน" clipped, and year heading
- Root cause: 14 columns of full amounts need about 685px, but the card is about 500px.
- Fix: month cells use the short form. The total column stays full, and the tooltip has the full value. On phone the table scrolls inside its card with a sticky year column.
- Year heading: the calendar and the table both use Gregorian year + 543 (2569 for Dec 2026), so they are consistent. No other place in the app prints a year. The day-filter chip still shows the ISO date and was left as is.
- Commit: `ae12205`
- Before: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1024-tables.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-900-tables.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1280-tables.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1440-tables.png
- After: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1024-tables.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-900-tables.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1280-tables.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1440-tables.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-phone-monthly.png

## 4. "ตาม Symbol" table: last column "สุทธิ" clipped, symbol column tight
- Root cause: three equal columns of about 305px each.
- Fix: the card spans the full row below 1400px. Above that the columns are 1.4/1/1.1. Cell padding is 6px, and the symbol wraps.
- Commit: `ae12205`
- Before: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1024-symbols.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-900-symbols.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1280-symbols.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1440-symbols.png
- After: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1024-symbols.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-900-symbols.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1280-symbols.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1440-symbols.png

## 5. Upper part cropped above the calendar, tab bar overlapping the top
- Root cause: the journal sat in the generic `.page` (max-width 1040, padding 18/24), and `.jr` also scrolls. That gave two scrollers and a doubled frame.
- Fix: `pages.css` makes `page[data-page=journal]` full size with no padding, and `.jr` scrolls by itself directly under the tab bar.
- Commit: `ae12205`
- Before: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1024.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-900.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1280.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-1440.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/journal-phone.png
- After: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1024.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-900.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1280.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-1440.png, /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/after/journal-phone.png

## Tests
- New: `tests/ui/journal-layout-scenario.js`, hooked into `tests/ui/run.js` (run alone with `JOURNAL_ONLY=1`). It checks card and table overflow, calendar cell text fit, monthly table fit and column count, a single scroller under the tab bar, and daily chart bar count and spread. The fixture is 57 XAUUSDbrex. trades, Sep–Dec 2026.
- Before the fix: 9/27 pass, 18 fail (log: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/journal-layout-fix/before/tests-fail.txt).
- After the fix: 31/31 pass. The scenario file gained extra checks in `ae12205`: monthly column count, card padding, October calendar pass and phone screenshots.

## Results on `ae12205`
- Typecheck: 0 errors, 0 warnings.
- `npm test`: 282/282.
- `npm run test:ui`: 404/404 in the merge step. The commit messages record 403/404 at commit time, where the only failure was the known pine clipboard check. The merge-step run did not fail it.
- These three checks ran in an rsync copy of the worktree in /tmp, which was then deleted. They did not run inside the worktree. In the worktree, typecheck gave 9 errors because svelte style preprocessing reads `../../package.json`, which is the main checkout's file. That file currently has unresolved merge-conflict markers (`UU package.json`, `UU scripts/build-core.mjs`). The main checkout's conflict is untouched and still needs resolving.

## Scope
- `origin/feat/v3-fixes` fast-forwarded only. No release, no tag, no `main` and no other branch was touched. The local branch `journal-layout-fix` is kept and its worktree is removed.
