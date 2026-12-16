"""Browser check: search real recorded OpenStreetMap data, add two places, plan them.
Overpass is answered from tools/fixtures (fetched 2026-12-16), so the run is repeatable offline."""
import functools, http.server, json, pathlib, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=str(root / "docs")))
threading.Thread(target=srv.serve_forever, daemon=True).start()
body = (root / "tools/fixtures/osm-pharmacies-london.json").read_text()
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    for label, vp in [("desktop", {"width": 1280, "height": 1000}), ("phone", {"width": 390, "height": 900})]:
        pg = b.new_page(viewport=vp)
        pg.route("**/api/interpreter", lambda r: r.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=body))
        pg.goto(f"http://127.0.0.1:{srv.server_port}/"); pg.wait_for_timeout(2500)
        for box in pg.query_selector_all("#errands input:checked"): box.uncheck()
        pg.locator("#osm summary").click()
        pg.fill("#start-time", "15:00"); pg.fill("#osm-from", "51.5246, -0.1340"); pg.select_option("#osm-day", "5"); pg.click("#osm-search")
        pg.wait_for_selector(".osm-results li", timeout=10000)
        print(label, "|", pg.inner_text("#osm-status"))
        pg.locator("#osm").screenshot(path=f"/tmp/osm-{label}.png")
        for i in range(2): pg.locator(".osm-results button").nth(i).click()
        for box in pg.query_selector_all("#errands input"):
            if box.is_enabled() and "Boots" not in box.evaluate("e=>e.parentElement.innerText"): box.uncheck()
        pg.click("#go"); pg.wait_for_timeout(1500)
        print(label, "|", pg.inner_text("#plan").replace("\n", " | "))
        # Same real places, leaving 16:40: the branch that closes at 17:00 no longer fits, and the page says why.
        for box in pg.query_selector_all("#errands input:checked"): box.uncheck()
        pg.fill("#start-time", "16:40"); pg.click("#osm-search"); pg.wait_for_timeout(800)
        pg.locator(".osm-results button").nth(2).click()
        for box in pg.query_selector_all("#errands input"):
            if box.is_enabled() and "Boots" in box.evaluate("e=>e.parentElement.innerText"): box.check()
        pg.click("#go"); pg.wait_for_selector(".dropped", timeout=10000)
        print(label, "| 16:40 |", pg.inner_text("#plan").replace("\n", " | "))
        pg.locator("#plan").screenshot(path=f"/tmp/osm-drop-{label}.png")
        print(label, "| sideways overflow:", pg.evaluate("document.documentElement.scrollWidth - innerWidth"))
        pg.close()
srv.shutdown()
