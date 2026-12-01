# Review (pass 2): APPROVED
- Diff touches only positions.css (+43 lines, CSS only). No forbidden paths, no node_modules/junk committed. No markup, text, id or class changed.
- Tokens used all exist (--line, --muted, --up, --down, --warn, --accent, --surface-2, --text-2, --side-w from style.css/ui.ts), with fallbacks.
- Prior blocker fixed: #risk-banner now sits at right: calc(--side-w + 10px) with hide-side and mobile variants. after.png shows the banner left of the panel, the MT5 card header with the DEMO/read-only badges fully visible, and the stacked toasts unclipped.
- Visuals in after.png: dim labels with bold values, tinted P/L chips, bordered tiles, risk card with a subtle "แก้กฎ" button.
- Verification from commit messages: typecheck pass, npm test 146/146, test:ui 70/74 with the same 4 failures as base 63e07c2.
- Caveat (not a blocker): after-mobile.png is a 420px desktop build and the mobile rules were not checked on the Capacitor build. The coder's report says so.
