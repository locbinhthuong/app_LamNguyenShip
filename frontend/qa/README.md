# Customer / shop UI checks

These checks use synthetic accounts and orders. API calls are intercepted; they never create live orders or edit live store data. Map tile images may be fetched from the existing provider. No API keys or user sessions are required.

Build the frontend first with `npm --prefix frontend run build`.

- `node frontend/qa/ui-contract.cjs`: compares non-render logic and form bindings with the pre-refresh revision. Set `UI_BASE` to override the comparison commit.
- `node frontend/qa/ui-screens.cjs`: opens 24 customer/shop routes, records JS errors and overflow, saves screenshots. Defaults to serving `dist` via intercepted requests. Set `QA_BASE=http://127.0.0.1:5178` to test a local preview instead.
- `node frontend/qa/ui-flows.cjs`: exercises shipping payer/COD, ride options, purchase and coordination requests, map selection, food search/cart/checkout, merchant navigation/menu/order acceptance, guest login gating and responsive layouts.
- `node frontend/qa/ui-splash.cjs`: checks the animated launch scene, transition and reduced motion in portrait/landscape.

Set `PLAYWRIGHT_MODULE` to your installed Playwright module if the local Codex runtime path differs. Screenshots and result JSON are generated in this directory and excluded from Git.

Run a local preview with `npm --prefix frontend run preview -- --host 127.0.0.1 --port 5178`. The preview itself uses the app's configured API. Only the automated tests intercept API traffic.
