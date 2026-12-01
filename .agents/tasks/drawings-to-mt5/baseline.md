# Baseline (base 63e07c2, branch feat/drawings-to-mt5, before any change)
- npm ci: ok
- npm run typecheck: pass (0 errors, 0 warnings)
- npm test: pass, 146/146
- npm run test:ui: 70/74 passed, 4 FAIL (known; fixed by fix/ui-tests-smart-alerts, not fixed here):
  1. tools section: buttons, CSV toggle and API line render
  2. smart alerts: preset button in the ราคา tab adds a Demand/Supply-zone rule
  3. smart alerts: simulated candle into the zone → toast + history entry with a Thai reason
  4. suite crashed ("Cannot read properties of null (reading 'click')")
