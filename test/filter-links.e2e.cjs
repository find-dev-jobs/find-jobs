// Local actual-UI check: Select all must survive reload, a copied URL, and the
// older packed-filter link. All requests are intercepted with synthetic data.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const site = path.resolve(__dirname, "..", process.env.SITE_DIR || "web/dist");
const COUNT = 250;
const cities = Array.from({ length: COUNT }, (_, i) => "Fixture City " + String(i).padStart(3, "0"));
const jobs = cities.map((city, i) => ({ job_id: "job_" + i, title: "Software Engineer",
  company: "Example " + i, city, remote: false, roles: ["backend"], seniority: "senior",
  source: "ats", ats: "Greenhouse", salary: "$150k", salaryMin: 150000,
  posted: new Date(Date.now() - i * 60000).toISOString(), url: "https://example.invalid/job", described: false }));
const types = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };

async function fixturePage(browser) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: "block",
    timezoneId: "America/New_York" });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost") return route.abort();
    if (url.pathname === "/api/all-jobs.json") return route.fulfill({ json: { jobs } });
    if (url.pathname === "/api/auth/config") return route.fulfill({ json: { clientId: null } });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { account: null } });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, body: "" });
    const file = path.resolve(site, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
    if (!file.startsWith(site + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ path: file, contentType: types[path.extname(file)] || "application/octet-stream" });
  });
  return { context, page: await context.newPage() };
}

async function assertAll(page) {
  await page.waitForFunction((count) => new URL(location.href).searchParams.getAll("city").length === count, COUNT);
  const selected = new URL(page.url()).searchParams.getAll("city");
  assert.deepEqual([...selected].sort(), [...cities].sort());
  await page.waitForFunction((count) => document.querySelector("#sum-city")?.getAttribute("data-summary")?.includes("(" + count + ")"), COUNT);
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try {
    const first = await fixturePage(browser);
    await first.page.goto("http://localhost/");
    await first.page.locator("#sum-city").click();
    await first.page.getByRole("button", { name: "Select all " + COUNT, exact: true }).click();
    await assertAll(first.page);
    const shared = first.page.url();
    await first.page.reload();
    await assertAll(first.page);
    await first.context.close();

    const copy = await fixturePage(browser);
    await copy.page.goto(shared);
    await assertAll(copy.page);
    await copy.context.close();

    const { encode } = await import("../web/src/lib/presets.js");
    const packed = await fixturePage(browser);
    await packed.page.goto("http://localhost/?f=" + encode({ selected: { city: cities },
      query: "", range: "all", salary: "all", sort: "newest", hideOpened: false, hideOpenedCompanies: false }));
    await assertAll(packed.page);
    await packed.context.close();
    console.log("Select all 250 locations, reload, copied URL, and packed URL preserved every value");
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
