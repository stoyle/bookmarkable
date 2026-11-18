import { ownerId, withLibrary } from "../src/lib/server/library-db.ts";

await withLibrary(ownerId, () => import("./bookmark_database.ts"));
