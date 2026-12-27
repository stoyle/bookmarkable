import { z } from "zod";
import { libraryReturnFilters, libraryUrl } from "./library-url.ts";

export const savedSearchName = z
  .string()
  .transform((name) => name.replaceAll("\0", "").trim().toWellFormed())
  .pipe(
    z
      .string()
      .min(1, "Enter a name for the search.")
      .max(80, "Use up to 80 characters."),
  );

export function savedSearchPath(input: unknown) {
  const filters = libraryReturnFilters(input);
  if (!filters || filters.view === "trash") return null;
  const result = libraryUrl({ ...filters, pinPage: 1, older: false, page: 1 });
  return result === libraryUrl({ layout: filters.layout }) ||
    result.length > 8000
    ? null
    : result;
}
