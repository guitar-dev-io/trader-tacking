# Review: journal-layout-fix (be26f0a...HEAD)
Verdict: APPROVED. No blockers.

Evidence checked:
- before/tests-fail.txt: new scenario 9/27 pass on the unfixed code, with failing overflow, calendar-cell and monthly-table checks at the phone width and the desktop widths. After: 31/31 recorded in the commit messages. npm test 282/282, typecheck clean, test:ui 403/404 (the known pine clipboard failure). Suites were not re-run.
- Before and after screenshots exist for 900, 1024, 1280, 1440 and phone. The after 1024 shots show the page sitting under the tab bar with a single scroller. The daily chart shows one bar per trading day with date labels. The monthly row fits, with ธ.ค. and the total visible, and the heading reads 2569. The symbol table shows all columns, including สุทธิ.
- Daily chart: byDay has one entry per trading day, so the aggregation is correct and no unit test is needed. The root cause is fitContent() running before the container had its width. The fix sizes the chart by hand and refits on ResizeObserver, which is right.
- Numbers and business logic are unchanged. moneyC is display-only, and the full value is in the tooltip. The Buy vs Sell and time-of-day cards are untouched. Defaults for the title bar, trading actions and Forex Factory are not touched.
- Year heading: calendar and table both show Gregorian+543.

Minor, not blocking: the day-filter chip still shows the ISO date. This was disclosed in the notes.
