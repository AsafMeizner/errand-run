# Errand Run

An open agentic website (Open Agentic Web Challenge). You tick the errands you need to do; Errand Run reads each shop's **own** agentic site for its opening hours and pickup deadline, then an exact solver picks the order that gets the most done and says why anything is left out.

**Live:** https://asafmeizner.github.io/errand-run/ (GitHub Pages serves `docs/`; the hub is at the root and each demo shop at `/shops/<id>/`, so on this host all five sites share one origin. The code treats them as separate sites: they are built apart and talk only through the bridge, and the local run below serves them on five origins.)

## What is built
- **Five agentic websites on five origins.** Four demo shops (bakery, pharmacy, cobbler, post counter) and the hub. Each has an agent-network file (`*.hocon` and the resolved `*.network.json`), `agent-manifest.json`, the browser runtime from the spec's `agentify-website` skill, and a BYOK chat. The shops are **demos with synthetic hours, not real businesses**; map coordinates are used only so that walking times are plausible.
- **Linking by URL.** The hub's network lists the four shop networks as partner tools (`link_labels`, closed `allowed_peers`); the runtime asks the visitor before calling any.
- **Deterministic path, no key needed.** The hub page opens each shop's action bridge (`ActionBridgeClient` from the runtime), executes the shop's read action `get_shop_state` and passes the structured result straight to the solver. A language model never relays hours.
- **The engine** (`spike/planner.mjs`): Held-Karp dynamic programming over subsets with opening windows, pickup deadlines (service must finish by min(close, deadline)), waiting, and a reason for every dropped errand. Maximises errands done, ties by earliest finish; up to 12 stops (UI caps at 10). 12 stops solve in about 15 ms in Node.
- **Chat assistant** (your own LLM key): drives the same actions `get_errand_state`, `plan_route` and `save_plan` (irreversible: the browser asks first; it saves in the tab and books nothing).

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
Hours are synthetic; walking time is straight-line x1.3 at 80 m/min, not routing; the plan is saved only in the tab; no shop is booked.
