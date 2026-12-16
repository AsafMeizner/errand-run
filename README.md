# Errand Run

An open agentic website (Open Agentic Web Challenge). You tick the errands you need to do; Errand Run reads each shop's **own** agentic site for its opening hours and pickup deadline, then an exact solver picks the order that gets the most done and says why anything is left out.

**Live:** https://asafmeizner.github.io/errand-run/ (GitHub Pages serves `docs/`; the hub is at the root and each demo shop at `/shops/<id>/`, so on this host all five sites share one origin. The code treats them as separate sites: they are built apart and talk only through the bridge, and the local run below serves them on five origins.)

## What is built
- **Five agentic websites on five origins.** Four demo shops (bakery, pharmacy, cobbler, post counter) and the hub. Each has an agent-network file (`*.hocon` and the resolved `*.network.json`), `agent-manifest.json`, the browser runtime from the spec's `agentify-website` skill, and a BYOK chat. The shops are **demos with synthetic hours, not real businesses**; map coordinates are used only so that walking times are plausible.
- **Linking by URL.** The hub's network lists the four shop networks as partner tools (`link_labels`, closed `allowed_peers`); the runtime asks the visitor before calling any.
- **Deterministic path, no key needed.** The hub page opens each shop's action bridge (`ActionBridgeClient` from the runtime), executes the shop's read action `get_shop_state` and passes the structured result straight to the solver. A language model never relays hours.
- **The engine** (`spike/planner.mjs`): Held-Karp dynamic programming over subsets with opening windows, pickup deadlines (service must finish by min(close, deadline)), waiting, and a reason for every dropped errand. Maximises errands done, ties by earliest return home; up to 12 stops (UI caps at 10). 12 stops solve in about 15 ms in Node.
- **Chat assistant** (your own LLM key): drives the same actions `get_errand_state`, `plan_route` and `save_plan` (irreversible: the browser asks first; it saves in the tab and books nothing).

## Use it for real errands today
Open "Add your own errand": type the place's opening hours and paste its coordinates from a map app. Nothing is sent anywhere.

## Try it with real places

Open **Find real places near you**, give a start point, pick a kind of place and a day. The page asks OpenStreetMap for named places within about 900 m (the public Overpass server, or OpenStreetMap's Nominatim search when Overpass is busy, which it often is) and offers only those whose recorded `opening_hours` it can read with certainty and that are still open after you leave. Add a few and plan them with the same solver.

Measured on real data (10 pharmacies within 700 m of 51.5246, -0.1340 in London, fetched 16 Dec 2026, stored in `tools/fixtures/`): for a Saturday 15:00 departure, 3 can be planned, 1 has already closed (Grafton Pharmacy, 14:00), 1 has hours recorded as `Mo-Fr 09:00-07:00` and is refused, and 5 have no hours recorded at all. That is one small sample, not a coverage claim. Reproduce with `node --test tools/osm_test.mjs` and `python3 tools/osm_check.py`.

Leave at 16:40 instead and add all three: the branch that closes at 17:00 is left out, with the reason (`docs/screens/real-places-dropped.png`). Public holidays are planned only from an explicit `PH` rule, and only when you choose "A public holiday"; the page has no holiday calendar.

Hours are volunteer data (c) OpenStreetMap contributors, ODbL. These places run no agentic site: the agentic-site path (a shop publishing its own hours) stays the primary one, and this is the fallback for shops that have not joined.

## Claim your shop: from a map listing to an agentic site

This is why the spec matters for real shops. Every place found on OpenStreetMap has a link **Is this your shop? Get its agentic site**. It builds a zip in the browser: a static folder with the spec's action bridge, a `get_shop_state` read, and one file to edit (`bridge/shop-data.js`, hours in OpenStreetMap's own format). Upload the folder anywhere, paste its address into Errand Run, and the planner reads the shop's hours from the shop instead of from the map. When the owner edits the file, the next plan uses the new hours. A generated site says it is an unconfirmed draft until its publisher says otherwise.

`python3 tools/claim_check.py` does the whole loop in Chromium: download the site for Grafton Pharmacy (from the recorded response), serve it on another origin, add it (hub reads 09:00-14:00), change Saturday closing in the one file, plan again (hub reads 09:00-12:30). No shop has published one yet, and the generated site has the bridge only, no chat assistant.

![Real places with the claim link](docs/screens/claim-shop-phone.png)

## Publish your shop
Write `peers/<id>.json` (copy `peers/florist.json`: name, errand, coordinates, opening and closing time, pickup deadline, minutes at the counter), run `node tools/make_peer.mjs peers/<id>.json out/<id>` and put the folder on any https static host that sends CORS headers. Then paste its address into "Add a shop by its web address" on the hub. The hub reads it through the action bridge; it is not on any built-in list. The chat assistant can plan an added shop, but only the four listed shops are linked partner agents it can ask questions.

## Run it locally
```
node tools/make_peer.mjs peers/bakery.json out/bakery      # and pharmacy, cobbler, post
node tools/make_hub.mjs hosts.local.json out/hub
node <skill>/scripts/serve_site.mjs out/bakery --port 8091 --open-as 127.0.0.1   # 8092 pharmacy, 8093 cobbler, 8094 post
node <skill>/scripts/serve_site.mjs out/hub --port 8090 --open-as localhost
```
Set `SKILL_DIR` to that folder for the two build tools. `<skill>` is `skills/agentify-website` of github.com/cognizant-ai-labs/agentic-web. Open http://localhost:8090/. For hosting, write a `hosts.json` with https origins and rebuild.

## Tests
- `node --test spike/planner.test.mjs`: the solver against brute force on 30 random cases, closing/deadline semantics, waiting, drop reasons.
- `python3 tools/hub_shot.py`: headless Chromium against the local servers: reads four shops across origins, plans, checks a late start drops the post counter with a reason, writes screenshots.

## Honest limits
The demo shops' hours are synthetic, and OpenStreetMap hours are volunteer data that can be wrong; walking time is straight-line x1.3 at 80 m/min, not routing; the plan is saved only in the tab; no shop is booked.
