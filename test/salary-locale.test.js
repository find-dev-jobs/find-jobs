const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const salaryModule = path.join(__dirname, "..", "scraper", "salary.js");

// Makes `locale` the default of toLocaleString, as on a computer that is set to it.
// LANG alone doesn't do that on every system.
const script = (locale) => `
  const original = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (locales = ${JSON.stringify(locale)}, options) {
    return original.call(this, locales, options);
  };
  const { salaryRange } = require(${JSON.stringify(salaryModule)});
  process.stdout.write(salaryRange(150000, 1250000, "USD", "year").salary);
`;

for (const locale of ["en-US", "de-DE", "en-IN", "ar-EG"]) {
  test(`a salary reads the same on a computer set to ${locale}`, () => {
    const run = spawnSync(process.execPath, ["-e", script(locale)], { encoding: "utf8" });
    assert.equal(run.stderr, "");
    assert.equal(run.stdout, "USD 150,000–1,250,000 / year");
  });
}
