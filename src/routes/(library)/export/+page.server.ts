import { libraryExportSize } from "#lib/server/library-export.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => {
  try {
    return { estimatedBytes: await libraryExportSize() };
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "57014"
    ) {
      return { estimatedBytes: null };
    }
    throw error;
  }
};
