import { healthViews } from "#lib/library-health.ts";
import { libraryHealth } from "#lib/server/library-health.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, depends }) => {
  depends("app:health");
  const report = await libraryHealth();
  const view =
    healthViews.find(({ id }) => id === url.searchParams.get("view"))?.id ??
      "gone";
  const counts = Object.fromEntries(
    healthViews.map(({ id }) => [id, report[id].length]),
  );
  const pages = Math.ceil(counts[view] / 25);
  const requested = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requested) && requested > 0
    ? Math.min(requested, pages || 1)
    : 1;
  const start = (page - 1) * 25;
  return {
    view,
    counts,
    page,
    pages,
    issues: view === "duplicates" ? [] : report[view].slice(start, start + 25),
    duplicates: view === "duplicates"
      ? report.duplicates.slice(start, start + 25)
      : [],
  };
};
