# Review: dashboard-delete-fix

Verdict: APPROVED (no blockers).

Evidence checked
- Root cause (Pop.svelte): `id` is a lazy getter on dash.pop.id. `onclose()` set dash.pop = null before `onrm(id)` read it, so it threw and nothing was removed. The fix reads the id into `wid` first, for both ลบ and ทำซ้ำ. I confirmed this against Dashboard.svelte:127 (`id={dash.pop.id}`) and Dashboard.svelte:56 (the ✕ path through gridClick).
- `remove()` in index.ts only splices the layout, clears the dash.note key, then calls save(). It never calls any drawings API, so main-chart and MT5 drawings are untouched.
- CSS: ✕ (title "ลบ widget", Widget.svelte:91) shows on hover and in edit mode. On touch it shows in edit mode only. Header items shrink so ⚙ and ✕ stay inside narrow chart cards. The edit button already has a visible label "แก้ไขเลย์เอาต์" (phone: icon plus title), and the test asserts it.
- Tests (tests/ui/dashboard-delete-scenario.js): real `sendInputEvent` mouse move/down/up at the element centre, with an elementFromPoint hit check. They cover every type in PT.DASH.TYPES (which includes chart, quotes/watchlist, sessions, news) via ✕ in edit mode and via ⚙→ลบ. They also cover hover ✕, ✕ reachable at 3/4/6/8/12 columns, and a reload with removed widgets still gone. Drawings are seeded on the main symbol and a widget symbol, and their counts are asserted equal after removal and after the reload. The scenario runs on desktop and phone (www build, 390px) and is wired into run.js.
- Recorded results in the commit messages: before the fix, ⚙→ลบ and the reload check failed on desktop and phone, and the ✕ was clipped at 3 and 4 columns. After the fix: typecheck 0 errors, npm test 282/282, test:ui 422/423 (only the pine clipboard check fails; that check depends on the environment and does not touch this change). I did not re-run the suites.
- The keyboard and context-menu removal paths do not exist in the code (only the Ctrl+D dashboard toggle), so there was nothing to fix there.

Non-blocking notes
- The ทำซ้ำ fix has no dedicated test.
- The persistence checks seed an empty layout and rely on the layout store, which is acceptable for this scope.
