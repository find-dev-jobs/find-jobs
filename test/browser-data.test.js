const test = require("node:test");
const assert = require("node:assert/strict");

const filter = (query = "") => ({ selected: {}, query, range: "all", salary: "all", sort: "newest",
  hideOpened: false, hideOpenedCompanies: false });
const preset = (i) => ({ id: "f" + i, name: "Saved " + i, filters: filter("query"), createdAt: 1700000000000 });

test("read caps saved presets to the newest 50 valid entries", async () => {
  const raw = Array.from({ length: 55 }, (_, i) => preset(i));
  global.localStorage = { getItem: (key) => key === "vc-directory-filters" ? JSON.stringify(raw) : null };
  try {
    const { presets } = await import("../web/src/lib/presets.js?read");
    assert.equal(presets.all().length, 50);
    assert.equal(presets.all()[0].id, "f5");
    assert.equal(presets.all().at(-1).id, "f54");
  } finally { delete global.localStorage; }
});

test("shared links retain normal non-ASCII filters and discard invalid or excessive values", async () => {
  const { encode, decode, same } = await import("../web/src/lib/presets.js");
  const ordinary = { ...filter("Développeur"), selected: { city: ["Zürich", "São Paulo"], role: ["frontend"] } };
  assert.deepEqual(decode(encode(ordinary)), ordinary);
  assert.equal(decode(encode({ selected: [] })), null);
  const cleaned = decode(encode({
    ...filter(), query: ["bad"], range: "bad",
    selected: { unsupported: ["ignored"], city: ["Zürich", 3, {}, "x".repeat(301)],
      role: Array.from({ length: 105 }, (_, i) => "r" + i) },
  }));
  assert.equal(cleaned.query, "");
  assert.equal(cleaned.range, "all");
  assert.deepEqual(cleaned.selected.city, ["Zürich"]);
  assert.equal(cleaned.selected.role.length, 100);
  assert.equal("unsupported" in cleaned.selected, false);
  assert.equal(decode("a".repeat(64001)), null);
  assert.equal(same(ordinary, { ...ordinary, selected: { ...ordinary.selected, city: ["São Paulo", "Zürich"] } }), true);
  assert.equal(same(ordinary, { ...ordinary, selected: { ...ordinary.selected, city: ["Zürich"] } }), false);
});

test("unequal selection lengths return without sorting", async () => {
  const { same } = await import("../web/src/lib/presets.js");
  const original = Array.prototype.sort;
  let calls = 0;
  let result;
  try {
    Array.prototype.sort = function (...args) { calls++; return original.apply(this, args); };
    result = same({ ...filter(), selected: { city: ["B", "A"] } }, { ...filter(), selected: { city: ["A"] } });
  } finally { Array.prototype.sort = original; }
  assert.equal(result, false);
  assert.equal(calls, 0);
});

test("normal query links bound known names and ignore malformed settings", async () => {
  const { dimensions, urlToState } = await import("../web/src/lib/filters.js");
  const url = new URLSearchParams({ q: "engineer", posted: "bad", salary: "200", sort: "bad",
    unsupported: "ignored", page: "3" });
  for (let i = 0; i < 120; i++) url.append("city", "city" + i);
  const { filters, page } = urlToState(url, dimensions());
  assert.equal(filters.selected.city.length, 100);
  assert.equal("unsupported" in filters.selected, false);
  assert.equal(filters.range, "all");
  assert.equal(filters.salary, "200");
  assert.equal(filters.sort, "newest");
  assert.equal(page, 3);
});

test("moved lists need a choice before entering an account; new local items are unaffected", async () => {
  const initial = { state: "show", keys: ["vc-directory-filters"], accountImport: {
    saved: ["old-job"], filters: ["old-filter"], approved: null,
  } };
  const data = new Map([["find-jobs-moved", JSON.stringify(initial)]]);
  global.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k,v) => data.set(k,v) };
  try {
    const moved = await import("../web/src/lib/moved.js?consent");
    const jobs = [{ id: "old-job" }, { id: "new-job" }];
    const filters = [{ id: "old-filter" }, { id: "new-filter" }];
    assert.deepEqual(moved.accountItems("saved", jobs), [jobs[1]]);
    let resolved = false;
    const decision = moved.waitForAccountImport().then((pending) => { resolved = true; return pending; });
    await Promise.resolve();
    assert.equal(resolved, false);
    moved.dismissWelcome();
    const declined = await decision;
    assert.equal(declined.approved, false);
    assert.deepEqual(moved.accountItems("filters", filters, declined), [filters[1]]);
    const reload = await import("../web/src/lib/moved.js?reload");
    assert.deepEqual(reload.accountItems("saved", jobs), [jobs[1]]);
    reload.dismissWelcome(true);
    const approved = await reload.waitForAccountImport();
    assert.equal(approved.approved, true);
    assert.deepEqual(reload.accountItems("saved", jobs, approved), jobs);
    reload.finishAccountImport(approved);
    assert.equal("accountImport" in JSON.parse(data.get("find-jobs-moved")), false);
  } finally { delete global.localStorage; }
});
