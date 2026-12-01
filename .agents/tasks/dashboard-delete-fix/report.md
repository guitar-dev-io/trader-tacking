# Dashboard "ลบไม่ออก" fix

- Root cause: Pop's "ลบ"/"ทำซ้ำ" called onclose() then onrm(id). `id` is a lazy prop getter reading dash.pop.id; onclose() sets dash.pop = null, so the getter threw and nothing was removed. The header ✕ was also display:none outside edit mode and was pushed out of narrow chart cards (3-4 columns).
- Fix: Pop reads the id before closing; ✕ shows on hover and in edit mode (touch: edit mode); header items shrink/ellipsize so ⚙ and ✕ stay inside. Drawings are untouched.
- Pushed commit: 40864cd on origin/feat/v3-fixes (fast-forward from ae12205; origin had not moved, so the rebase was a no-op).
- Tests (run on 40864cd in a /tmp copy): typecheck 0 errors; npm test 282/282; npm run test:ui 422/423 (only the environment-dependent pine clipboard check fails).
- New tests before the fix: 5/7 passed in the desktop scenario (⚙→ลบ and reload persistence failed for all 9 widget types); phone scenario 15/20 (⚙→ลบ and reload persistence failed).
