import { parentPort, workerData } from "node:worker_threads";
import { ImportFileError, parseImportFile } from "./import-file.ts";

export const importWorkerUrl = import.meta.url;

export type ImportResult =
  | { parsed: ReturnType<typeof parseImportFile>; error?: never }
  | { parsed?: never; error: string };

if (parentPort) {
  const { source, unread } = workerData;
  try {
    parentPort.postMessage({ parsed: parseImportFile(source, unread) });
  } catch (error) {
    if (!(error instanceof Error && error instanceof ImportFileError)) {
      throw error;
    }
    parentPort.postMessage({ error: error.message });
  }
}
