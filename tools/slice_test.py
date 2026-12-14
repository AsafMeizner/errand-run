from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b=p.chromium.launch(args=["--no-sandbox"]);pg=b.new_page()
    pg.on("console",lambda m:print("console:",m.text))
    pg.goto("http://localhost:8090/")
    pg.fill("#peers","http://127.0.0.1:8091\nhttp://127.0.0.1:8092\nhttp://127.0.0.1:8093\nhttp://127.0.0.1:8094")
    pg.click("#go");pg.wait_for_function("window.__result||window.__err",timeout=30000)
    r=pg.evaluate("window.__result||window.__err");print(r if isinstance(r,str) else (r["result"]["order"],r["result"]["dropped"],[(t["id"],round(t["arrive"]),round(t["wait"])) for t in r["result"]["timeline"]]))
    pg.screenshot(path="out/slice.png")
