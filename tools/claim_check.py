"""End to end, in a real browser: take a real OpenStreetMap pharmacy (recorded response), download its generated
agentic site, serve the unzipped folder on a DIFFERENT origin, add that address to the hub. The hub reads the hours
back through the spec's action bridge. Then edit the one data file and plan again."""
import functools, http.server, pathlib, tempfile, threading, zipfile
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript"}
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header("Cache-Control", "no-store"); super().end_headers()
def serve(d):
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=str(d)))
    threading.Thread(target=s.serve_forever, daemon=True).start(); return s
tmp = pathlib.Path(tempfile.mkdtemp()); site = tmp / "site"; site.mkdir()
hub, shop = serve(root / "docs"), serve(site)
body = (root / "tools/fixtures/osm-pharmacies-london.json").read_text()
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 390, "height": 1000})
    pg.clock.set_fixed_time("2026-12-19T10:00:00")  # a Saturday morning
    pg.route("**/api/interpreter", lambda r: r.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=body))
    pg.goto(f"http://localhost:{hub.server_port}/"); pg.wait_for_timeout(2500)
    pg.locator("#osm summary").click()
    pg.fill("#start-time", "10:00"); pg.fill("#osm-from", "51.5246, -0.1340"); pg.select_option("#osm-day", "5"); pg.click("#osm-search")
    row = pg.locator(".osm-results li", has_text="Grafton"); row.wait_for(timeout=10000)
    pg.locator("#osm").screenshot(path="/tmp/claim-phone.png")
    with pg.expect_download() as d: row.locator(".claim").click()
    z = tmp / "site.zip"; d.value.save_as(z)
    with zipfile.ZipFile(z) as f:
        assert f.testzip() is None; names = f.namelist(); f.extractall(site)
    print(f"1. downloaded Grafton Pharmacy's site: {len(names)} files, zip verifies")
    pg.locator("summary", has_text="web address").click()
    pg.fill("#shop-url", f"http://127.0.0.1:{shop.server_port}/"); pg.click("#add-shop")
    pg.wait_for_function("!/^(|Reading.*)$/.test(document.querySelector('#add-status').textContent)", timeout=30000)
    print("2. hub added the shop from a different origin:", pg.inner_text("#add-status"))
    label = pg.locator("#errands label", has_text="Grafton")
    print("3. read through the action bridge:", label.inner_text().replace("\n", " | "))
    assert "09:00-14:00" in label.inner_text() and "not confirmed by the shop" in label.inner_text()
    f = site / "bridge/shop-data.js"
    f.write_text(f.read_text().replace("Sa 09:00-14:00", "Sa 09:00-12:30"))
    for box in pg.query_selector_all("#errands input:checked"):
        if "Grafton" not in box.evaluate("e=>e.parentElement.innerText"): box.uncheck()
    pg.click("#go"); pg.wait_for_timeout(5000)
    t = label.inner_text().replace("\n", " | ")
    print("4. Saturday closing changed to 12:30 in that one file; hub on the next plan reads:", t)
    assert "09:00-12:30" in t
    # Still Saturday by the clock, but the plan is for Wednesday: the weekday hours must be used.
    pg.select_option("#osm-day", "2"); pg.click("#go"); pg.wait_for_timeout(5000)
    t = label.inner_text().replace("\n", " | ")
    print("5. same Saturday clock, planning for Wednesday:", t)
    assert "08:00-19:00" in t
hub.shutdown(); shop.shutdown()
