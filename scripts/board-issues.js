#!/usr/bin/env node
// Keeps one GitHub issue per board that keeps failing: opens it, updates it, and closes
// it when the board can be read again. Run by deploy.yml after the scrape.
//
//   GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/name node scripts/board-issues.js
const { STATE_FILE, DAY, due, readJson, validateState } = require("../scraper/registry");
const { boardHealth, code, day } = require("../scraper/health");

const LABEL = "board broken";
const AUTHOR = "github-actions[bot]";
// Runs follow every push as well as the schedule, so a busy afternoon can hold many:
// a board has to fail for a day, too, before it is called broken.
const FAILED_RUNS = 3;
// A whole ATS going down must not fill the issue list.
const MAX_OPEN = 20;

const marker = (id) => `<!-- board: ${encodeURIComponent(id)} -->`;
function boardOf(issue) {
  const m = /^<!-- board: (\S+) -->/.exec(issue.body || "");
  return m && decodeURIComponent(m[1]);
}

// Unlike code(), this changes nothing in the text: the command has to work as it is.
function block(command) {
  const fence = "`".repeat(Math.max(3, ...(command.match(/`+/g) || []).map((run) => run.length + 1)));
  return `${fence}sh\n${command}\n${fence}`;
}

function howToFix(board) {
  if (board.kind === "company") {
    // An id can hold a space or a quote: it comes from the address of the board.
    const id = `'${board.companyId.replaceAll("'", "'\\''")}'`;
    return "Find where the company lists its jobs today and post the link here. " +
      "If the board still opens in a browser, its format may have changed: the adapters are in `scraper/ats.js`.\n\n" +
      "With the new link, a maintainer can run this on the saved state of the scheduled runs, " +
      "as `docs/operations.md` says under \"When a board breaks\":\n\n" +
      block(`node scripts/companies.js add <careers-or-board-url> --website <website> --id ${id}`);
  }
  return board.id.startsWith("portfolio:")
    ? "Open the page in a browser. If it has moved, correct its address in `scraper/india.js`; if it has changed, `scraper/portfolio.js` reads it."
    : "Open the board in a browser. If it has moved, correct its host in `scraper/boards.js`; if it has changed, `scraper/scraper.js` reads it.";
}

function issueBody(board) {
  const link = /^https?:\/\/[^\s<>`]+$/.test(board.url || "") ? `, <${board.url}>` : "";
  return [
    marker(board.id),
    board.lastSuccessAt
      ? "The scraper can no longer read this board. What it found there earlier is still listed on the site."
      : "The scraper has never been able to read this board.",
    "",
    `- **Board:** ${code(board.key || board.name)} (${board.source})${link}`,
    `- **Last error:** ${code(board.error)}`,
    `- **Failed runs in a row:** ${board.failures}`,
    `- **Last read:** ${day(board.lastSuccessAt)}`,
    "",
    `**To fix it:** ${howToFix(board)}`,
    "",
    "This text is rewritten after every run, and the issue closes by itself once the board can be read. To stop it from coming back, close it as not planned.",
  ].join("\n");
}

const isBroken = (board, now) => board.failures >= FAILED_RUNS && due(board.failingSince, DAY, now);

/** Brings the issues in line with `boards` (boardHealth). `api(method, path, body)` is the repository's REST API. */
async function syncIssues(boards, api, { now = new Date().toISOString(), log = console.log } = {}) {
  const issues = new Map();
  for (let page = 1, size = 100; size === 100; page++) {
    const found = await api("GET", `/issues?labels=${encodeURIComponent(LABEL)}&state=all&per_page=100&page=${page}`);
    size = found.length;
    // Newest first, so the first issue met for a board is its current one.
    for (const issue of found) {
      const id = issue.user?.login === AUTHOR && !issue.pull_request && boardOf(issue);
      if (id && !issues.has(id)) issues.set(id, issue);
    }
  }

  const errors = [];
  async function attempt(name, work) {
    try { await work(); } catch (err) { errors.push(`${name}: ${err.message}`); }
  }
  const byId = new Map(boards.map((b) => [b.id, b]));
  let open = 0;
  for (const [id, issue] of issues) {
    if (issue.state !== "open") continue;
    open++;
    const board = byId.get(id);
    if (board?.error) {
      const body = issueBody(board);
      if (body !== issue.body) await attempt(`#${issue.number}`, () => api("PATCH", `/issues/${issue.number}`, { body }));
      continue;
    }
    await attempt(`#${issue.number}`, async () => {
      await api("PATCH", `/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
      open--;
      log(`Closed #${issue.number}: ${id}`);
      await api("POST", `/issues/${issue.number}/comments`, {
        body: board ? `The scraper read this board again on ${day(board.lastSuccessAt)}.` : "The scraper no longer reads this board.",
      });
    });
  }

  const waiting = boards
    .filter((b) => isBroken(b, now) && issues.get(b.id)?.state !== "open" && issues.get(b.id)?.state_reason !== "not_planned")
    .sort((a, b) => b.failures - a.failures);
  const next = waiting.slice(0, Math.max(0, MAX_OPEN - open));
  if (next.some((b) => !issues.has(b.id))) {
    try { await api("POST", "/labels", { name: LABEL, color: "d93f0b", description: "The scraper keeps failing to read this board" }); }
    catch (err) { if (err.status !== 422) throw err; } // it exists
  }
  for (const board of next) {
    await attempt(board.id, async () => {
      const old = issues.get(board.id), body = issueBody(board);
      const issue = old
        ? await api("PATCH", `/issues/${old.number}`, { state: "open", body })
        : await api("POST", "/issues", { title: `Board broken: ${board.name.replace(/\s+/g, " ").slice(0, 100)} (${board.source})`, body, labels: [LABEL, "area: scraper"] });
      log(`${old ? "Reopened" : "Opened"} #${issue.number}: ${board.id}`);
    });
  }
  if (waiting.length > next.length) log(`${waiting.length - next.length} more broken boards wait: at most ${MAX_OPEN} issues are open at once.`);
  if (errors.length) throw new Error(errors.join("\n"));
}

function githubApi({ GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_API_URL: base = "https://api.github.com" }) {
  if (!token || !repo) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are required");
  return async (method, path, body) => {
    const res = await fetch(`${base}/repos/${repo}${path}`, {
      method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000),
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" },
    });
    if (!res.ok) throw Object.assign(new Error(`${method} ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`), { status: res.status });
    return res.json();
  };
}

async function main() {
  const state = validateState(await readJson(STATE_FILE));
  await syncIssues(boardHealth(state), githubApi(process.env));
}

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });
module.exports = { syncIssues, issueBody, LABEL, FAILED_RUNS, MAX_OPEN };
