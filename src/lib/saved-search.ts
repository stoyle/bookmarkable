import { z } from "zod";
import {
  libraryReturn,
  libraryUrl,
  readLibraryFilters,
} from "./library-url.ts";

export const savedSearchName = z.string().transform((name) =>
  name.replaceAll("\0", "").trim().toWellFormed()
).pipe(
  z.string().min(1, "Enter a name for the search.").max(
    80,
    "Use up to 80 characters.",
  ),
);

export function savedSearchPath(input: unknown) {
  const path = libraryReturn(input);
  const filters = readLibraryFilters(new URLSearchParams(path.slice(2)));
  if (filters.view === "trash") return null;
  const result = libraryUrl({ ...filters, page: 1 });
  return result === libraryUrl() ? null : result;
}
