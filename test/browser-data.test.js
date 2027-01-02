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

test("normal saved presets survive reload, even above a transport size limit", async () => {
  const data = new Map();
  global.localStorage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  try {
    const { presets } = await import("../web/src/lib/presets.js?large-create");
    const company = Array.from({ length: 100 }, (_, i) => "Ordinary Company Name With Several Words " + i);
    for (let i = 0; i < 40; i++) presets.save("Filter " + i, { ...filter(), selected: { company } });
    assert.ok(Buffer.byteLength(data.get("vc-directory-filters")) > 100 * 1024);
    presets.save("Larger valid local selection", { ...filter(), selected: {
      company: [...company, ...Array.from({ length: 21 }, (_, i) => "Extra company " + i)],
    } });
    const { presets: reloaded } = await import("../web/src/lib/presets.js?large-reload");
    assert.equal(reloaded.all().length, 41);
    assert.equal(reloaded.all().at(-1).filters.selected.company.length, 121);
    reloaded.save("Another filter", filter());
    assert.equal(JSON.parse(data.get("vc-directory-filters")).length, 42);
  } finally { delete global.localStorage; }
});

test("shared links retain Unicode and all valid values, ignoring malformed selections", async () => {
  const { encode, decode, same } = await import("../web/src/lib/presets.js");
  const ordinary = { ...filter("Développeur"), selected: { city: ["Zürich", "São Paulo"], role: ["frontend"] } };
  assert.deepEqual(decode(encode(ordinary)), ordinary);
  assert.equal(decode(encode({ selected: [] })), null);
  const cleaned = decode(encode({
    ...filter(), query: ["bad"], range: "bad",
    selected: { unsupported: ["ignored"], city: ["Zürich", 3, {}],
      role: Array.from({ length: 105 }, (_, i) => "r" + i) },
  }));
  assert.equal(cleaned.query, "");
  assert.equal(cleaned.range, "all");
  assert.deepEqual(cleaned.selected.city, ["Zürich"]);
  assert.equal(cleaned.selected.role.length, 105);
  assert.equal("unsupported" in cleaned.selected, false);
  assert.throws(() => encode(filter("x".repeat(1024 * 1024))), RangeError);
  assert.equal(same(ordinary, { ...ordinary, selected: { ...ordinary.selected, city: ["São Paulo", "Zürich"] } }), true);
  assert.equal(same(ordinary, { ...ordinary, selected: { ...ordinary.selected, city: ["Zürich"] } }), false);
});

test("a packed link over the size limit is refused, and one within it is read", async () => {
  const { decode } = await import("../web/src/lib/presets.js");
  const { LIMIT_LINK } = await import("../web/src/lib/browser-data.js");
  // Valid links both, so only the size check can tell them apart.
  const pack = (query) => Buffer.from(JSON.stringify(filter(query))).toString("base64url");
  const within = pack("x".repeat(700 * 1024)), over = pack("x".repeat(800 * 1024));
  assert.ok(within.length < LIMIT_LINK && over.length > LIMIT_LINK);
  assert.equal(decode(within).query.length, 700 * 1024);
  assert.equal(decode(over), null);
});

test("a saved filter with a damaged name or date is repaired, not dropped", async () => {
  const { cleanPresets } = await import("../web/src/lib/browser-data.js");
  const { id, filters } = preset(1);
  const [bare, long] = cleanPresets([{ id, filters }, { ...preset(2), name: "n".repeat(200), createdAt: "bad" }]);
  assert.equal(bare.name, "Saved filter");
  assert.deepEqual(bare.filters, filters);
  assert.ok(bare.createdAt > 0);
  assert.equal(long.name.length, 80);
  assert.ok(long.createdAt > 0);
  assert.deepEqual(cleanPresets([{ id: "no-filters", name: "x", createdAt: 1 }]), []);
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
  assert.equal(filters.selected.city.length, 120);
  assert.equal("unsupported" in filters.selected, false);
  assert.equal(filters.range, "all");
  assert.equal(filters.salary, "200");
  assert.equal(filters.sort, "newest");
  assert.equal(page, 3);
});


test("all configured registry values round-trip through both link formats", async () => {
  const { companies } = require("../config/companies.json");
  const { sites } = require("../config/india-portfolio.json");
  const indian = Object.values(sites);
  const known = (values) => [...new Set(values.filter((v) => typeof v === "string" && v))];
  const names = known([...companies.map((c) => c.company), ...indian.map((c) => c.name)]);
  const selection = { company: names, notcompany: names,
    firm: known([...companies.flatMap((c) => c.firms || []), ...indian.flatMap((c) => c.firms || [])]),
    industry: known(companies.flatMap((c) => c.meta?.markets || [])),
  };
  assert.ok(names.length > 1000);
  const state = { ...filter(), selected: selection };
  const { encode, decode } = await import("../web/src/lib/presets.js");
  const { dimensions, stateToSearch, urlToState } = await import("../web/src/lib/filters.js");
  const packed = encode(state);
  assert.ok(packed.length > 64_000, "conservative full registry exceeds the old cap");
  assert.deepEqual(decode(packed), state);
  const dims = dimensions({ showFirms: true });
  const query = stateToSearch("", dims, state, 1, "flat");
  assert.deepEqual(urlToState(query, dims).filters, state);
  assert.deepEqual(urlToState("?city=" + "x".repeat(1024 * 1024), dims).filters.selected, {});
});
