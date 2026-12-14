# Errand Run: design (2026-12-07)

## User and problem
A neighbourhood resident with 3 to 6 small errands in one outing (pick up a repair, post a parcel, buy bread, collect a prescription). Each business has its own hours, closing times and pickup deadlines. Today the person opens several sites or calls, then guesses the order. Evidence it is a real pattern, not tool demand: about one fifth of trips are chained errands (BTS Transportation Statistics Annual Report 2015, ch. 2); 2001 NHTS: ~20% of home-to-work and ~30% of work-to-home travel has non-work stops (nhts.ornl.gov TripChaining.pdf). We do NOT claim measured demand for this tool. The value claim for judges is architectural: each business publishes its own agent network; a customer's agent composes them by URL, and the planner is computed, not model-guessed.

## Honest scope
- Peer sites (bakery, pharmacy counter, cobbler, post counter) are **built by us, labelled "demo peers"**, with synthetic hours and slots, in a real neighbourhood's coordinates (geography only). We never claim real businesses.
- Travel time = walking, haversine x 1.3 / 80 m per minute. No GTFS, no RAPTOR (cut: unproven and not needed to show the idea).

## Architecture (follows the spec)
- 1 hub site `errand-run` (the visitor's planner) + 4 peer sites, each its own origin on Cloudflare Pages, each with: network HOCON + resolved `.network.json`, `agent-manifest.json` with CORS, `links.json`, browser runtime copied from the agentify-website skill, BYOK settings UI.
- Hub network: front_man `errand_planner` with tools = the 4 peer network URLs (linking `nsdeploy-link/v1`, `allowed_peers` closed list, consent card per peer) plus a page-local action `plan_route` (below).
- Each peer exposes read action `get_hours_and_slots` (via its bridge, `callerOrigins` = hub origin) and a write action `hold_item` (visitor confirms) returning a hold code held in page memory.
- Flow: visitor lists errands in plain words, BYO LLM asks each peer agent for today's window and pickup cutoff, calls `plan_route` with the windows, shows the ordered route on a map-less timeline, then asks to hold items at stops that allow it.

## Engine (computed, not prompted)
`spike/planner.mjs`: Held-Karp DP over subsets with time windows and waiting. Maximises the number of stops done, ties by earliest finish; returns the dropped stops when the set is infeasible, plus a reason per dropped stop (closes before earliest arrival, or window passed). Tests: ordering optimal vs brute force, window feasibility, infeasible explanation.
Spike result (node, seeded random stops, 540 min start): 4 stops 0.4 ms, 8 stops 2.3 ms, 10 stops 8.6 ms, 12 stops 15.2 ms. Cap at 10 stops in the UI. Fine in a browser.

## Risks
1. Hosting 5 origins: one owner request (Cloudflare Pages, 5 projects) or a single account token.
2. Runtime/bridge wiring unverified: first build step is the peer + hub pair with check_partner.mjs from the skill.
3. Graded on Design: use ui-kit, real screens (timeline, consent cards, hold receipts), no ambient motion.

## Build order
1. peers x4 from the pizza example template (data differs), 2. planner action + tests, 3. hub UI, 4. check_partner + run with scripted model, 5. host, 6. <2 min video by owner? (rules: entrant explains) , 7. review panel.
