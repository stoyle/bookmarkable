import { test } from "node:test";
/// <reference lib="dom" />
import assert from "node:assert/strict";
import { extractPdfArticle } from "../src/lib/server/pdf-article.ts";

function pdf(...pages: string[]) {
  const encoder = new TextEncoder();
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages
      .map((_, index) => `${5 + index * 2} 0 R`)
      .join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Title (Reader PDF) /Author (Example Author) >>",
    ...pages.flatMap((text, index) => {
      const commands = text ? `BT /F1 12 Tf 50 700 Td (${text}) Tj ET\n` : "";
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${
          6 + index * 2
        } 0 R >>`,
        `<< /Length ${
          encoder.encode(commands).length
        } >>\nstream\n${commands}endstream`,
      ];
    }),
  ];
  let file = "%PDF-1.4\n";
  const offsets = ["0000000000 65535 f \n"];
  for (const [index, object] of objects.entries()) {
    offsets.push(
      `${encoder.encode(file).length.toString().padStart(10, "0")} 00000 n \n`,
    );
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = encoder.encode(file).length;
  file += `xref\n0 ${offsets.length}\n${offsets.join(
    "",
  )}trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { source: encoder.encode(file), url: "https://example.org/guide.pdf" };
}

test("PDF text reflows in Reader and is escaped as plain text", async () => {
  const article = await extractPdfArticle(pdf("A < B & C", "Second page"));
  assert.equal(article.title, "Reader PDF");
  assert.equal(article.byline, "Example Author");
  assert.equal(article.text, "A < B & C Second page");
  assert.equal(article.html, "<p>A &lt; B &amp; C</p><p>Second page</p>");
  assert.equal(article.originalHtml, null);
  assert.deepEqual(article.readerImages, []);
});

test("PDFs with no text and PDFs beyond the page limit fail clearly", async () => {
  await assert.rejects(extractPdfArticle(pdf("")), { code: "pdf_no_text" });
  await assert.rejects(
    extractPdfArticle(pdf(...Array<string>(101).fill("Page"))),
    { code: "pdf_too_long" },
  );
});
