# Claims and evidence (Errand Run)
1. Five agentic websites on five origins build with the spec's build_network.mjs with 0 errors: `node tools/make_peer.mjs peers/<id>.json out/<id>`, `node tools/make_hub.mjs hosts.local.json out/hub`.
2. The hub reads each shop's hours through the shop's action bridge (runtime ActionBridgeClient, read action get_shop_state, callerOrigins "*" because the data is public). Code: hubsrc/script.js readPeer. Verified headless: tools/hub_shot.py.
3. The solver (spike/planner.mjs) is exact (Held-Karp), matches brute force on 30 random cases, respects close and pickup deadline, reports waits, return leg and a reason per dropped errand. Tests: `node --test spike/planner.test.mjs` (7 pass).
4. The planner works with no LLM key. The chat assistant needs the visitor's own key; it was exercised on the live site on 2026-12-15 with gemini-3.1-flash-lite (tools/chat_check.py): it called plan_route and reported the solver route (post, pharmacy, bakery, cobbler; home 13:09), and answered an item and price question through the linked Corner Bakery network. One model, two prompts; not a reliability measure.
5. The shops are demos with synthetic hours, written by us. Walking time is haversine x1.3 at 80 m/min.
6. save_plan is irreversible only in the sense that the visitor confirms; it stores a code in the tab and books nothing.
Not claimed: real businesses, real routing, measured demand.
7. Live at https://asafmeizner.github.io/errand-run/ (all five sites on one origin there). On 2026-12-15 headless Chromium on desktop and phone read all four shops live, planned 4 of 4 at 09:00 and 3 of 4 at 12:40 with no console errors. The "tight morning" button (12:00) shows list order finishing 3 of 4 against the solver's 4 of 4 (checked locally). That example, on demo data written by us, now runs on first load and is labelled as an example.
Problem evidence (chained errands exist; not measured demand for this tool): https://www.bts.gov/archive/publications/transportation_statistics_annual_report/2015/chapter2 and https://nhts.ornl.gov/assets/2001/download/TripChaining.pdf
8. A visitor can add any agentic site that shares get_shop_state by its address; the hub reads it through the bridge (hubsrc/script.js addShop). Verified across origins: hub on localhost, a florist that is not built into the hub on 127.0.0.1:8095, five errands planned (tools/add_shop_check.py, output in docs/test-output.txt, screenshot docs/screens/added-shop.png). The florist is also our demo. Added shops can be planned but are not linked partner agents.
9. Test outputs are in docs/test-output.txt. The live GitHub Pages host is one origin; cross-origin behaviour is shown only by the local run.
10. Without any agentic site, a visitor can type their own errand with real opening hours and coordinates from a map app; the same solver plans it (tools/own_check.py, output in docs/test-output.txt). It stays in the tab. Walking time is still a straight-line estimate.
11. The solver breaks ties by earliest return home (tested against brute force); the list-order comparison can therefore not get home sooner with the same number of errands.

## Real places (added 2026-12-16)
- "Find real places near you" plans named OpenStreetMap places from their recorded opening_hours. Code: hubsrc/osm.mjs, hubsrc/script.js (wireOsm). Proof: tools/osm_test.mjs (8 tests on a strict parser, the fallback and a recorded real response), tools/osm_check.py (browser run, desktop and phone, Overpass answered from the recorded response).
- Not claimed: that OSM hours are correct, that coverage is good, or that the parser reads all of the opening_hours syntax (it refuses what it does not understand). The browser check replays recorded data. One live run (2026-12-16) is logged in docs/test-output.txt: Overpass timed out and the Nominatim fallback returned real places; public servers can fail.

## Claim your shop (added 2026-12-16)
- A visitor can download a static site for a found OpenStreetMap place that Errand Run reads through the spec's action bridge. Code: hubsrc/claim.mjs. Proof: tools/claim_check.py (Chromium, two origins, includes a re-read after editing the data file), output in docs/test-output.txt.
- Not claimed: that any real shop uses it, that ownership is verified, or that the generated site has a chat assistant.
