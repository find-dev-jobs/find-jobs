// Saved jobs, saved filters and opened history on a shared computer (web/src/lib/auth.js
// and owner.js): an account's records leave the browser with it, and only what was made
// while signed out joins the next account. Runs the page's own modules against a fake
// account server that merges as aws/lambda/account-store.cjs does.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");

const LIB = pathToFileURL(path.join(__dirname, "..", "web", "src", "lib") + path.sep).href;

// ?page=N on a module carries over to what it imports, so each page load gets its own
// copy of every store, as in a browser.
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    const page = /\?page=\d+$/.exec(context.parentURL || "");
    return page && r.url.startsWith(LIB) && !r.url.includes("?") ? { ...r, url: r.url + page[0] } : r;
  },
});

const job = (id) => ({ job_id: id, title: "Engineer " + id, company: "Example" });
const { setTimeout: later } = globalThis;
const wait = (ms) => new Promise((resolve) => later(resolve, ms));

// A page's timers end with it: opening the next page clears them.
let timers = [];
function closePage() {
  timers.forEach(clearTimeout);
  timers = [];
}
globalThis.setTimeout = (...args) => { const t = later(...args); timers.push(t); return t; };
test.after(() => { closePage(); globalThis.setTimeout = later; });

function browser() {
  const data = {};
  const accounts = {}; // id -> { seen, filters, saved }
  const calls = [];
  let session = null, pages = 0, down = false;
  const of = (id) => (accounts[id] ||= { seen: {}, filters: null, saved: null });
  const union = (stored, local) => (local && local.length
    ? [...(stored || []), ...local.filter((x) => !(stored || []).some((s) => s.id === x.id))] : stored);

  globalThis.localStorage = {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
  globalThis.fetch = async (url, init = {}) => {
    const route = String(url).replace(/^api/, "");
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ route, body, session });
    const answer = (value, status = 200) => new Response(JSON.stringify(value), { status });
    if (down) return answer({ error: "Unavailable" }, 503);
    if (route === "/auth/config") return answer({ clientId: "client" });
    if (route === "/auth/me") return answer({ account: session && { id: session, name: session } });
    if (route === "/auth/logout") { session = null; return answer({ ok: true }); }
    if (route === "/auth/google") {
      session = body.credential;
      const a = of(session);
      a.seen = { ...body.seen, ...a.seen };
      a.filters = union(a.filters, body.filters);
      a.saved = union(a.saved, body.saved);
      return answer({ account: { id: session, name: session }, sync: a });
    }
    if (!session) return answer({ error: "Sign in first." }, 401);
    const a = of(session);
    if (route === "/sync") return answer(a);
    if (route === "/sync/seen") Object.assign(a.seen, body.seen);
    if (route === "/sync/saved") a.saved = body.items;
    if (route === "/sync/filters") a.filters = body.items;
    return answer({ ok: true });
  };

  return {
    data, of, calls,
    setDown: (v) => { down = v; },
    endSession: () => { session = null; },
    switchSession: (id) => { session = id; },
    async open() {
      closePage();
      const events = new EventTarget();
      let credential = null, reloads = 0;
      globalThis.window = globalThis;
      globalThis.location = { pathname: "/", search: "", reload: () => { reloads++; } };
      globalThis.addEventListener = events.addEventListener.bind(events);
      globalThis.dispatchEvent = events.dispatchEvent.bind(events);
      globalThis.google = { accounts: { id: {
        initialize: (o) => { credential = o.callback; }, renderButton() {}, disableAutoSelect() {},
      } } };
      globalThis.document = {
        documentElement: { dataset: {} },
        createElement: () => ({}),
        head: { appendChild: (s) => s.onload() },
      };
      const q = "?page=" + process.pid + ++pages + Math.floor(performance.now() * 1000);
      const auth = await import(LIB + "auth.js" + q);
      const { saved, savedItems } = await import(LIB + "saved.js" + q);
      const { presets } = await import(LIB + "presets.js" + q);
      const { seenStore } = await import(LIB + "seen.js" + q);
      await auth.start();
      await auth.renderGoogleButton({ isConnected: true });
      return {
        auth, presets, seenStore,
        reloads: () => reloads,
        fire: (type, detail) => events.dispatchEvent(Object.assign(new Event(type), detail)),
        signIn: (id) => credential({ credential: id }) ?? wait(5),
        use(id) { saved.toggle(job(id)); presets.save("Filter " + id, { selected: {}, query: id }); seenStore.mark(id); },
        records: () => ({
          saved: savedItems().map((s) => s.id).sort(),
          filters: presets.all().map((p) => p.filters.query).sort(),
          seen: Object.keys(seenStore.all()).sort(),
        }),
      };
    },
  };
}

