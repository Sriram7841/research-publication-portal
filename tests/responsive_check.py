"""Mobile/desktop responsiveness check: screenshots + horizontal-overflow detection.
Usage: python3 tests/responsive_check.py http://localhost:3000 admin@email password"""
import json, os, sys
from playwright.sync_api import sync_playwright

base, email, pw = sys.argv[1], sys.argv[2], sys.argv[3]
out = os.path.join(os.path.dirname(__file__), "output", "screens")
os.makedirs(out, exist_ok=True)
PUBLIC = ["/", "/publications", "/papers/deep-learning-waste-detection", "/departments", "/archives"]
ADMIN = ["/admin", "/admin/upload", "/admin/uploads", "/admin/duplicates", "/admin/publications", "/admin/exports", "/admin/reports"]
results = []
with sync_playwright() as p:
    try:
        browser = p.chromium.launch()
    except Exception:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for label, vw, vh in [("mobile", 390, 844), ("desktop", 1366, 900)]:
        ctx = browser.new_context(viewport={"width": vw, "height": vh})
        page = ctx.new_page()
        page.goto(base + "/admin/login")
        page.fill("#email", email); page.fill("#password", pw); page.click("button[type=submit]")
        page.wait_for_url(base + "/admin")
        for path in PUBLIC + ADMIN:
            page.goto(base + path, wait_until="networkidle")
            sw = page.evaluate("document.documentElement.scrollWidth")
            # wide data tables scroll inside their own container; the page itself must not
            ok = sw <= vw + 1
            name = f"{label}{path.replace('/', '_') or '_home'}.png"
            page.screenshot(path=os.path.join(out, name), full_page=True)
            results.append({"viewport": label, "path": path, "scrollWidth": sw, "noHorizontalOverflow": ok})
        if label == "mobile":
            page.goto(base + "/")
            page.click("button[aria-label='Open menu']")
            results.append({"viewport": label, "path": "/ (mobile menu opens)", "noHorizontalOverflow": page.is_visible("text=Archives")})
            page.screenshot(path=os.path.join(out, "mobile_menu_open.png"))
        ctx.close()
    browser.close()
json.dump(results, open(os.path.join(os.path.dirname(__file__), "output", "responsive-results.json"), "w"), indent=1)
bad = [r for r in results if not r["noHorizontalOverflow"]]
for r in results: print(("OK  " if r["noHorizontalOverflow"] else "FAIL"), r["viewport"], r["path"], r.get("scrollWidth", ""))
sys.exit(1 if bad else 0)
