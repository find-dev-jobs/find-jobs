// Builds the deployable static site into dist/.
//
//   npm ci --prefix web && npm run build --prefix web   # the pages, into web/dist
//   node scripts/build.js
//
// The pages are the React build (web/dist, which also carries web/public: og.png,
// robots.txt, sitemap.xml, featured.json), copied in whole. Beside them, the three
// read endpoints dev-server.js answers dynamically become real files at the same
// relative paths, so the pages need no code change between local and hosted:
//
//   dist/api/results.json
//   dist/api/all-jobs.json
//   dist/api/in/all-jobs.json    (the India list, in.html)
//   dist/api/firm/<id>.json      (one per firm, including the unscrapeable ones)
//   dist/api/desc/<shard>.json   (job descriptions, a few per file; see shared/description.js)
//
// And for search engines, a page per city, company and investor (scripts/landing.js),
// with a sitemap.xml that lists them all.
//
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { BOARDS } = require("../scraper/boards");
const { resultsPayload, allJobsPayload, firmPayload } = require("../scraper/pipeline");
const { groupByShard } = require("../shared/description");
const { unpack, landingPages, renderLanding, sitemapXml } = require("./landing");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const RESULTS_FILE = path.join(ROOT, "data", "results.json");
const DESCRIPTIONS_FILE = path.join(ROOT, "data", "descriptions.json");

const PAGES_DIR = path.join(ROOT, "web", "dist");
const PAGES = ["index.html", "in.html", "firm.html", "firms.html", "about.html", "404.html"];

// Which paths Cloudflare Pages sends through dist/_worker.js. Exclusions win over "/*".
const ROUTES = {
  version: 1,
  include: ["/*"],
  exclude: ["/assets/*", "/api/desc/*", "/api/firm/*", "/api/in/*", "/api/all-jobs.json", "/api/results.json"],
};

// Content-hashed by Vite, so a file under assets/ never changes under the same URL.
const HEADERS = "/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n";

async function writeJson(rel, body) {
  const full = path.join(DIST, rel);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, JSON.stringify(body));
  return Buffer.byteLength(JSON.stringify(body));
}

async function main() {
  if (!fs.existsSync(RESULTS_FILE)) {
    console.error("No data/results.json — run `node scraper/scrape.js` first.");
    process.exit(1);
  }
  const data = JSON.parse(await fsp.readFile(RESULTS_FILE, "utf8"));

  const missingPages = PAGES.filter((p) => !fs.existsSync(path.join(PAGES_DIR, p)));
  if (missingPages.length) {
    console.error(`web/dist is missing ${missingPages.join(", ")} — run \`npm ci --prefix web && npm run build --prefix web\` first.`);
    process.exit(1);
  }

  await fsp.rm(DIST, { recursive: true, force: true });
  await fsp.mkdir(DIST, { recursive: true });

  // --- the pages ---
  await fsp.cp(PAGES_DIR, DIST, { recursive: true });

  // Tells GitHub Pages not to run the output through Jekyll, which would drop any
  // file or directory beginning with an underscore.
  await fsp.writeFile(path.join(DIST, ".nojekyll"), "");
  // Cloudflare Pages' cache rules; S3 gets the same from the deploy workflow.
  await fsp.writeFile(path.join(DIST, "_headers"), HEADERS);

  // The production Cloudflare Pages host's worker: same-origin account routes, and the
  // redirect from the old hosts to find-dev-jobs.org (deploy/pages-worker.mjs). Every
  // path reaches it, so an old host redirects its pages, robots.txt and sitemap too,
  // except the scripts and the job data, which are only ever fetched by a page
  // already open. Those are served straight from the assets: they make up nearly all
  // requests, and each one through the worker counts against its free daily quota.
  await fsp.copyFile(path.join(ROOT, 'deploy/pages-worker.mjs'), path.join(DIST, '_worker.js'));
  await writeJson('_routes.json', ROUTES);

  // --- data ---
  // Which jobs have a description, so the job lists can mark them (see pipeline.js).
  const described = fs.existsSync(DESCRIPTIONS_FILE)
    ? new Set(Object.keys(JSON.parse(await fsp.readFile(DESCRIPTIONS_FILE, "utf8"))))
    : null;
  let bytes = 0;
  bytes += await writeJson("api/results.json", resultsPayload(data));
  bytes += await writeJson("api/all-jobs.json", allJobsPayload(data, described));
  bytes += await writeJson("api/in/all-jobs.json", allJobsPayload(data, described, "IN"));

  let firmCount = 0;
  for (const id of Object.keys(BOARDS)) {
    const payload = firmPayload(data, id, described);
    if (!payload) continue;
    bytes += await writeJson(`api/firm/${id}.json`, payload);
    firmCount++;
  }

  // Optional: a results.json from before descriptions were kept still builds, and the
  // pane says there is no description rather than the build failing.
  let shardCount = 0;
  let descBytes = 0;
  if (fs.existsSync(DESCRIPTIONS_FILE)) {
    const shards = groupByShard(JSON.parse(await fsp.readFile(DESCRIPTIONS_FILE, "utf8")));
    for (const [k, body] of Object.entries(shards)) {
      descBytes += await writeJson(`api/desc/${k}.json`, body);
      shardCount++;
    }
  } else {
    console.warn("No data/descriptions.json — the description pane will have no text. Run `node scraper/scrape.js`.");
  }
  console.log(`descriptions: ${shardCount} shard files, ${(descBytes / 1048576).toFixed(2)} MB uncompressed`);

  // --- pages for search engines ---
  // Node requires the ES module directly (Node 22.12+): the investor list the pages use.
  const { VC_FIRMS } = require("../web/src/data.js");
  const shells = {};
  for (const name of ["index.html", "firm.html"]) shells[name] = await fsp.readFile(path.join(PAGES_DIR, name), "utf8");
  const landing = landingPages({
    jobs: unpack(allJobsPayload(data)),
    firms: VC_FIRMS,
    firmJobs: (id) => { const p = BOARDS[id] && firmPayload(data, id); return p ? p.jobs : null; },
  });
  for (const page of landing) await fsp.writeFile(path.join(DIST, page.path + ".html"), renderLanding(shells[page.shell], page));
  await fsp.writeFile(path.join(DIST, "sitemap.xml"), sitemapXml(landing, data.scrapedAt));
  const kinds = landing.reduce((m, p) => ((m[p.kind] = (m[p.kind] || 0) + 1), m), {});
  console.log(`search pages: ${kinds.city || 0} cities, ${kinds.company || 0} companies, ${kinds.firm || 0} investors; sitemap lists ${landing.filter((p) => !p.noindex).length + 4} URLs`);

  const jobs = allJobsPayload(data).jobs.length;
  const india = allJobsPayload(data, null, "IN").jobs.length;
  console.log(`dist/ built — the pages, ${firmCount} firm files, ${jobs} US roles, ${india} India roles`);
  console.log(`data: ${(bytes / 1048576).toFixed(2)} MB uncompressed (hosts serve it gzipped)`);
  console.log(`scrapedAt: ${data.scrapedAt}`);
}

main().catch((err) => {
  console.error("Build failed:", err.message);
  process.exit(1);
});