const all = (...ids) => ({ saved: ids, filters: ids, seen: ids });
const onServer = (a) => ({
  saved: (a.saved || []).map((s) => s.id).sort(),
  filters: (a.filters || []).map((p) => p.filters.query).sort(),
  seen: Object.keys(a.seen).sort(),
});

test("after A signs out, B signs in with none of A's records", async () => {
  const b = browser();
  const page = await b.open();
  await page.signIn("A");
  page.use("jobA1"); // not hex: the random visitor id, which stays, must never contain it
  await page.auth.signOut();
  assert.deepEqual(page.records(), all(), "cleared from the page");
  assert.ok(!JSON.stringify(b.data).includes("jobA1"), "and from storage");
  assert.deepEqual(onServer(b.of("A")), all("jobA1"), "A's last changes reached A's account first");

  await page.signIn("B");
  assert.deepEqual(page.records(), all());
  assert.deepEqual(onServer(b.of("B")), all());

  await page.auth.signOut();
  await page.signIn("A");
  assert.deepEqual(page.records(), all("jobA1"), "A gets everything back");
});

test("what is saved while signed out joins the account at sign-in, and only that one", async () => {
  const b = browser();
  const page = await b.open();
  page.use("v1");
  await page.signIn("A");
  assert.deepEqual(onServer(b.of("A")), all("v1"));
  assert.deepEqual(page.records(), all("v1"));
  await page.auth.signOut();
  page.use("v2");
  await page.signIn("B");
  assert.deepEqual(onServer(b.of("B")), all("v2"));
});

test("a session that ran out clears the account's records, and a visitor's stay", async () => {
  const b = browser();
  const first = await b.open();
  await first.signIn("A");
  first.use("jobA1");
  b.endSession();
  const next = await b.open();
  assert.deepEqual(next.records(), all());
  next.use("v1");
  assert.deepEqual((await b.open()).records(), all("v1"));
});

test("an unreachable server clears nothing", async () => {
  const b = browser();
  const first = await b.open();
  await first.signIn("A");
  first.use("jobA1");
  b.setDown(true);
  assert.deepEqual((await b.open()).records(), all("jobA1"));
});

test("a page load under another account does not hand over the last one's records", async () => {
  const b = browser();
  const first = await b.open();
  await first.signIn("A");
  first.use("jobA1");
  b.switchSession("B");
  const next = await b.open();
  assert.deepEqual(next.records(), all());
  assert.deepEqual(onServer(b.of("B")), all());
});

test("changes waiting to go up are dropped when another tab changes the account", async () => {
  const b = browser();
  const page = await b.open();
  await page.signIn("A");
  page.use("jobA1");
  // The other tab: A signed out, B signed in.
  b.switchSession("B");
  for (const [k, v] of [["find-jobs-saved", "[]"], ["vc-directory-filters", "[]"], ["vc-directory-seen", "{}"], ["find-jobs-records-owner", "B"]]) {
    b.data[k] = v;
    page.fire("storage", { key: k });
  }
  await wait(1700); // past every sync delay
  assert.equal(page.auth.currentAccount().id, "B");
  assert.deepEqual(page.records(), all());
  assert.deepEqual(onServer(b.of("B")), all());
});

test("a page brought back by the Back button reloads if the account changed meanwhile", async () => {
  const b = browser();
  const page = await b.open();
  await page.signIn("A");
  page.fire("pageshow", { persisted: true });
  assert.equal(page.reloads(), 0);
  delete b.data["find-jobs-records-owner"];
  page.fire("pageshow", { persisted: true });
  assert.equal(page.reloads(), 1);
});
