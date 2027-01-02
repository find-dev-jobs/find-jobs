// The move to find-dev-jobs.org: the Pages worker's redirect from the old hosts
// (deploy/pages-worker.mjs), and the round trip of a returning visitor's browser
// storage, from the carry page on the old host to web/src/moved-in.js on the new one,
// both run as written.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");

let MOVED_IN;
test.before(async () => { MOVED_IN = (await import("../web/src/moved-in.js")).movedInScript(); });
const load = () => import("../deploy/pages-worker.mjs");

function storage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    get length() { return Object.keys(data).length; },
    key: (i) => Object.keys(data)[i] ?? null,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

const page = (url, ua = "Mozilla/5.0 (Macintosh) AppleWebKit/605 Safari/605") =>
  new Request(url, { headers: { accept: "text/html,application/xhtml+xml", "user-agent": ua } });

async function route(request) {
  const worker = (await load()).default;
  let asset = null;
  const env = { ASSETS: { fetch: async (r) => { asset = new URL(r.url).pathname; return new Response("static"); } } };
  return { response: await worker.fetch(request, env), asset };
}

// Leave the old host: run the carry page's function with this storage and fragment.
async function leave(local, { hash = "", target = "https://find-dev-jobs.org/firms.html?tier=ai" } = {}) {
  const { carry, encode, MAX_FRAGMENT } = await load();
  let went = null;
  carry(target, { hash, replace: (u) => { went = u; } }, local === null ? null : storage(local), encode, MAX_FRAGMENT);
  return went;
}

// Arrive on the new host at this URL, with what this browser already has there.
function arrive(url, existing = {}) {
  const u = new URL(url);
  const localStorage = storage(existing);
  const location = { hash: u.hash, pathname: u.pathname, search: u.search };
  let address = null;
  const history = { state: null, replaceState: (_s, _t, to) => { address = to; } };
  vm.runInNewContext(MOVED_IN, { localStorage, location, history, atob, TextDecoder, TextEncoder, Uint8Array, JSON, Object });
  return { local: localStorage.data, address };
}

test("a person on the old host gets the carry page, which points at the same page on the new one", async () => {
  const { response, asset } = await route(page("https://jobs.ypatodkar.com/firms.html?tier=ai"));
  assert.equal(asset, null);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex");
  const html = await response.text();
  assert.match(html, /<link rel="canonical" href="https:\/\/find-dev-jobs\.org\/firms\.html\?tier=ai">/);
  assert.match(html, /carry\("https:\/\/find-dev-jobs\.org\/firms\.html\?tier=ai", location, store, encode, \d+\)/);
  assert.match(html, /http-equiv="refresh"/, "and still goes without JavaScript");
  assert.equal((await route(page("https://find-jobs-cf5.pages.dev/"))).response.status, 200, "pages.dev too");
});

test("crawlers, previews, other files and www get a plain 301", async () => {
  for (const [request, to] of [
    [page("https://jobs.ypatodkar.com/about.html", "Mozilla/5.0 (compatible; Googlebot/2.1)"), "https://find-dev-jobs.org/about.html"],
    [page("https://jobs.ypatodkar.com/", "LinkedInBot/1.0"), "https://find-dev-jobs.org/"],
    [new Request("https://jobs.ypatodkar.com/sitemap.xml"), "https://find-dev-jobs.org/sitemap.xml"],
    [new Request("https://jobs.ypatodkar.com/", { method: "HEAD", headers: { accept: "text/html" } }), "https://find-dev-jobs.org/"],
    [page("https://www.find-dev-jobs.org/in?q=react"), "https://find-dev-jobs.org/in?q=react"],
  ]) {
    const { response } = await route(request);
    assert.equal(response.status, 301, request.url);
    assert.equal(response.headers.get("location"), to);
  }
});

