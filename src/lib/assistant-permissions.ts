export const assistantPermissions = [
  {
    scope: "read",
    label: "Read library, collections, saved articles, notes and highlights",
  },
  { scope: "save", label: "Save links to Read later" },
  { scope: "organize", label: "Add and remove tags" },
  { scope: "collections", label: "Manage collections and move bookmarks" },
  { scope: "cleanup", label: "Trash broken links and restore bookmarks" },
  { scope: "private-cleanup", label: "Trash suspected private links" },
  { scope: "feeds-read", label: "Read feeds and stored feed text" },
  { scope: "feed-save", label: "Save feed items to Read later" },
  { scope: "feed-status", label: "Mark feed items read or unread" },
];

export function requiredRead(scope: string) {
  return ["feeds-read", "feed-save", "feed-status"].includes(scope)
    ? "feeds-read"
    : "read";
}

export const scopes = assistantPermissions.map((item) => item.scope);

export function validScopes(values: string[]) {
  return (
    values.length > 0 &&
    new Set(values).size === values.length &&
    values.every(
      (scope) => scopes.includes(scope) && values.includes(requiredRead(scope)),
    )
  );
}
