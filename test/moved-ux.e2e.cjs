// Optional browser check for #155. All requests are fixtures intercepted by Playwright:
// no account, scraper, production API, or external asset is contacted.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const site = path.resolve(__dirname, "..", process.env.SITE_DIR || "web/dist");
const out = process.env.ARTIFACT_DIR;
const original = process.env.BASELINE_SCREENSHOTS === "1";
const filter = { id: "f123", name: "Synthetic filter", createdAt: 1700000000000, filters: {
  selected: { city: ["Zürich"] }, query: "", range: "all", salary: "all", sort: "newest",
  hideOpened: false, hideOpenedCompanies: false,
} };
const saved = { id: "j123", at: 1700000000000, job: { title: "Synthetic Engineer", company: "Example",
  city: "Zürich", url: null, posted: null } };
const data = { "find-jobs-saved": JSON.stringify([saved]), "vc-directory-filters": JSON.stringify([filter]) };
const packed = Buffer.from(JSON.stringify(data)).toString("base64url");
const types = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };

async function scenario(browser, viewport, approve, migration = true) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block", timezoneId: "America/New_York" });
  const page = await context.newPage();
  const writes = [];
  if (!migration) await context.addInitScript((d) => { for (const [k,v] of Object.entries(d)) localStorage.setItem(k,v); }, data);
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== "http://localhost") return route.abort();
    const json = (data) => route.fulfill({ json: data });
    if (url.pathname === "/api/auth/config") return json({ clientId: "local-fixture" });
    if (url.pathname === "/api/auth/me") return json({ account: { id: "fixture", name: "Example", email: "example@invalid.test" } });
    if (url.pathname === "/api/sync") return json({ saved: null, filters: null, seen: {} });
    if (["/api/sync/saved", "/api/sync/filters"].includes(url.pathname)) {
      assert.equal(request.method(), "PUT");
      writes.push({ path: url.pathname, items: request.postDataJSON().items });
      return json({ ok: true });
    }
    if (url.pathname === "/api/resumes") return json({ resumes: [] });
    if (url.pathname.startsWith("/api/")) return json({ jobs: [] });
    const file = path.resolve(site, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
    if (!file.startsWith(site + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ path: file, contentType: types[path.extname(file)] || "application/octet-stream" });
  });
  try {
    await page.goto("http://localhost/" + (migration ? "#moved=" + packed : ""));
    if (migration) {
      const dialog = page.getByRole("dialog", { name: "Welcome back" });
      await dialog.waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (out) {
        fs.mkdirSync(out, { recursive: true });
        await page.screenshot({ path: path.join(out, `${original ? "before" : "after"}-${viewport.width}.png`) });
      }
      if (!original) {
        assert.deepEqual(writes, [], "no upload before the visitor decides");
        const check = dialog.getByRole("checkbox");
        assert.equal(await check.getAttribute("data-state"), "unchecked");
        if (approve) await check.click();
        await dialog.getByRole("button", { name: "Start browsing" }).click();
      } else {
        await dialog.getByRole("button", { name: "Start browsing" }).click();
      }
    }
    await page.getByRole("button", { name: "Account: example@invalid.test" }).waitFor();
    // The requests are local route callbacks. Wait for the two expected puts, if any.
    if (approve || !migration || original) {
      for (let i = 0; i < 50 && writes.length < 2; i++) await page.waitForTimeout(50);
      assert.deepEqual(writes.sort((a,b) => a.path.localeCompare(b.path)), [
        { path: "/api/sync/filters", items: [filter] },
        { path: "/api/sync/saved", items: [saved] },
      ]);
    } else {
      await page.waitForTimeout(700);
      assert.deepEqual(writes, []);
      assert.equal(await page.evaluate(() => localStorage.getItem("find-jobs-saved")), "[]");
      assert.equal(await page.evaluate(() => localStorage.getItem("vc-directory-filters")), "[]");
    }
    if (migration && !original) assert.equal(await page.evaluate(() => "accountImport" in JSON.parse(localStorage.getItem("find-jobs-moved"))), false);
    console.log(`${viewport.width}px ${migration ? approve ? "approve" : "decline" : "ordinary browser"}: ${writes.length} mocked writes`);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try {
    await scenario(browser, { width: 1366, height: 768 }, false);
    await scenario(browser, { width: 390, height: 844 }, true);
    if (!original) {
      await scenario(browser, { width: 360, height: 640 }, true);
      await scenario(browser, { width: 1366, height: 768 }, false, false);
    }
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
