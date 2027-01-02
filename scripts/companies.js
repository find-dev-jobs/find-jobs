#!/usr/bin/env node
// Small local registry administration tool; does not deploy or publish changes.
const path = require("node:path");
const { BOARDS } = require("../scraper/boards");
const { detectAts, fetchCompany } = require("../scraper/ats");
const { resolveCareers } = require("../scraper/careers");
const { recordSuccess } = require("../scraper/registry-pipeline");
const { STATE_FILE, SEED_FILE, loadState, atomicJson, withStateLock, observeCompany, confirmDomain, atsEntry, domainOf, boardKey, seedPayload } = require("../scraper/registry");

function companySummary(state, name) {
  const companies = Object.values(state.companies);
  const identity = (c) => ({ id: c.id, company: c.company, key: c.key, domain: domainOf(c.meta.domain) });
  if (name) {
    const query = name.toLowerCase();
    return { matches: companies.filter((c) => c.company.toLowerCase().includes(query)).map(identity) };
  }
  return {
    companies: companies.length,
    connected: companies.filter((c) => c.key).length,
    unresolved: companies.filter((c) => !c.key).length,
    failing: companies.filter((c) => c.lastError).length,
    updatedAt: state.updatedAt,
    domainConflicts: companies.filter((c) => c.domainConflicts?.length).map((c) => ({
      ...identity(c), observations: c.domainConflicts,
    })),
  };
}

function companyForAdd(state, url, flags, now) {
  if (!url || !/^https?:\/\//i.test(url)) throw new Error("Provide a full HTTP(S) website or careers URL");
  const website = flags["--website"], id = flags["--id"];
  if (website && !domainOf(website)) throw new Error("Provide a valid --website");
  // A new domain and a new board cannot identify the old record. Never guess by name.
  let target;
  if (id) {
    if (!website) throw new Error("--id requires --website");
    if (!Object.hasOwn(state.companies, id)) throw new Error(`Unknown company: ${id}`);
    target = state.companies[id];
    const key = boardKey({ url });
    if (key && Object.values(state.companies).some((c) => c !== target && c.key === key)) {
      throw new Error(`Board ${key} already belongs to another company`);
    }
  }
  const ats = detectAts(url);
  const co = observeCompany(state, {
    company: target?.company || flags["--name"] || ats?.slug || domainOf(url), url,
    domain: domainOf(website || (!ats ? url : null)),
  }, { now, sourceUrl: url, target });
  if (!co) throw new Error("Company is excluded by scraper configuration");
  if (website) {
    confirmDomain(co, website, now);
    // Keep the supplied page for retry even if today's board check fails.
    co.careersUrl = url;
  }
  return co;
}

async function main() {
  const [command = "list", ...args] = process.argv.slice(2);
  const url = command === "add" ? args.shift() : null;
  if (command === "--help") {
    console.log("node scripts/companies.js list [--name <name>]\nnode scripts/companies.js seed\nnode scripts/companies.js export-seed\nnode scripts/companies.js add <website-or-careers-url> [--name <name>] [--website <url> [--id <company-id>]]\nImports and changes are local. export-seed writes config/companies.json for review and deployment.");
    return;
  }
  if (!["list", "seed", "export-seed", "add"].includes(command)) throw new Error("Unknown command; use --help");
  const flags = {};
  const allowed = command === "add" ? ["--name", "--website", "--id"] : command === "list" ? ["--name"] : [];
  for (let i = 0; i < args.length; i += 2) {
    if (!allowed.includes(args[i]) || !args[i + 1]) throw new Error("Unknown option or missing value; use --help");
    flags[args[i]] = args[i + 1];
  }
  return withStateLock(STATE_FILE, async () => {
    const state = await loadState(STATE_FILE, {
      resultsFile: path.join(__dirname, "../data/results.json"),
      descriptionsFile: path.join(__dirname, "../data/descriptions.json"), boards: BOARDS,
    });
    if (command === "add") {
      const website = flags["--website"];
      const now = new Date().toISOString();
      const co = companyForAdd(state, url, flags, now);
      const { candidates, errors } = await resolveCareers(co);
      co.lastRepairAt = now;
      let verified = false;
      for (const candidate of candidates) {
        const key = `${candidate.ats}:${candidate.slug}`;
        const existing = Object.values(state.companies).find((c) => c.id !== co.id && c.key === key);
        if (existing) {
          if (flags["--id"]) throw new Error(`Board ${key} already belongs to ${existing.company}`);
          if (website) confirmDomain(existing, website, now);
          else existing.meta.domain ||= co.meta.domain;
          existing.sources = [...new Set([...existing.sources, ...co.sources])];
          if (!co.lastSuccessAt) delete state.companies[co.id];
          await atomicJson(STATE_FILE, state);
          console.log(`Already tracking ${existing.company}: ${key}`);
          return;
        }
        const result = await fetchCompany({ ...atsEntry(co), ...candidate, key });
        if (!result.ok) { errors.push(result.reason); continue; }
        co.key = key; co.ats = candidate.ats; co.slug = candidate.slug; co.careersUrl = candidate.url;
        recordSuccess(co, result, now);
        verified = true;
        break;
      }
      if (verified) {
        co.repairError = null;
        console.log(`${co.company}: ${co.key}, ${co.lastJobs.length} matching jobs`);
      } else {
        co.repairError = errors.join("; ") || "No supported careers board found";
        const status = co.lastSuccessAt ? `kept ${co.key}` : "saved for retry";
        console.log(`${co.company}: ${status} (${co.repairError})`);
      }
    }
    if (command === "seed" || command === "add") await atomicJson(STATE_FILE, state);
    if (command === "export-seed") {
      const seed = seedPayload(state);
      const companies = seed.companies;
      await atomicJson(SEED_FILE, seed, 2);
      console.log(`Exported ${companies.length} companies to config/companies.json (no jobs or descriptions).`);
    } else if (command !== "add") {
      console.log(JSON.stringify(companySummary(state, flags["--name"]), null, 2));
    }
  });
}
if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });
module.exports = { main, companySummary, companyForAdd };
