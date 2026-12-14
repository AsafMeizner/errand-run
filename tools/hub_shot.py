from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    for name, vp in [("desk", {"width": 1280, "height": 900}), ("phone", {"width": 390, "height": 844})]:
        pg = b.new_page(viewport=vp)
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://localhost:8090/")
        pg.wait_for_function("document.querySelectorAll('#errands input:not([disabled])').length==4", timeout=20000)
        for i in pg.query_selector_all("#errands input"):
            i.check()
        pg.click("#go")
        pg.wait_for_selector(".stop", timeout=20000)
        pg.screenshot(path=f"out/hub-{name}.png", full_page=True)
        print(name, errs[:5], pg.inner_text("#plan")[:300].replace("\n", " | "))
        pg.fill("#start-time", "12:40")
        pg.click("#go")
        pg.wait_for_function("document.querySelector('.dropped')", timeout=20000)
        print("late:", pg.inner_text("#plan")[:700].replace("\n", " | "))
        pg.screenshot(path=f"out/hub-{name}-late.png", full_page=True)
