import {
  importCaptureStatus,
  setImportCapturePaused,
} from "#lib/server/capture-queue.ts";
import { captureNext } from "#lib/server/capture.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ depends }) => {
  depends("app:capture-queue");
  return { queue: await importCaptureStatus() };
};

export const actions: Actions = {
  pause: async () => {
    await setImportCapturePaused(true);
  },
  resume: async () => {
    await setImportCapturePaused(false);
    void captureNext();
  },
};
