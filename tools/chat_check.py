"""Drive the live chat with a real model. Key from env, never printed or stored in the repo.
usage: python3 tools/chat_check.py [url]"""
import os, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "https://asafmeizner.github.io/errand-run/"
KEY = os.environ["GEMINI_API_KEY"]
proxy = {"server": os.environ["HTTPS_PROXY"]} if os.environ.get("HTTPS_PROXY") else None

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"], proxy=proxy)
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(URL)
    pg.wait_for_selector("#ns-key", state="attached", timeout=30000)
    pg.evaluate("document.querySelectorAll('#agent-app details').forEach(d=>d.open=true)")
    pg.fill("#ns-router", "https://generativelanguage.googleapis.com/v1beta/openai")
    pg.fill("#ns-model", "gemini-3.1-flash-lite")
    pg.fill("#ns-key", KEY)
    pg.get_by_role("button", name="Save and start").click()
    pg.wait_for_timeout(2000)

    def ask(text, seconds=150):
        pg.fill("#ns-input", text)
        pg.press("#ns-input", "Enter")
        last, same = "", 0
        for _ in range(seconds):
            pg.wait_for_timeout(1000)
            for label in ("Allow", "Yes, ask", "Ask"):
                btn = pg.locator("#ns-msgs .ns-consent button", has_text=label)
                if btn.count() and btn.first.is_enabled():
                    print("consent card:", pg.locator("#ns-msgs .ns-consent").last.inner_text()[:200].replace("\n", " | "))
                    btn.first.click()
                    break
            now = pg.inner_text("#ns-msgs")
            same = same + 1 if now == last else 0
            last = now
            if same >= 6 and "…" not in now.strip().split("\n")[-1]:
                break
        print("=== " + text)
        print(last[-700:].replace("\n", " | "))

    ask("I need the bakery, pharmacy, cobbler and post counter. I leave at 12:00. What order, and what gets left out?")
    pg.screenshot(path="/tmp/chat1.png")
    ask("Ask the bakery what items it sells.", 80)
    pg.screenshot(path="/tmp/chat2.png")
    print("errors", errs[:5])
