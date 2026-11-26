import { strict as assert } from "node:assert";
import { Buffer } from "node:buffer";
import {
  loadLegalDocument,
  renderLegalMarkdown,
} from "../src/lib/server/legal-documents.ts";

function encoded(text: string) {
  return Buffer.from(text).toString("base64");
}

Deno.test("policy documents preserve Unicode, Markdown structure and links", () => {
  const html = renderLegalMarkdown(encoded(
    "# Privacy notice\n\n## Bruk og lagring\n\n- Les om **pålogging**.\n- [Kontakt](mailto:help@example.org)",
  ));
  assert.ok(html);
  assert.doesNotMatch(html, /<h1>/);
  assert.match(html, /<h2>Bruk og lagring<\/h2>/);
  assert.match(html, /<li>Les om <strong>pålogging<\/strong>\./);
  assert.match(html, /href="mailto:help@example.org"/);
});

Deno.test("policies strip active HTML and embedded resources", () => {
  const html = renderLegalMarkdown(encoded(
    `[Unsafe](javascript:alert%281%29)
<img src="https://example.org/pixel">
<iframe src="https://example.org/iframe"></iframe>
<script>alert(1)</script>

<p style="background:url(https://example.org/pixel)" onclick="alert(1)">Text</p>`,
  ));
  assert.ok(html);
  assert.match(html, /<p>Text<\/p>/);
  assert.doesNotMatch(html, /javascript:|<img|<iframe|<script|style=|onclick=/);
});

Deno.test("known missing policies have a placeholder and unknown slugs do not", () => {
  assert.equal(renderLegalMarkdown(undefined), null);
  assert.equal(renderLegalMarkdown("not base64"), null);
  assert.equal(renderLegalMarkdown(encoded(" \n ")), null);
  assert.equal(renderLegalMarkdown(encoded("x".repeat(24_577))), null);
  assert.equal(renderLegalMarkdown("/w=="), null);
  assert.equal(loadLegalDocument("unknown"), null);

  const original = Deno.env.get("LEGAL_COOKIES");
  try {
    Deno.env.delete("LEGAL_COOKIES");
    assert.deepEqual(loadLegalDocument("cookies"), {
      title: "Cookies and browser storage",
      html: null,
    });
    Deno.env.set("LEGAL_COOKIES", encoded("Cookie text."));
    const rendered = loadLegalDocument("cookies");
    assert.equal(rendered?.html, "<p>Cookie text.</p>");
    assert.equal(loadLegalDocument("cookies"), rendered);
    Deno.env.set("LEGAL_COOKIES", encoded("Updated cookie text."));
    assert.equal(
      loadLegalDocument("cookies")?.html,
      "<p>Updated cookie text.</p>",
    );
  } finally {
    if (original === undefined) Deno.env.delete("LEGAL_COOKIES");
    else Deno.env.set("LEGAL_COOKIES", original);
  }
});
