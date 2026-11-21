import { Worker } from "node:worker_threads";
import { ImportFileError } from "./import-file.ts";
import type { ImportResult } from "./import-worker.ts";

export async function parseImport(
  source: string,
  unread: boolean,
  signal: AbortSignal,
) {
  const { importWorkerUrl } = await import("./import-worker.ts");
  signal.throwIfAborted();
  const worker = new Worker(new URL(importWorkerUrl), {
    workerData: { source, unread },
  });
  let cancel: (() => void) | undefined;
  try {
    const result = await new Promise<ImportResult>((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", () => reject(new Error("Bookmark import stopped.")));
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
    });
    if (result.error !== undefined) throw new ImportFileError(result.error);
    return result.parsed;
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    await worker.terminate();
  }
}
