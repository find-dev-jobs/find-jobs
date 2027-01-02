const test = require("node:test");
const assert = require("node:assert/strict");
const { toDisplayHtml, toPlainText, shardOf, groupByShard } = require("../shared/description");

test("keeps Ashby's paragraph-wrapped list items as list items", () => {
  const html = toDisplayHtml('<p style="x"><strong>We expect you to:</strong></p><ul><li><p>Write Rust</p></li><li><p>Ship it</p></li></ul>');
  assert.equal(html, "<p><strong>We expect you to:</strong></p><ul><li>Write Rust</li><li>Ship it</li></ul>");
});

test("closes a loose heading before a list item, even when the item is empty", () => {
  assert.equal(toDisplayHtml("<ul><h3>Benefits<li></li><li>Health</li></ul>"),
    "<ul><h4>Benefits</h4><li>Health</li></ul>");
});

test("closes a loose heading and its inline tags before the list ends", () => {
  assert.equal(toDisplayHtml("<ol><h2><b>Benefits</ol>Health"),
    "<ol><h3><strong>Benefits</strong></h3></ol><p>Health</p>");
});

test("decodes Greenhouse's entity-encoded markup", () => {
  assert.equal(toDisplayHtml("&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;"), "<p>Build &amp; ship</p>");
});

test("drops scripts, attributes, unsafe links and unknown tags but keeps their text", () => {
  const html = toDisplayHtml('<div onclick="x"><script>alert(1)</script><span>Hi</span> <a href="javascript:alert(1)">bad</a> <a href="https://ok.example/">ok</a><img src=x onerror=alert(1)></div>');
  assert.equal(html, '<p>Hi bad <a href="https://ok.example/">ok</a></p>');
});

test("turns plain text into paragraphs and lists", () => {
  assert.equal(toDisplayHtml("About us\n\n- one\n- two"), "<p>About us</p><ul><li>one</li><li>two</li></ul>");
});

test("returns empty for nothing to show", () => {
  assert.equal(toDisplayHtml(""), "");
  assert.equal(toDisplayHtml("<p> </p><ul><li></li></ul>"), "");
});

test("plain text for the model keeps one item per line", () => {
  assert.equal(toPlainText("<p><strong>Skills</strong></p><ul><li>Rust &amp; Go</li><li>SQL</li></ul>"), "Skills\n\n- Rust & Go\n- SQL");
});

test("shards are stable three-digit hex and group by shard", () => {
  assert.match(shardOf("acme_ashby_123"), /^[0-9a-f]{3}$/);
  assert.equal(shardOf("acme_ashby_123"), shardOf("acme_ashby_123"));
  const grouped = groupByShard({ a: "1", b: "2" });
  assert.equal(grouped[shardOf("a")].a, "1");
});

test("drops deeply nested empty formatting without losing the surrounding text", () => {
  const empty = "<strong>".repeat(10000) + "<br>" + "</strong>".repeat(10000);
  const start = performance.now();
  assert.equal(toDisplayHtml(`<p>Build ${empty}software</p>`), "<p>Build software</p>");
  assert.ok(performance.now() - start < 1000, "cleaning 170 KB took over a second");
});

test("bounds description size and nesting even when there is little visible text", () => {
  assert.equal(toDisplayHtml("<p>Start</p>" + "<br>".repeat(150000)), "");
  const nested = (tag) => `<${tag}>`.repeat(200) + "text" + `</${tag}>`.repeat(200);
  for (const tag of ["strong", "ul"]) {
    const html = toDisplayHtml(nested(tag));
    assert.ok(html.includes("text"));
    assert.equal(html.split(`<${tag}>`).length - 1, 64);
    assert.equal(html.split(`</${tag}>`).length - 1, 64);
  }
});

test("trims breaks exposed by empty elements and preserves spaces inside links", () => {
  const html = toDisplayHtml('<p><b> <i><br></i> </b> <br>A<br><br><br>B<i></i> <br></p><a href="https://example.org/"> link </a>');
  assert.equal(html, '<p>A<br><br>B</p><p><a href="https://example.org/"> link </a></p>');
});

test("closing a flattened tag leaves the outer formatting in place", () => {
  const open = "<b>".repeat(64);
  const close = "</b>".repeat(64);
  assert.equal(toDisplayHtml(open + "<b>one</b> two" + close), toDisplayHtml(open + "one two" + close));
  const lists = "<ul>".repeat(64);
  assert.equal(toDisplayHtml(lists + "<ul></ul><li>tail</li>"), toDisplayHtml(lists + "<li>tail</li>"));
});

test("flattened list items stay separate inside a deeply nested list", () => {
  const lists = "<ul><li>".repeat(64);
  const items = "<ul><li>one</li><li>two</li></ul>";
  assert.equal(toDisplayHtml(lists + "before" + items + "after"),
    toDisplayHtml(lists + "before<br>one<br>two<br>after"));
});

function checkNestedList(items, expected) {
  const before = "<ul><li>".repeat(64) + "before";
  const after = "after" + "</li></ul>".repeat(64);
  assert.equal(toDisplayHtml(before + items + after), before + expected + after);
}

test("closing a flattened list ends its last item even without a closing li", () => {
  checkNestedList("<ul><li>one<li>two</ul>", "<br>one<br>two<br>");
  checkNestedList("<ol><li>one<li><em>two</ol>", "<br>one<br><em>two</em><br>");
});

test("a loose heading ends before flattened list items", () => {
  const open = "<ul>".repeat(64);
  const close = "</ul>".repeat(64);
  const html = "<h3>Benefits<ul><li>Health</li><li>Dental</li></ul>After";
  assert.equal(toDisplayHtml(open + html + close),
    open + "<h4>Benefits</h4><li>Health<br>Dental<br>After</li>" + close);
});

test("loose text in a flattened list is an implicit item", () => {
  checkNestedList("<ul>one</ul>", "<br>one<br>");
  checkNestedList("<ol><b>one</b><ul>two</ul>three</ol>", "<br><strong>one</strong><br>two<br>three<br>");
  checkNestedList("<ul><p>one</p></ul>", "<br>one<br>");
});

test("empty flattened lists add no separators", () => {
  checkNestedList("<ul></ul>", "");
  checkNestedList("<ul><ol></ol></ul>", "");
  checkNestedList("<ol> <li><br></li> </ol>", "");
  checkNestedList("<ul><li><em></em></li></ul>", "");
  checkNestedList("<ul>one</ul><ol><li><br></li></ol>", "<br>one<br>");
  checkNestedList("<ul><li><br></li><li>one</li></ul>", "<br>one<br>");
});

test("an unclosed flattened tag does not extend a link past its closing tag", () => {
  const open = "<b>".repeat(63);
  const close = "</b>".repeat(63);
  const clean = (text) => toDisplayHtml(open + text + close);
  assert.equal(clean('<a href="https://example.org/">link<em>more</a> outside'),
    clean('<a href="https://example.org/">linkmore</a> outside'));
  assert.equal(clean('<a href="https://example.org/">link<i>more</a><em>next</em> outside'),
    clean('<a href="https://example.org/">linkmore</a><em>next</em> outside'));
});
