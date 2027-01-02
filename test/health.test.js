const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { emptyState } = require("../scraper/registry");
const { refreshRegistry } = require("../scraper/registry-pipeline");
const { discoverPortfolios } = require("../scraper/portfolio");
const { boardHealth, healthSummary } = require("../scraper/health");
const { writeSummary } = require("../scraper/scrape");
const { syncIssues, issueBody, LABEL, FAILED_RUNS, MAX_OPEN } = require("../scripts/board-issues");

const DAY = 86400000;
const start = Date.parse("2026-10-01T00:00:00.000Z");
const at = (days) => new Date(start + days * DAY).toISOString();
const boards = { vc: { platform: "consider", host: "jobs.vc.test" }, closed: { platform: null, reason: "no board" } };
const portfolios = { fund: { name: "Fund", portfolio: "https://fund.test/companies" } };
const health = (state) => boardHealth(state, { boards, portfolios });

function company(slug, extra = {}) {
  return {
    id: `ashby:${slug}`, company: slug, key: `ashby:${slug}`, ats: "ashby", slug, firms: [], sources: [],
    meta: { domain: `${slug}.test`, markets: [] }, careersUrl: `https://jobs.ashbyhq.com/${slug}`, firstSeenAt: at(0),
    lastJobs: [], lastSuccessAt: null, consecutiveFailures: 0, lastRepairAt: null, ...extra,
  };
}
function stateWith(...companies) {
  const state = emptyState();
  for (const co of companies) state.companies[co.id] = co;
  return state;
}
const job = (id) => ({ job_id: id, company: "acme", title: `Engineer ${id}`, city: "Remote", url: `https://jobs.ashbyhq.com/acme/${id}` });
// One run of the real refresh, with `answers` in place of the network.
const run = (state, days, answers) => refreshRegistry(state, () => {}, {
  now: at(days), boards, boardDelayMs: 0, jobsOnly: true,
  fetchAll: async (entries) => new Map(entries.map((e) => [e.key, answers[e.slug]])),
  resolveCareers: async () => ({ candidates: [], errors: [] }),
});
const fails = { ok: false, reason: "board not found" };

test("a board is stale when something was read before, and failed when nothing ever was", async () => {
  const state = stateWith(company("acme"), company("never"));
  await run(state, 0, { acme: { ok: true, jobs: [job("a")] }, never: fails });
  await run(state, 1, { acme: fails, never: fails });
  assert.deepEqual(
    health(state).map(({ id, status, failures, lastSuccessAt }) => ({ id, status, failures, lastSuccessAt })),
    [
      { id: "company:ashby:acme", status: "stale", failures: 1, lastSuccessAt: at(0) },
      { id: "company:ashby:never", status: "failed", failures: 2, lastSuccessAt: null },
    ]);
  await run(state, 2, { acme: { ok: true, jobs: [] }, never: fails });
  assert.equal(health(state)[0].status, "ok");
});

test("investor boards and portfolio pages count their failures until one works", async () => {
  const state = stateWith(company("acme", { lastSuccessAt: at(0), lastAtsSuccessAt: at(0) }));
  let works = false;
  const discover = async (days) => {
    await refreshRegistry(state, () => {}, {
      now: at(days), boards, boardDelayMs: 0, discoveryOnly: true,
      scrapeFirm: async () => (works ? { status: "ok", jobs: [job("v")] } : { status: "error", reason: "HTTP 503" }),
    });
    await discoverPortfolios(state, { now: at(days), portfolios, resolveLimit: 0, extractPortfolio: async () => {
      if (!works) throw new Error("unreachable");
      return [];
    } });
  };
  for (let days = 1; days <= 3; days++) await discover(days);
  const investor = () => health(state).filter((b) => b.kind === "investor").map((b) => [b.id, b.status, b.failures]);
  assert.deepEqual(investor(), [["board:vc", "failed", 3], ["portfolio:fund", "failed", 3]]);
  works = true;
  await discover(4);
  assert.deepEqual(investor(), [["board:vc", "ok", 0], ["portfolio:fund", "ok", 0]]);
});

