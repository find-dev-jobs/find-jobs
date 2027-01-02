// Show control characters as text rather than letting them change the terminal.
// Keep this separate from stats.js so it can be tested without loading pg.
function visibleText(value) {
  return String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, (ch) =>
    "\\x" + ch.charCodeAt(0).toString(16).padStart(2, "0")
  );
}

module.exports = { visibleText };
