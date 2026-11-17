export function libraryUrl({
  queue = false,
  query = "",
  tag = "",
  page = 1,
}: {
  queue?: boolean;
  query?: string;
  tag?: string;
  page?: number;
} = {}) {
  const params = new URLSearchParams();
  if (queue) params.set("view", "queue");
  if (query) params.set("q", query);
  if (tag) params.set("tag", tag);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/?${params}` : "/";
}

export function libraryReturn(input: unknown) {
  if (
    typeof input !== "string" || input.length > 1200 || !input.startsWith("/?")
  ) return "/";
  const params = new URLSearchParams(input.slice(2));
  return libraryUrl({
    queue: params.get("view") === "queue",
    query: (params.get("q") || "").slice(0, 300),
    tag: (params.get("tag") || "").slice(0, 40),
    page: Number(params.get("page")) || 1,
  });
}

export const snippetStart = "\uE000";
export const snippetEnd = "\uE001";
