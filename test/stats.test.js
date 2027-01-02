const test = require("node:test");
const assert = require("node:assert/strict");
const { safeText, pad } = require("../scripts/stats");

test("safeText turns escape codes, newlines, carriage returns, and control bytes into visible text", () => {
  const input = "a\x1b[31mred\x1b[0m\nb\rc\td\x00e\x7f\x9b";
  const output = safeText(input);
  assert.equal(output, "a\\x1b[31mred\\x1b[0m\\nb\\rc\\td\\x00e\\x7f\\x9b");
  assert.doesNotMatch(output, /[\x00-\x1f\x7f-\x9f]/);
});

test("safeText leaves normal text, accents, and emoji unchanged", () => {
  const input = "José Álvarez — Senior Engineer 🚀 👍";
  assert.equal(safeText(input), input);
});

test("pad escapes control characters before truncating and padding", () => {
  const value = "Acme\x1b[2J\nInc.";
  const padded = pad(value, 14);
  assert.equal(padded, "Acme\\x1b[2J\\… ");
  assert.doesNotMatch(padded, /[\x00-\x1f\x7f-\x9f]/);
});
