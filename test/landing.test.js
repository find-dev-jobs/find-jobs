// The pages for search engines (scripts/landing.js): which pages exist, what each
// one's head and static body say, the script that hands the page's filter to the app,
// the sitemap, and the worker's redirect from old investor links.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { slugify, cityPath, landingPages, renderLanding, sitemapXml, LIST_LIMIT } = require("../scripts/landing");

const FIRMS = [
  { id: "sequoia-capital", name: "Sequoia Capital" },
  { id: "accel", name: "Accel" },
  { id: "quiet", name: "Quiet Ventures" },
];

const job = (n, over = {}) => ({
  job_id: "j" + n, title: `Engineer ${n}`, company: "Acme", city: "Seattle",
  url: `https://jobs.example.com/${n}`, posted: `2026-12-${String(10 + (n % 20)).padStart(2, "0")}T00:00:00Z`,
  firms: ["sequoia-capital"], ...over,
});

const JOBS = [
  job(1), job(2, { city: "Remote" }), job(3, { company: "Béta & Co", city: "San Francisco", firms: ["accel"] }),
  job(4, { company: "Globex", city: "Raleigh–Durham", firms: [] }),
];

const pages = () => landingPages({
  jobs: JOBS,
  firms: FIRMS,
  firmJobs: (id) => (id === "quiet" ? [] : JOBS.filter((j) => j.firms.includes(id))),
});

const SHELL = `<!doctype html><html><head>
  <title>Find Dev Jobs</title>
  <meta name="description" content="generic" />
  <link rel="canonical" href="https://find-dev-jobs.org/" />
  <meta property="og:title" content="x" /><meta property="og:description" content="x" /><meta property="og:url" content="x" />
  <meta name="twitter:title" content="x" /><meta name="twitter:description" content="x" />
  <meta name="robots" content="noindex" />
</head><body><main class="flex" id="main-content"></main></body></html>`;

test("slugs: accents, ampersands, dashes", () => {
  assert.equal(slugify("Béta & Co"), "beta-and-co");
  assert.equal(slugify("Raleigh–Durham"), "raleigh-durham");
  assert.equal(slugify("O’Reilly AI, Inc."), "oreilly-ai-inc");
  assert.equal(cityPath("Remote"), "remote-jobs");
  assert.equal(cityPath("Washington DC"), "jobs-in-washington-dc");
});

test("one page per city, company and investor, at flat paths", () => {
  const paths = pages().map((p) => p.path).sort();
  assert.deepEqual(paths, [
    "accel-portfolio-jobs", "jobs-at-acme", "jobs-at-beta-and-co", "jobs-at-globex",
    "jobs-in-raleigh-durham", "jobs-in-san-francisco", "jobs-in-seattle",
    "quiet-portfolio-jobs", "remote-jobs", "sequoia-capital-portfolio-jobs",
  ]);
  for (const p of paths) assert.ok(!p.includes("/"), p);
});

test("two company names with one slug get different paths, the same way every build", () => {
  const twice = landingPages({ jobs: [job(1, { company: "A.I. Labs" }), job(2, { company: "AI Labs" })], firms: [], firmJobs: () => null });
  const map = Object.fromEntries(twice.filter((p) => p.kind === "company").map((p) => [p.query.company, p.path]));
  assert.deepEqual(map, { "A.I. Labs": "jobs-at-a-i-labs", "AI Labs": "jobs-at-ai-labs" });
  const clash = landingPages({ jobs: [job(1, { company: "AI-Labs" }), job(2, { company: "AI Labs" })], firms: [], firmJobs: () => null });
  assert.deepEqual(clash.filter((p) => p.kind === "company").map((p) => p.path).sort(), ["jobs-at-ai-labs", "jobs-at-ai-labs-2"]);
});

test("a company page names its investors and links its city and investor pages", () => {
  const acme = pages().find((p) => p.path === "jobs-at-acme");
  assert.match(acme.description, /^2 open engineering roles at Acme, backed by Sequoia Capital\./);
  assert.deepEqual(acme.query, { company: "Acme" });
  const links = acme.related.flatMap((r) => r.links.map((l) => l.path));
  assert.deepEqual(links.sort(), ["jobs-in-seattle", "remote-jobs", "sequoia-capital-portfolio-jobs"]);
});

test("an investor with no roles gets a page that asks not to be indexed, and is left out of the sitemap", () => {
  const all = pages();
  const quiet = all.find((p) => p.path === "quiet-portfolio-jobs");
  assert.equal(quiet.noindex, true);
  assert.match(renderLanding(SHELL, quiet), /<meta name="robots" content="noindex" \/>/);
  const xml = sitemapXml(all, "2026-12-31T05:00:00Z");
  assert.ok(!xml.includes("quiet-portfolio-jobs"));
  assert.ok(xml.includes("<loc>https://find-dev-jobs.org/jobs-at-beta-and-co</loc><lastmod>2026-12-31</lastmod>"));
  assert.ok(xml.includes("<loc>https://find-dev-jobs.org/firms</loc>"));
  assert.ok(!/\.html</.test(xml), "no URL that redirects");
  // No other investor page links to one that is not indexed.
  for (const p of all) for (const r of p.related) assert.ok(!r.links.some((l) => l.path === "quiet-portfolio-jobs"), p.path);
});

