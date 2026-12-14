# Claims and evidence (Errand Run)
1. Five agentic websites on five origins build with the spec's build_network.mjs with 0 errors: `node tools/make_peer.mjs peers/<id>.json out/<id>`, `node tools/make_hub.mjs hosts.local.json out/hub`.
2. The hub reads each shop's hours through the shop's action bridge (runtime ActionBridgeClient, read action get_shop_state, callerOrigins "*" because the data is public). Code: hubsrc/script.js readPeer. Verified headless: tools/hub_shot.py.
3. The solver (spike/planner.mjs) is exact (Held-Karp), matches brute force on 30 random cases, respects close and pickup deadline, reports waits, return leg and a reason per dropped errand. Tests: `node --test spike/planner.test.mjs` (7 pass).
4. The planner works with no LLM key. The chat assistant needs the visitor's own key; it has NOT been exercised with a real model in this repository.
5. The shops are demos with synthetic hours, written by us. Walking time is haversine x1.3 at 80 m/min.
6. save_plan is irreversible only in the sense that the visitor confirms; it stores a code in the tab and books nothing.
Not claimed: real businesses, real routing, measured demand.
