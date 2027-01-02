const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { visibleText } = require("../scripts/stats-format");

test("shows control characters as visible text and leaves ordinary names alone", () => {
  assert.equal(visibleText("A\x1b[31m\nB\r\t\x00\x7f\x85\x9b"),
    "A\\x1b[31m\\x0aB\\x0d\\x09\\x00\\x7f\\x85\\x9b");
  assert.equal(visibleText("José 名字 🧑‍💻"), "José 名字 🧑‍💻");
  const codes = [...Array.from({ length: 32 }, (_, i) => i),
    ...Array.from({ length: 33 }, (_, i) => i + 127)];
  assert.equal(visibleText(String.fromCharCode(...codes)),
    codes.map((i) => "\\x" + i.toString(16).padStart(2, "0")).join(""));
});

// Exercise the actual report with synthetic SELECT results, without installing pg
// or letting the script connect to a database or invoke the AWS CLI.
const overview = { users: 1, accounts: 1, clicks: 1, jobs_clicked: 1, named: 1, hearted: 0, clicking_users: 1, unattributed: 0 };
const account = { email: "A\x1b@example.invalid", name: "José\n🙂", clicks: 1, jobs: 1, resumes: 1, browsers: 1 };
const totals = { runs: 1, people: 1, pairs: 1, jobs: 1, resumes: 1, avg_score: 80, limit_days: 0, unlocks: 1, ups: 1, downs: 0, changed: 0, first_day: "first\rday" };
const person = { ...totals, email: "M\r@example.invalid", last_run: 0 };
const day = { day: "match\nday", runs: 1, people: 1 };
const band = { band: "B\x07", ups: 1, downs: 0 };
const recent = [
  { rating: "up", score: 80, company: "Recent\tCo", title: "Recent\x1bTitle" },
  { rating: "up", score: 80, job_id: "Recent\rID" },
];
const unlock = { rating: 5, email: "U\n@example.invalid", message: "Unlock\0note\nline " + "x".repeat(120) };
const format = { format: "PDF\x7f", total: 1, active: 1, deleted: 0, kept: 0 };
const funnel = { uploaders: 1, before_sign_in: 0, ran: 1, ran_twice: 0, once: 1, two_to_five: 0, six_plus: 0 };
const user = { name: "1234567890123\nabc", country: "\x1b", clicks: 1, jobs: 1 };
const jobs = [
  { people: 1, clicks: 1, company: "Top\x85Co", title: "Top\x9bTitle" },
  { people: 1, clicks: 1, job_id: "Top\rID" },
];
const pay = { shown: 1, answered: 1, yes: 0, no: 1 };
const payDay = { day: "pay\tday", shown: 1, yes: 0, no: 1 };
const feedback = [
  { message: "Gate\rnote\nline " + "x".repeat(160), page: "feedback-gate" },
  { message: "Pay\x1bnote", page: "pay-intent" },
];
const results = [[overview], [account], [totals], [person], [day], [band], recent, [unlock],
  [format], [funnel], [user], jobs, [pay], [payDay], feedback];

async function report(args = []) {
  const lines = [];
  const errors = [];
  let queries = 0;
  let closed = false;
  const mockProcess = { argv: ["node", "stats.js", ...args], env: { PGHOST: "synthetic" } };
  const source = fs.readFileSync(path.join(__dirname, "../scripts/stats.js"), "utf8");
  await vm.runInNewContext(source, {
    process: mockProcess,
    console: { log: (line) => lines.push(line), error: (line) => errors.push(line) },
    require(name) {
      if (name === "./stats-format") return { visibleText };
      if (name === "child_process") return { execFileSync() { throw new Error("Unexpected AWS CLI call"); } };
      if (name === "../aws/lambda/node_modules/pg") return {
        Pool: class {
          async query() {
            assert.ok(queries < results.length, "Unexpected query");
            return { rows: results[queries++] };
          }
          async end() { closed = true; }
        },
      };
      if (name === "../aws/lambda/db-tls.cjs") return { sslFor: () => false };
      throw new Error("Unexpected module: " + name);
    },
  });
  assert.deepEqual(errors, []);
  assert.equal(mockProcess.exitCode, undefined);
  assert.equal(queries, results.length);
  assert.equal(closed, true);
  return lines;
}

test("escapes text in every report section before truncation and padding", async () => {
  const lines = await report();
  const output = lines.join("\n");
  assert.doesNotMatch(output, /[\x00-\x09\x0b-\x1f\x7f-\x9f]/);
  for (const value of [
    "A\\x1b@example.invalid", "José\\x0a🙂", "M\\x0d@example.invalid", "first\\x0dday",
    "match\\x0aday", "B\\x07", "Recent\\x09Co", "Recent\\x1bTitle", "Recent\\x0dID",
    "U\\x0a@example.invalid", "PDF\\x7f", "pay\\x09day", "Pay\\x1bnote",
    "Top\\x85Co", "Top\\x9bTitle", "Top\\x0dID",
  ]) assert.ok(output.includes(value), value);

  // The escaped name should occupy exactly its original 16-character column,
  // and feedback should still be clipped to the original displayed limits.
  assert.ok(output.includes("1234567890123\\… \\x… "));
  const unlockLine = lines.find((line) => line.includes("Unlock"));
  const unlockText = "Unlock\\x00note\\x0aline ";
  assert.ok(unlockLine.endsWith(unlockText + "x".repeat(120 - unlockText.length)));
  const gateLine = lines.find((line) => line.includes("Gate"));
  const gateText = "Gate\\x0dnote\\x0aline ";
  assert.ok(gateLine.endsWith(gateText + "x".repeat(160 - gateText.length)));
});

test("JSON report keeps the original stored values", async () => {
  const lines = await report(["--json"]);
  assert.deepEqual(JSON.parse(lines.join("\n")), {
    overview,
    accounts: [account],
    matching: { totals, people: [person], days: [day], bands: [band], recent, unlockFeedback: [unlock] },
    resumes: { formats: [format], funnel },
    users: [user],
    topJobs: jobs,
    pay: { totals: pay, days: [payDay], feedback },
  });
});
