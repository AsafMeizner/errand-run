"""A visitor's own errand at real coordinates (far from the demo area) plans without any agentic site."""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 1280, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:8090/"); pg.wait_for_selector(".stop", timeout=30000)
    for box in pg.query_selector_all("#errands input"):
        box.uncheck()
    pg.locator(".add summary", has_text="your own").click()
    for name, where in [("Return a library book", "51.5299, -0.1276"), ("Collect glasses", "51.5320, -0.1233")]:
        pg.fill("#own-name", name); pg.fill("#own-where", where); pg.fill("#own-from", "51.5285, -0.1250"); pg.click("#add-own")
        print(name, "->", pg.inner_text("#own-status"))
    pg.fill("#start-time", "10:00"); pg.click("#go")
    pg.wait_for_function("document.querySelector('#plan').innerText.includes('library')", timeout=20000)
    print(pg.inner_text("#plan").replace("\n", " | "))
    print("page errors:", errs)
