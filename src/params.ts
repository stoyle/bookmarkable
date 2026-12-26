import { libraryViewForPath } from "#lib/library-url.ts";
import { z } from "zod";

export const params = {
  library: z
    .string()
    .refine((section) => libraryViewForPath(`/${section}`) !== undefined),
};
