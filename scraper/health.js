// How each board is doing, read from the saved scraper state. The run summary in
// Actions (scrape.js) and the `board broken` issues (scripts/board-issues.js) share it.

const { BOARDS } = require("./boards");
const { INDIA_PORTFOLIOS } = require("./india");
const { isBlockedCompany } = require("./match");

/**
 * One entry per board the scraper reads: investor boards, Indian portfolio pages and
 * company boards. `stale` means the last attempt failed and what an earlier one found
 * is still listed; `failed` means the board has never been read. Boards nobody has
 * tried yet are left out.
 */
function boardHealth(state, { boards = BOARDS, portfolios = INDIA_PORTFOLIOS } = {}) {
  const out = [];
  function add(board, saved, lastSuccessAt, jobs) {
    const error = saved?.lastError || null;
    if (!error && !lastSuccessAt) return;
    out.push({
      ...board, lastSuccessAt: lastSuccessAt || null, error,
      status: !error ? "ok" : lastSuccessAt ? "stale" : "failed",
      failures: error ? saved.consecutiveFailures || 1 : 0, failingSince: (error && saved.failingSince) || null,
      roles: jobs && jobs.map((j) => j.job_id),
    });
  }
  for (const [id, cfg] of Object.entries(boards)) {
    if (!cfg.platform) continue;
    const board = state.boards[id];
    add({ id: `board:${id}`, kind: "investor", source: cfg.platform, name: id, url: `https://${cfg.host}` },
      board, board?.lastSuccessAt, board?.jobs || []);
  }
  for (const [id, cfg] of Object.entries(portfolios)) {
    const firm = state.portfolio?.firms?.[id];
    // A portfolio page lists companies, not roles.
    add({ id: `portfolio:${id}`, kind: "investor", source: "portfolio page", name: cfg.name, url: cfg.portfolio },
      firm, firm?.lastDiscoveryAt, null);
  }
  for (const co of Object.values(state.companies)) {
    if (!co.key || isBlockedCompany({ company: co.company, domain: co.meta.domain, slug: co.slug })) continue;
    // Until its own board has been read, a company's rows are an investor board's.
    add({ id: `company:${co.id}`, kind: "company", source: co.ats, name: co.company, key: co.key, companyId: co.id, url: co.careersUrl },
      co, co.lastAtsSuccessAt, co.lastAtsSuccessAt ? co.lastJobs : []);
  }
  return out;
}

// Names and errors come from other people's sites; as code they cannot mention anyone,
// link anywhere or break a table.
const code = (text) => `\`${String(text).replace(/[`|\s]+/g, " ").trim().slice(0, 200)}\``;
const day = (at) => (at ? at.slice(0, 10) : "never");

function rolesBySource(list) {
  const out = new Map();
  for (const { source, roles } of list) {
    if (!roles) continue;
    if (!out.has(source)) out.set(source, new Set());
    for (const id of roles) out.get(source).add(id);
  }
  return out;
}

const KINDS = { investor: ["Investor boards", "Platform"], company: ["Company boards", "ATS"] };

function table(kind, before, after) {
  const [title, column] = KINDS[kind];
  const was = rolesBySource(before), is = rolesBySource(after);
  const missing = (from, other) => [...(from || [])].filter((id) => !other?.has(id)).length;
  const rows = [...new Set([...after, ...before].map((b) => b.source))].sort().map((source) => {
    const count = (status) => after.filter((b) => b.source === source && b.status === status).length;
    const roles = was.has(source) || is.has(source)
      ? [missing(is.get(source), was.get(source)), missing(was.get(source), is.get(source))] : ["–", "–"];
    return [source, count("ok"), count("stale"), count("failed"), ...roles];
  });
  const total = [1, 2, 3, 4, 5].map((i) => rows.reduce((sum, row) => sum + (Number(row[i]) || 0), 0));
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const out = [
    `### ${title}`, "",
    line([column, "OK", "Stale", "Failed", "Roles added", "Roles removed"]),
    "|---|--:|--:|--:|--:|--:|",
    ...rows.map(line), line(["**All**", ...total]), "",
  ];
  const broken = after.filter((b) => b.error).sort((a, b) => b.failures - a.failures);
  if (broken.length) out.push(
    `<details><summary>${broken.length} not read</summary>`, "",
    line(["Board", column, "Failed runs in a row", "Last read", "Error"]), "|---|---|--:|---|---|",
    ...broken.map((b) => line([code(b.name), b.source, b.failures, day(b.lastSuccessAt), code(b.error)])), "", "</details>", "",
  );
  return out;
}

/** The run summary, as Markdown. `before` and `after` are boardHealth() around the run. */
function healthSummary({ title, kinds, before, after, ms }) {
  const s = Math.round(ms / 1000);
  return [
    `## ${title}: ${Math.floor(s / 60)}m ${s % 60}s`, "",
    "Stale: this could not be read, and what was found earlier is still listed. Failed: it has never been read.", "",
    ...kinds.flatMap((kind) => table(kind, before.filter((b) => b.kind === kind), after.filter((b) => b.kind === kind))),
  ].join("\n") + "\n";
}

module.exports = { boardHealth, healthSummary, code, day };
