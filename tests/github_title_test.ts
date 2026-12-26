import { test } from "node:test";
import assert from "node:assert/strict";
import { bookmarkTitle } from "../src/lib/bookmark-title.ts";
import { githubItemTitle } from "../src/lib/github-title.ts";
import { extractLiveArticle } from "../src/lib/server/article.ts";
import {
  readBookmarkMetadata,
  readLinkPreview,
} from "../src/lib/server/link-preview.ts";

const issue = "https://github.com/example/project/issues/123#issuecomment-456";
const pullRequest = "https://github.com/example/project/pull/42";

test("GitHub issue and PR titles put the repository and number first", () => {
  assert.equal(
    githubItemTitle(
      issue,
      "Fix startup · Issue #123 · example/project · GitHub",
    ),
    "example/project #123 · Fix startup",
  );
  assert.equal(
    githubItemTitle(
      pullRequest,
      "Fix startup · Pull Request #42 · Example/Project",
    ),
    "example/project #42 · Fix startup",
  );
  assert.equal(
    githubItemTitle(issue, "example/project #123 · Fix startup"),
    "example/project #123 · Fix startup",
  );
  assert.equal(bookmarkTitle("", issue), "example/project #123");
  assert.equal(bookmarkTitle("My own label", issue), "My own label");
  assert.equal(githubItemTitle(issue, "GitHub"), "example/project #123");
  assert.equal(
    githubItemTitle("https://github.com/example/project", "Title"),
    null,
  );
  assert.equal(
    githubItemTitle(issue.replace("github.com", "github.com.example"), "Title"),
    null,
  );
});

test("GitHub preview, bookmark metadata and Reader use the same title", () => {
  const page = {
    url: issue,
    contentType: "text/html; charset=utf-8",
    source: new TextEncoder().encode(`
      <title>GitHub</title>
      <meta property="og:title" content="Startup &amp; shutdown · Issue #123 · example/project">
      <meta property="og:site_name" content="GitHub">
      <main><article><p>${"A useful description of the issue. ".repeat(
        25,
      )}</p></article></main>`),
  };
  const expected = "example/project #123 · Startup & shutdown";
  assert.equal(readLinkPreview(page).title, expected);
  assert.equal(readBookmarkMetadata(page).title, expected);
  assert.equal(extractLiveArticle(page).title, expected);
});
