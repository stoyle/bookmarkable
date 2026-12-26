import { Buffer } from "node:buffer";
import { env } from "node:process";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { marked } from "marked";

export const legalDocuments = [
  { slug: "terms", title: "Terms of service", variable: "LEGAL_TERMS" },
  { slug: "privacy", title: "Privacy notice", variable: "LEGAL_PRIVACY" },
  {
    slug: "cookies",
    title: "Cookies and browser storage",
    variable: "LEGAL_COOKIES",
  },
] as const;

let purifier: ReturnType<typeof createDOMPurify> | undefined;

export function renderLegalMarkdown(encoded?: string) {
  const value = encoded?.trim();
  if (
    !value ||
    value.length > 32_768 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  ) {
    return null;
  }

  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value) return null;

  let markdown: string;
  try {
    markdown = new TextDecoder("utf-8", { fatal: true }).decode(bytes).trim();
  } catch {
    return null;
  }
  if (!markdown) return null;

  const tokens = marked.lexer(markdown);
  // The page already has a heading for the policy title.
  if (tokens[0]?.type === "heading" && tokens[0].depth === 1) tokens.shift();
  purifier ??= createDOMPurify(new JSDOM("").window);
  const html = purifier.sanitize(marked.parser(tokens), {
    ALLOWED_TAGS: [
      "a",
      "blockquote",
      "br",
      "code",
      "del",
      "em",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "hr",
      "li",
      "ol",
      "p",
      "pre",
      "strong",
      "table",
      "tbody",
      "td",
      "th",
      "thead",
      "tr",
      "ul",
    ],
    ALLOWED_ATTR: ["href", "title", "start"],
    ALLOW_DATA_ATTR: false,
  });
  return html.trim() || null;
}

const renderedDocuments = new Map<
  (typeof legalDocuments)[number]["slug"],
  {
    encoded: string | undefined;
    document: { title: string; html: string | null };
  }
>();

export function loadLegalDocument(slug: string) {
  const document = legalDocuments.find((entry) => entry.slug === slug);
  if (!document) return null;
  const encoded = env[document.variable];
  const cached = renderedDocuments.get(document.slug);
  if (cached && cached.encoded === encoded) return cached.document;
  const rendered = {
    title: document.title,
    html: renderLegalMarkdown(encoded),
  };
  renderedDocuments.set(document.slug, { encoded, document: rendered });
  return rendered;
}
