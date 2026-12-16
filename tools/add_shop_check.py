"""Cross-origin check: hub on localhost, shops on 127.0.0.1; add a shop that is not built into the hub.
Serve the built hub (hosts.local.json) on 8090, shops on 8091-8094 and the florist on 8095 first."""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:8090/")
    pg.wait_for_selector(".stop", timeout=30000)
    pg.click(".add summary")
    for addr in ["http://example.com/x", "http://127.0.0.1:8095/"]:
        pg.fill("#shop-url", addr)
        pg.click("#add-shop")
        pg.wait_for_function("!document.querySelector('#add-status').textContent.startsWith('Reading')", timeout=30000)
        print(addr, "->", pg.inner_text("#add-status"))
    pg.click("#go")
    pg.wait_for_function("document.querySelector('#plan').innerText.includes('Petal Florist')", timeout=30000)
    print(pg.inner_text("#plan").replace("\n", " | "))
    pg.screenshot(path="docs/screens/added-shop.png")
    print("page errors:", errs)