test("the run summary counts boards and roles per ATS and names the boards that failed", async () => {
  const state = stateWith(company("acme"), company("bad|`name`\n@someone"));
  const bad = "bad|`name`\n@someone";
  await run(state, 0, { acme: { ok: true, jobs: [job("a"), job("b")] }, [bad]: fails });
  const before = health(state);
  await run(state, 1, { acme: { ok: true, jobs: [job("b"), job("c"), job("d")] }, [bad]: fails });
  const text = healthSummary({ title: "Job refresh", kinds: ["company"], before, after: health(state), ms: 82_400 });
  assert.match(text, /^## Job refresh: 1m 22s$/m);
  assert.match(text, /^\| ashby \| 1 \| 0 \| 1 \| 2 \| 1 \|$/m);
  assert.match(text, /^\| \*\*All\*\* \| 1 \| 0 \| 1 \| 2 \| 1 \|$/m);
  assert.match(text, /^\| `bad name @someone` \| ashby \| 2 \| never \| `board not found` \|$/m);
  assert.doesNotMatch(text, /Investor boards/);
});

test("the summary is added to the run's file, and a failure to write it is only a warning", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "find-jobs-summary-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "summary.md");
  const now = { before: [], after: [], ms: 1000 };
  await writeSummary(now, new Set(["--discover-only"]), file);
  await writeSummary(now, new Set(["--jobs-only"]), file);
  const text = await fs.readFile(file, "utf8");
  assert.match(text, /## Discovery: 0m 1s[\s\S]*### Investor boards[\s\S]*## Job refresh: 0m 1s[\s\S]*### Company boards/);
  const warn = t.mock.method(console, "warn", () => {});
  await writeSummary(now, new Set(), dir);
  assert.match(warn.mock.calls[0].arguments[0], /Run summary skipped/);
});

// GitHub's side of syncIssues: issues kept in memory, listed newest first.
function github(issues = []) {
  const calls = [];
  const api = async (method, url, body) => {
    calls.push([method, url]);
    if (method === "GET") {
      const page = Number(/[?&]page=(\d+)/.exec(url)[1]);
      return [...issues].reverse().slice((page - 1) * 100, page * 100).map((issue) => ({ ...issue }));
    }
    if (url === "/labels") throw Object.assign(new Error("already_exists"), { status: 422 });
    if (url.endsWith("/comments")) return {};
    if (method === "POST") {
      issues.push({ number: issues.length + 1, state: "open", state_reason: null, user: { login: "github-actions[bot]" }, ...body });
      return issues.at(-1);
    }
    const issue = issues.find((i) => i.number === Number(url.split("/").at(-1)));
    return Object.assign(issue, body, body.state === "open" && { state_reason: "reopened" });
  };
  return { api, issues, calls, writes: () => calls.filter(([method]) => method !== "GET") };
}
const sync = (state, gh, days) => syncIssues(health(state), gh.api, { now: at(days), log: () => {} });

test("a board gets one issue, which follows it until it can be read again", async () => {
  const state = stateWith(company("acme"));
  const gh = github();
  await run(state, 0, { acme: { ok: true, jobs: [job("a")] } });
  for (let days = 1; days < FAILED_RUNS; days++) {
    await run(state, days, { acme: fails });
    await sync(state, gh, days);
  }
  assert.deepEqual(gh.issues, [], "not before the third failed run");

  await run(state, 3, { acme: fails });
  await sync(state, gh, 3);
  assert.equal(gh.issues.length, 1);
  assert.equal(gh.issues[0].title, "Board broken: acme (ashby)");
  assert.deepEqual(gh.issues[0].labels, [LABEL, "area: scraper"]);
  assert.match(gh.issues[0].body, /`ashby:acme`[\s\S]*`board not found`[\s\S]*in a row:\*\* 3[\s\S]*Last read:\*\* 2026-10-01/);

  await run(state, 4, { acme: { ok: false, reason: "HTTP 500" } });
  await sync(state, gh, 4);
  assert.equal(gh.issues.length, 1);
  assert.match(gh.issues[0].body, /`HTTP 500`[\s\S]*in a row:\*\* 4/);
  const before = gh.writes().length;
  await sync(state, gh, 4);
  assert.equal(gh.writes().length, before, "nothing changed, nothing is written");

  await run(state, 5, { acme: { ok: true, jobs: [] } });
  await sync(state, gh, 5);
  assert.equal(gh.issues[0].state, "closed");
  assert.equal(gh.issues[0].state_reason, "completed");

  for (const days of [6, 7, 8]) await run(state, days, { acme: fails });
  await sync(state, gh, 8);
  assert.equal(gh.issues.length, 1, "the same issue comes back");
  assert.equal(gh.issues[0].state, "open");
});

test("failed runs within one day do not open an issue", async () => {
  const state = stateWith(company("acme"));
  const gh = github();
  await run(state, 0, { acme: { ok: true, jobs: [] } });
  for (const days of [0.1, 0.2, 0.3, 0.4]) await run(state, days, { acme: fails });
  await sync(state, gh, 0.4);
  assert.deepEqual(gh.issues, []);
});

test("a board read long ago is not broken by a few failed runs on one day", async () => {
  const state = stateWith(company("acme"));
  const gh = github();
  await run(state, 0, { acme: { ok: true, jobs: [] } });
  for (const days of [10, 10.1, 10.2]) await run(state, days, { acme: fails });
  await sync(state, gh, 10.2);
  assert.deepEqual(gh.issues, []);
  await run(state, 11, { acme: fails });
  await sync(state, gh, 11);
  assert.equal(gh.issues.length, 1);
});

const broken = (slug, failures) => company(slug, { lastError: "HTTP 500", consecutiveFailures: failures });

test("the command in an issue keeps an odd board id in one argument", () => {
  const body = (slug) => issueBody(health(stateWith(broken(slug, 5)))[0]);
  const command = (id, fence = "```") =>
    `\n${fence}sh\nnode scripts/companies.js add <careers-or-board-url> --website <website> --id '${id}'\n${fence}\n`;
  assert.ok(body("Resolve AI").includes(command("ashby:Resolve AI")));
  assert.ok(body("o'x; id").includes(command("ashby:o'\\''x; id")));
  assert.ok(body("two  spaces | a `tick`").includes(command("ashby:two  spaces | a `tick`")));
  assert.ok(body("x".repeat(300)).includes(command(`ashby:${"x".repeat(300)}`)));
  assert.ok(body("a ```` b").includes(command("ashby:a ```` b", "`````")));
});

test("an issue closed as not planned stays closed", async () => {
  const state = stateWith(broken("acme", 5));
  const gh = github();
  await sync(state, gh, 5);
  Object.assign(gh.issues[0], { state: "closed", state_reason: "not_planned" });
  await sync(state, gh, 6);
  assert.equal(gh.issues.length, 1);
  assert.equal(gh.issues[0].state, "closed");
});

test("an outage opens a limited number of issues, the longest failures first", async () => {
  const state = stateWith(...Array.from({ length: MAX_OPEN + 5 }, (_, i) => broken(`c${i}`, 3 + i)));
  const gh = github();
  await sync(state, gh, 5);
  assert.equal(gh.issues.length, MAX_OPEN);
  assert.match(gh.issues[0].title, new RegExp(`c${MAX_OPEN + 4} `));
  await sync(state, gh, 6);
  assert.equal(gh.issues.length, MAX_OPEN, "the next run adds none");
});

test("an issue that could not be closed still counts as open", async () => {
  const others = Array.from({ length: MAX_OPEN - 1 }, (_, i) => broken(`c${i}`, 5));
  const gh = github();
  await sync(stateWith(broken("acme", 5), ...others), gh, 5);
  const state = stateWith(company("acme", { lastAtsSuccessAt: at(6) }), ...others, broken("next", 4));
  await assert.rejects(syncIssues(health(state), async (method, url, body) => {
    if (body?.state === "closed") throw new Error("HTTP 502");
    return gh.api(method, url, body);
  }, { now: at(6), log: () => {} }), /HTTP 502/);
  assert.equal(gh.issues.length, MAX_OPEN);
  await sync(state, gh, 6);
  assert.equal(gh.issues.filter((i) => i.state === "open").length, MAX_OPEN);
  assert.match(gh.issues.at(-1).title, /next/);
});

test("issues on a second page count, and other people's issues are left alone", async () => {
  const state = stateWith(broken("acme", 5));
  const gh = github();
  await sync(state, gh, 5);
  const { body } = gh.issues[0];
  for (let i = 0; i < 120; i++) gh.issues.push({ number: i + 2, state: "open", body, user: { login: "someone" } });
  await sync(state, gh, 6);
  assert.equal(gh.issues.length, 121);
  await run(state, 7, { acme: { ok: true, jobs: [] } });
  await sync(state, gh, 7);
  assert.deepEqual(gh.issues.filter((i) => i.state === "closed").map((i) => i.number), [1]);
});

test("a failed listing changes nothing, and one failed write does not stop the others", async () => {
  const state = stateWith(broken("acme", 5), broken("beta", 4));
  const down = github();
  await assert.rejects(syncIssues(health(state), async (method, ...rest) => {
    if (method === "GET") throw new Error("HTTP 502");
    return down.api(method, ...rest);
  }, { now: at(5), log: () => {} }), /HTTP 502/);
  assert.deepEqual(down.issues, []);

  const gh = github();
  await assert.rejects(syncIssues(health(state), async (method, url, body) => {
    if (body?.title?.includes("acme")) throw new Error("HTTP 403");
    return gh.api(method, url, body);
  }, { now: at(5), log: () => {} }), /company:ashby:acme: HTTP 403/);
  assert.deepEqual(gh.issues.map((i) => i.title), ["Board broken: beta (ashby)"]);
});