test("the page's head: its own title, description and canonical; the shell's noindex dropped", () => {
  const html = renderLanding(SHELL, pages().find((p) => p.path === "jobs-at-beta-and-co"));
  assert.match(html, /<title>Béta &amp; Co jobs: software engineering roles — Find Dev Jobs<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/find-dev-jobs.org\/jobs-at-beta-and-co" \/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/find-dev-jobs.org\/jobs-at-beta-and-co" \/>/);
  assert.match(html, /<meta name="page-heading" content="Software engineering jobs at Béta &amp; Co" \/>/);
  assert.ok(!html.includes('content="generic"'));
  assert.ok(!html.includes('content="noindex"'));
});

test("the static body lists the newest roles, escaped, with outbound links marked nofollow", () => {
  const many = Array.from({ length: LIST_LIMIT + 5 }, (_, i) => job(i, { title: i === 7 ? "<Staff> Engineer" : `Engineer ${i}` }));
  Object.assign(many[10], { salary: "USD 150,000–200,000 / year", salaryMin: 150000, salaryMax: 200000 });
  Object.assign(many[11], { salary: "USD 1–2 / year", salaryMin: 1, salaryMax: 2 });
  const [page] = landingPages({ jobs: many, firms: [], firmJobs: () => null }).filter((p) => p.kind === "company");
  const html = renderLanding(SHELL, page);
  const body = html.slice(html.indexOf('<main class="flex" id="main-content">'));
  assert.equal((body.match(/rel="nofollow noopener"/g) || []).length, LIST_LIMIT);
  assert.ok(body.includes("&lt;Staff&gt; Engineer"));
  assert.ok(body.includes(`Showing the newest ${LIST_LIMIT} of ${LIST_LIMIT + 5}`));
  assert.ok(body.includes("USD 150,000–200,000 / year"));
  assert.ok(!body.includes("USD 1–2"));
  const first = body.match(/jobs\.example\.com\/(\d+)/)[1];
  const newest = many.slice().sort((a, b) => b.posted.localeCompare(a.posted))[0];
  assert.equal(`j${first}`, newest.job_id);
});

test("a name that looks like a replacement pattern or closes a script stays literal", () => {
  const [page] = landingPages({ jobs: [job(1, { company: "$& </script><b>" })], firms: [], firmJobs: () => null }).filter((p) => p.kind === "company");
  const html = renderLanding(SHELL, page);
  assert.ok(html.includes("<title>$&amp; &lt;/script&gt;&lt;b&gt; jobs"));
  assert.equal((html.match(/<\/script>/g) || []).length, 1, "only the preset script's own end tag");
});

function runPreset(html, href) {
  const script = html.match(/<script>(\(function\(\)\{var p=new URLSearchParams[\s\S]*?)<\/script>/)[1];
  const url = new URL(href);
  const location = { get search() { return url.search; }, get pathname() { return url.pathname; }, get hash() { return url.hash; } };
  const history = { replaceState: (_s, _t, to) => { const next = new URL(to, url); url.search = next.search; url.hash = next.hash; } };
  vm.runInNewContext(script, { location, history, URLSearchParams });
  return url.pathname + url.search + url.hash;
}

test("the page's filter goes into the query, beside anything the link had, and never over it", () => {
  const html = renderLanding(SHELL, pages().find((p) => p.path === "jobs-at-beta-and-co"));
  assert.equal(runPreset(html, "https://find-dev-jobs.org/jobs-at-beta-and-co"), "/jobs-at-beta-and-co?company=B%C3%A9ta+%26+Co");
  assert.equal(runPreset(html, "https://find-dev-jobs.org/jobs-at-beta-and-co?utm_source=li#x"), "/jobs-at-beta-and-co?utm_source=li&company=B%C3%A9ta+%26+Co#x");
  assert.equal(runPreset(html, "https://find-dev-jobs.org/jobs-at-beta-and-co?company=Other"), "/jobs-at-beta-and-co?company=Other");
});

test("old investor links go to the investor's page, keeping the rest of the query", async () => {
  const { firmPage } = await import("../deploy/pages-worker.mjs");
  assert.equal(firmPage(new URL("https://find-dev-jobs.org/firm.html?id=accel")), "https://find-dev-jobs.org/accel-portfolio-jobs");
  assert.equal(firmPage(new URL("https://find-dev-jobs.org/firm?id=accel&utm_source=x#top")), "https://find-dev-jobs.org/accel-portfolio-jobs?utm_source=x#top");
  assert.equal(firmPage(new URL("https://find-jobs-preview.pages.dev/firm.html?id=accel")), "https://find-jobs-preview.pages.dev/accel-portfolio-jobs");
  assert.equal(firmPage(new URL("https://find-dev-jobs.org/firm.html")), null);
  assert.equal(firmPage(new URL("https://find-dev-jobs.org/firm.html?id=../etc")), null);
  assert.equal(firmPage(new URL("https://find-dev-jobs.org/firms?id=accel")), null);

  const worker = (await import("../deploy/pages-worker.mjs")).default;
  const res = await worker.fetch(new Request("https://find-dev-jobs.org/firm.html?id=accel"), { ASSETS: { fetch: () => new Response("asset") } });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "https://find-dev-jobs.org/accel-portfolio-jobs");
});