test("the new host, and preview deployments, are served as they are", async () => {
  assert.equal((await route(page("https://find-dev-jobs.org/firms.html"))).asset, "/firms.html");
  assert.equal((await route(page("https://abc123.find-jobs-cf5.pages.dev/"))).asset, "/");
});

test("an old host still answers its account API, so an open tab keeps working", async () => {
  const original = global.fetch;
  let forwarded = null;
  global.fetch = async (url) => { forwarded = String(url); return new Response("{}"); };
  try {
    await route(new Request("https://jobs.ypatodkar.com/api/sync/saved", { method: "PUT", body: "{}" }));
    assert.ok(forwarded.endsWith("/api/sync/saved"));
  } finally { global.fetch = original; }
});

const savedJob = (id) => ({ id, at: 1700000000000, job: {
  title: "Staff Engineer — Zürich", company: "Example", city: null, url: null, posted: null,
} });
const preset = (id) => ({ id, name: "Remote React", filters: {
  selected: {}, query: "react", range: "all", salary: "all", sort: "newest",
  hideOpened: false, hideOpenedCompanies: false,
}, createdAt: 1700000000000 });

test("saved jobs, filters, history and settings arrive, and the welcome is set", async () => {
  const old = {
    "find-jobs-saved": JSON.stringify([savedJob("j1")]),
    "vc-directory-filters": JSON.stringify([preset("f1")]),
    "vc-directory-seen": JSON.stringify({ j1: 1700000000000 }),
    "vc-directory-theme": "dark",
  };
  const went = await leave(old);
  assert.match(went, /^https:\/\/find-dev-jobs\.org\/firms\.html\?tier=ai#moved=[A-Za-z0-9_-]+$/);
  const { local, address } = arrive(went);
  for (const k of Object.keys(old)) assert.equal(local[k], old[k], k);
  assert.deepEqual(JSON.parse(local["find-jobs-moved"]), { state: "show", keys: Object.keys(old) });
  assert.equal(address, "/firms.html?tier=ai", "and the fragment is off the address bar");
});

test("a fragment the page had is kept after the carried storage", async () => {
  const went = await leave({ "vc-directory-theme": "light" }, { hash: "#content" });
  assert.match(went, /#moved=[A-Za-z0-9_-]+&content$/);
  assert.equal(arrive(went).address, "/firms.html?tier=ai#content");
});

test("what this browser already has on the new host wins, and the welcome shows once", async () => {
  const went = await leave({ "vc-directory-theme": "dark", "find-jobs-saved": "[]" });
  const { local } = arrive(went, { "vc-directory-theme": "light", "find-jobs-moved": '{"state":"done"}' });
  assert.equal(local["vc-directory-theme"], "light");
  assert.equal(local["find-jobs-saved"], "[]");
  assert.equal(local["find-jobs-moved"], '{"state":"done"}');
});

test("a browser that never used the site goes across with nothing, and is not welcomed", async () => {
  assert.equal(await leave({}), "https://find-dev-jobs.org/firms.html?tier=ai");
  assert.equal(await leave({}, { hash: "#content" }), "https://find-dev-jobs.org/firms.html?tier=ai#content");
  assert.equal(await leave(null), "https://find-dev-jobs.org/firms.html?tier=ai", "storage blocked");
  const { local, address } = arrive("https://find-dev-jobs.org/");
  assert.deepEqual(local, {});
  assert.equal(address, null);
});

test("a long history is cut to its newest roles to fit the fragment", async () => {
  const { MAX_FRAGMENT } = await load();
  const seen = {};
  for (let i = 0; i < 5000; i++) seen["job-" + String(i).padStart(6, "0") + "-abcdefgh"] = 1700000000000 + i;
  const went = await leave({ "vc-directory-seen": JSON.stringify(seen), "find-jobs-saved": JSON.stringify([savedJob("keep")]) });
  assert.ok(went.length - went.indexOf("#") < MAX_FRAGMENT + 10);
  const { local } = arrive(went);
  const kept = JSON.parse(local["vc-directory-seen"]);
  assert.ok(Object.keys(kept).length > 500 && Object.keys(kept).length < 5000);
  assert.ok(kept["job-004999-abcdefgh"], "the newest is kept");
  assert.equal(kept["job-000000-abcdefgh"], undefined, "the oldest goes");
  assert.equal(local["find-jobs-saved"], JSON.stringify([savedJob("keep")]));
});

test("a damaged fragment changes nothing and still comes off the address bar", () => {
  const { local, address } = arrive("https://find-dev-jobs.org/#moved=%%%not-base64");
  assert.deepEqual(local, {});
  assert.equal(address, "/");
});

test("the move ignores unsupported storage and malformed or oversized values", async () => {
  const old = {
    "example-setting": "unexpected",
    "vc-directory-country": "not-a-country",
    "find-jobs-column-ratio": "NaN",
    "vc-directory-theme": "dark",
    "vc-directory-filters": "123",
  };
  const { local } = arrive(await leave(old));
  assert.deepEqual(Object.keys(local).sort(), ["find-jobs-moved", "vc-directory-theme"]);
});


test("a carried existing value is not counted as a new import", async () => {
  const original = JSON.stringify([savedJob("new-host")]);
  const { local } = arrive(await leave({
    "find-jobs-saved": JSON.stringify([savedJob("old-host")]), "vc-directory-theme": "dark",
  }), { "find-jobs-saved": original });
  assert.equal(local["find-jobs-saved"], original);
  assert.deepEqual(JSON.parse(local["find-jobs-moved"]), { state: "show", keys: ["vc-directory-theme"] });
});

test("the receiver ignores a fragment larger than the sender's budget", async () => {
  const { encode, MAX_FRAGMENT } = await load();
  // Valid moves both, so only the size check can tell them apart.
  const pack = (padding) => encode(JSON.stringify({ "vc-directory-theme": "dark", padding: "x".repeat(padding) }));
  const within = pack(40000), over = pack(50000);
  assert.ok(within.length < MAX_FRAGMENT && over.length > MAX_FRAGMENT);
  assert.equal(arrive("https://find-dev-jobs.org/#moved=" + within).local["vc-directory-theme"], "dark");
  const { local, address } = arrive("https://find-dev-jobs.org/#moved=" + over + "&content");
  assert.deepEqual(local, {});
  assert.equal(address, "/#content");
});


test("ordinary carried preferences are kept, but account-linked identifiers are not copied from the fragment", async () => {
  const old = { "vc-directory-visitor": JSON.stringify({ id: "old-visitor", name: null, asked: false }),
    "find-jobs-active-resume": "old-reference", "find-jobs-upload-files": "1",
    "find-jobs-moved": JSON.stringify({ state: "done" }),
    "vc-directory-theme": "dark", "vc-directory-country": "IN",
  };
  const target = { "vc-directory-visitor": JSON.stringify({ id: "new-visitor", name: null, asked: false }) };
  const { local } = arrive(await leave(old), target);
  assert.equal(local["vc-directory-visitor"], target["vc-directory-visitor"]);
  assert.equal(local["find-jobs-active-resume"], undefined);
  assert.equal(local["find-jobs-upload-files"], undefined);
  assert.deepEqual(JSON.parse(local["find-jobs-moved"]), { state: "show", keys: ["vc-directory-theme", "vc-directory-country"] });
  assert.equal(arrive(await leave(old)).local["vc-directory-visitor"], undefined);
});

test("a normal moved preset with a large selection keeps all values that fit the move envelope", async () => {
  const item = preset("many");
  item.filters.selected.company = Array.from({ length: 150 }, (_, i) => "Company " + i);
  const { local } = arrive(await leave({ "vc-directory-filters": JSON.stringify([item]) }));
  assert.deepEqual(JSON.parse(local["vc-directory-filters"]), [item]);
});
