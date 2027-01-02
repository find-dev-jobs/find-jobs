// Pages for search engines: one per city, company and investor, written by build.js.
//
//   /jobs-in-san-francisco      a city's roles            (index.html, ?city=…)
//   /remote-jobs                remote roles              (index.html, ?city=Remote)
//   /jobs-at-stripe             one company's roles       (index.html, ?company=…)
//   /sequoia-capital-portfolio-jobs   one investor's roles  (firm.html, ?id=…)
//
// Each is a copy of an existing page with its own title, description and canonical
// URL, and, inside <main>, a plain list of the newest roles with links to related
// pages. That list is what a crawler reads without running the page script; for a
// person the app replaces it as soon as it starts. A small inline script gives the app
// the page's filter by putting it in the query string, the way a shared link would, so
// the app needs no code of its own for these pages beyond the heading.
//
// Flat paths, not /company/stripe: every link and fetch in the app is relative
// (vite base "./"), and would break one directory down.

const SITE = "https://find-dev-jobs.org";
const LIST_LIMIT = 50; // roles written into a page; the app shows the rest
const RELATED_LIMIT = 40; // related companies linked from a city or investor page

function slugify(s) {
  return String(s)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const cityPath = (city) => (city === "Remote" ? "remote-jobs" : "jobs-in-" + slugify(city));
const firmPath = (id) => id + "-portfolio-jobs";

const byNewest = (a, b) => String(b.posted || "").localeCompare(String(a.posted || ""));
const plural = (n, one, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The packed all-jobs payload back to one object per role, with its company name. */
function unpack(payload) {
  return payload.jobs.map((j) => ({ ...j, company: payload.companies[j.c].n }));
}

/** Counts of `key(job)` over jobs, most first, then by name. */
function tally(jobs, key) {
  const m = new Map();
  for (const j of jobs) for (const k of [].concat(key(j) || [])) m.set(k, (m.get(k) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

/**
 * Every page to write. `jobs`: the US roles, unpacked. `firms`: VC_FIRMS.
 * `firmJobs(id)`: that investor's US roles, or null when it has no data.
 */
function landingPages({ jobs, firms, firmJobs }) {
  const firmName = new Map(firms.map((f) => [f.id, f.name]));

  // Company paths first: city and investor pages link to them. Sorted, so a name
  // collision always gives the same company the plain path.
  const companyPath = new Map();
  const taken = new Set();
  for (const name of [...new Set(jobs.map((j) => j.company))].sort()) {
    const base = slugify(name);
    if (!base) continue;
    let p = "jobs-at-" + base;
    for (let n = 2; taken.has(p); n++) p = `jobs-at-${base}-${n}`;
    taken.add(p);
    companyPath.set(name, p);
  }

  const firmPages = firms.map((f) => ({ firm: f, jobs: (firmJobs(f.id) || []).slice().sort(byNewest) }));
  const firmLinks = firmPages.filter((f) => f.jobs.length).map((f) => ({ path: firmPath(f.firm.id), label: f.firm.name }));
  const cities = tally(jobs, (j) => j.city);
  const cityLinks = cities.map(([c]) => ({ path: cityPath(c), label: c === "Remote" ? "Remote" : c }));
  const companyLink = (name) => (companyPath.has(name) ? { path: companyPath.get(name), label: name } : null);

  const pages = [];

  for (const [city, count] of cities) {
    const list = jobs.filter((j) => j.city === city).sort(byNewest);
    const companies = tally(list, (j) => j.company);
    const where = city === "Remote" ? "remote" : `in ${city}`;
    const h1 = city === "Remote" ? "Remote software engineering jobs at VC-backed startups" : `Software engineering jobs in ${city} at VC-backed startups`;
    pages.push({
      kind: "city",
      path: cityPath(city),
      shell: "index.html",
      query: { city },
      title: city === "Remote" ? "Remote engineering jobs at VC-backed startups — Find Dev Jobs" : `Startup engineering jobs in ${city} — Find Dev Jobs`,
      description: `${plural(count, "open engineering role")} ${where} at ${plural(companies.length, "VC-backed company", "VC-backed companies")}, gathered from company career pages and updated twice a day.`,
      h1,
      intro: `${plural(count, "open engineering role")} ${where} at ${plural(companies.length, "company", "companies")} backed by venture capital. The list is gathered from each company's own job board and updated twice a day.`,
      jobs: list,
      related: [
        { heading: `Companies hiring ${where}`, links: companies.slice(0, RELATED_LIMIT).map(([c]) => companyLink(c)).filter(Boolean) },
        { heading: "Other locations", links: cityLinks.filter((l) => l.path !== cityPath(city)) },
      ],
    });
  }

  for (const [name, path] of companyPath) {
    const list = jobs.filter((j) => j.company === name).sort(byNewest);
    const backers = tally(list, (j) => j.firms).map(([id]) => id).filter((id) => firmName.has(id));
    const backedBy = backers.length ? `, backed by ${listWords(backers.slice(0, 3).map((id) => firmName.get(id)))}` : "";
    pages.push({
      kind: "company",
      path,
      shell: "index.html",
      query: { company: name },
      title: `${name} jobs: software engineering roles — Find Dev Jobs`,
      description: `${plural(list.length, "open engineering role")} at ${name}${backedBy}. Taken from ${name}'s own job board and updated twice a day.`,
      h1: `Software engineering jobs at ${name}`,
      intro: `${plural(list.length, "open engineering role")} at ${name}${backedBy}. Taken from ${name}'s own job board and updated twice a day.`,
      jobs: list,
      related: [
        { heading: "Locations", links: tally(list, (j) => j.city).map(([c]) => ({ path: cityPath(c), label: c })) },
        { heading: "Investors", links: backers.filter((id) => firmLinks.some((l) => l.path === firmPath(id))).map((id) => ({ path: firmPath(id), label: firmName.get(id) })) },
      ],
    });
  }

  for (const { firm, jobs: list } of firmPages) {
    const companies = tally(list, (j) => j.company);
    const intro = list.length
      ? `${plural(list.length, "open engineering role")} at ${plural(companies.length, "company", "companies")} in ${firm.name}'s portfolio, from the portfolio job board and each company's own careers page. Updated twice a day.`
      : `${firm.name}'s portfolio has no engineering roles listed right now. Boards are checked twice a day.`;
    pages.push({
      kind: "firm",
      path: firmPath(firm.id),
      shell: "firm.html",
      query: { id: firm.id },
      title: `${firm.name} portfolio jobs: engineering roles — Find Dev Jobs`,
      description: list.length
        ? `${plural(list.length, "open engineering role")} at ${plural(companies.length, "company", "companies")} backed by ${firm.name}. Updated twice a day.`
        : `Engineering roles at companies backed by ${firm.name}, updated twice a day.`,
      h1: `Jobs at ${firm.name} portfolio companies`,
      intro,
      // Nothing to show: a person still gets the page, a search engine is asked to skip it.
      noindex: list.length === 0,
      jobs: list,
      related: [
        { heading: `Companies backed by ${firm.name}`, links: companies.slice(0, RELATED_LIMIT).map(([c]) => companyLink(c)).filter(Boolean) },
        { heading: "Other investors", links: firmLinks.filter((l) => l.path !== firmPath(firm.id)) },
      ],
    });
  }

  return pages;
}

function listWords(words) {
  if (words.length <= 1) return words.join("");
  return words.slice(0, -1).join(", ") + " and " + words[words.length - 1];
}

// Readable before the app's own styles apply to anything: colours from the site's tokens.
const STYLE = `<style>
    .seo-static{max-width:64rem;width:100%;margin:0 auto;padding:2rem 1rem 4rem;color:var(--foreground);line-height:1.5}
    .seo-static h1{font-size:1.5rem;font-weight:600;margin:0 0 .5rem}
    .seo-static h2{font-size:1rem;font-weight:600;margin:2rem 0 .5rem}
    .seo-static p,.seo-static .seo-meta{color:var(--muted-foreground)}
    .seo-static ul{list-style:none;margin:0;padding:0}
    .seo-static .seo-jobs li{padding:.5rem 0;border-bottom:1px solid var(--border)}
    .seo-static .seo-links{display:flex;flex-wrap:wrap;gap:.25rem 1rem}
    .seo-static a{color:inherit;text-underline-offset:4px}
  </style>`;

function staticBody(page) {
  const a = (l) => `<a href="${escapeHtml(l.path)}">${escapeHtml(l.label)}</a>`;
  const roles = page.jobs.slice(0, LIST_LIMIT).map((j) => {
    // A parsed figure under 1,000 a year is a misread posting ("USD 1–2"), not a salary.
    const pay = j.salaryMax || j.salaryMin;
    const meta = [j.company, j.city, pay != null && pay < 1000 ? null : j.salary].filter(Boolean).map(escapeHtml).join(" · ");
    return `<li><a href="${escapeHtml(j.url)}" rel="nofollow noopener" target="_blank">${escapeHtml(j.title)}</a><div class="seo-meta">${meta}</div></li>`;
  });
  const more = page.jobs.length > LIST_LIMIT ? `<p>Showing the newest ${LIST_LIMIT} of ${page.jobs.length.toLocaleString("en-US")}. The full list, with filters, loads with the page.</p>` : "";
  const related = page.related
    .filter((r) => r.links.length)
    .map((r) => `<h2>${escapeHtml(r.heading)}</h2><ul class="seo-links">${r.links.map((l) => `<li>${a(l)}</li>`).join("")}</ul>`);
  return [
    `<div class="seo-static">`,
    `<h1>${escapeHtml(page.h1)}</h1>`,
    `<p>${escapeHtml(page.intro)}</p>`,
    roles.length ? `<ul class="seo-jobs">${roles.join("")}</ul>${more}` : "",
    ...related,
    `<h2>Browse</h2><ul class="seo-links"><li><a href="./">All engineering jobs</a></li><li><a href="firms">Jobs by investor</a></li><li><a href="about">About Find Dev Jobs</a></li></ul>`,
    `</div>`,
  ].join("");
}

/** The page's HTML: `shell` (a built page) with this page's head and static body. */
function renderLanding(shell, page) {
  const url = `${SITE}/${page.path}`;
  const title = escapeHtml(page.title);
  const desc = escapeHtml(page.description);
  const sets = [
    [/<title>[^<]*<\/title>/, `<title>${title}</title>`],
    [/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${desc}" />`],
    [/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${url}" />`],
    [/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${title}" />`],
    [/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${desc}" />`],
    [/<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${url}" />`],
    [/<meta name="twitter:title" content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${title}" />`],
    [/<meta name="twitter:description" content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${desc}" />`],
  ];
  let html = shell.replace(/\s*<meta name="robots"[^>]*>/, "");
  for (const [re, to] of sets) {
    if (!re.test(html)) throw new Error(`landing page shell ${page.shell} has no ${re.source}`);
    html = html.replace(re, () => to); // a function: a "$" in a name is not a pattern
  }
  // After moved-in.js (first in <head>) has taken its fragment, before the app reads
  // the query. Added to whatever query the link already had (a tracking tag, other
  // filters), unless that query names its own value for the same key.
  const [[key, value]] = Object.entries(page.query);
  const js = (v) => JSON.stringify(v).replace(/</g, "\\u003c"); // a name can't close the <script>
  const preset = `<script>(function(){var p=new URLSearchParams(location.search);if(p.has(${js(key)}))return;p.append(${js(key)},${js(value)});history.replaceState(null,"",location.pathname+"?"+p+location.hash)})()</script>`;
  const extra = [
    page.noindex ? `<meta name="robots" content="noindex" />` : "",
    // Read by the jobs page for its <h1> (pages/AllJobs.jsx).
    page.shell === "index.html" ? `<meta name="page-heading" content="${escapeHtml(page.h1)}" />` : "",
    STYLE,
    preset,
  ].filter(Boolean);
  html = html.replace("</head>", () => `  ${extra.join("\n  ")}\n</head>`);
  const main = /(<main\b[^>]*id="main-content"[^>]*>)(<\/main>)/;
  if (!main.test(html)) throw new Error(`landing page shell ${page.shell} has no empty <main id="main-content">`);
  return html.replace(main, (_, open, close) => open + staticBody(page) + close);
}

/** sitemap.xml: the fixed pages, then every indexable landing page. */
function sitemapXml(pages, lastmod) {
  const day = lastmod ? String(lastmod).slice(0, 10) : null;
  const fixed = [["", "1.0"], ["in", "0.9"], ["firms", "0.8"], ["about", "0.5"]];
  const weight = { city: "0.8", firm: "0.7", company: "0.6" };
  const url = (p, priority) =>
    `  <url><loc>${SITE}/${escapeHtml(p)}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}<priority>${priority}</priority></url>`;
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...fixed.map(([p, pr]) => url(p, pr)),
    ...pages.filter((p) => !p.noindex).map((p) => url(p.path, weight[p.kind])),
    `</urlset>`,
    "",
  ].join("\n");
}

module.exports = { slugify, cityPath, firmPath, unpack, landingPages, renderLanding, sitemapXml, LIST_LIMIT };
