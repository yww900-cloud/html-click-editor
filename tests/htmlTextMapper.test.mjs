import assert from "node:assert/strict";
import test from "node:test";

import {
  applyTextEdits,
  createInstrumentedHtml,
  scanEditableTextNodes
} from "../src/htmlTextMapper.mjs";

test("scanEditableTextNodes finds visible text and preserves source ranges", () => {
  const html = "<h1>标题</h1><p>Hello <strong>world</strong></p>";

  const nodes = scanEditableTextNodes(html);

  assert.deepEqual(
    nodes.map((node) => ({
      id: node.id,
      start: node.start,
      end: node.end,
      raw: node.raw
    })),
    [
      { id: "t0", start: 4, end: 6, raw: "标题" },
      { id: "t1", start: 14, end: 20, raw: "Hello " },
      { id: "t2", start: 28, end: 33, raw: "world" }
    ]
  );
});

test("scanEditableTextNodes ignores whitespace and raw text blocks", () => {
  const html = [
    "<main>",
    "  <p>Readable text</p>",
    "  <script>const label = \"Do not edit\";</script>",
    "  <style>.x::before { content: \"Nope\"; }</style>",
    "  <textarea>Leave this alone</textarea>",
    "</main>"
  ].join("");

  const nodes = scanEditableTextNodes(html);

  assert.deepEqual(nodes.map((node) => node.raw), ["Readable text"]);
});

test("createInstrumentedHtml wraps editable text without changing untouched markup", () => {
  const html = '<p class="lead">Hello <em>world</em></p>';

  const { html: instrumentedHtml, nodes } = createInstrumentedHtml(html);

  assert.equal(nodes.length, 2);
  assert.equal(
    instrumentedHtml,
    '<p class="lead"><span class="hce-editable-text" data-hce-id="t0">Hello </span><em><span class="hce-editable-text" data-hce-id="t1">world</span></em></p>'
  );
});

test("applyTextEdits replaces only edited text ranges", () => {
  const html = '<article data-id="a1"><h1>标题</h1><p>有一个错别字。</p></article>';
  const nodes = scanEditableTextNodes(html);

  const updated = applyTextEdits(html, nodes, new Map([
    ["t1", "有一个正确字。"]
  ]));

  assert.equal(
    updated,
    '<article data-id="a1"><h1>标题</h1><p>有一个正确字。</p></article>'
  );
});

test("applyTextEdits escapes HTML in replacement text", () => {
  const html = "<p>Use brackets</p>";
  const nodes = scanEditableTextNodes(html);

  const updated = applyTextEdits(html, nodes, new Map([
    ["t0", "Use <safe> & quoted \"text\""]
  ]));

  assert.equal(updated, "<p>Use &lt;safe&gt; &amp; quoted \"text\"</p>");
});
