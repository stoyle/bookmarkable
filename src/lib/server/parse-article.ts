import { Worker } from "node:worker_threads";
import { addAbortListener } from "node:events";
import { ArchiveRestrictionError } from "./article-archive.ts";
import { TextArticleError } from "./article.ts";
import type {
  ArticleReply,
  ArticleResults,
  ArticleWork,
} from "./article-worker.ts";
import { PdfArticleError } from "./pdf-article.ts";
import { maxArticleBytes, PublicDownloadError } from "./public-url.ts";

type Parsed = ArticleResults[keyof ArticleResults];
type Job = {
  request: ArticleWork;
  signal: AbortSignal;
  resolve: (article: Parsed) => void;
  reject: (error: unknown) => void;
  dispose: () => void;
};

// Keep a large publisher DOM from consuming the server's entire JS heap.
const resourceLimits = {
  maxOldGenerationSizeMb: 192,
  maxYoungGenerationSizeMb: 16,
};
const foreground: Job[] = [];
const background: Job[] = [];
const maxQueuedBytes = 32 * 1024 * 1024;
const maxQueuedJobs = 24;

function hasQueueSpace(request: ArticleWork, lowPriority: boolean) {
  // Leave room for one full-size reader request during a feed refresh or import.
  const limit = lowPriority ? maxQueuedJobs - 1 : maxQueuedJobs;
  if (foreground.length + background.length >= limit) return false;
  let bytes = request.page.source.byteLength;
  for (const job of foreground) bytes += job.request.page.source.byteLength;
  for (const job of background) bytes += job.request.page.source.byteLength;
  return bytes <= maxQueuedBytes - (lowPriority ? maxArticleBytes : 0);
}

let working = false;
let worker: Worker | undefined;

export function parseArticle<K extends ArticleWork["kind"]>(
  request: Extract<ArticleWork, { kind: K }> & { kind: K },
  signal?: AbortSignal,
  lowPriority?: boolean,
): Promise<ArticleResults[K]>;
export async function parseArticle(
  request: ArticleWork,
  signal?: AbortSignal,
  lowPriority = false,
): Promise<Parsed> {
  const timeout = AbortSignal.timeout(12_000);
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  deadline.throwIfAborted();
  if (!hasQueueSpace(request, lowPriority)) {
    throw new PublicDownloadError("reader_busy", "The reader is busy.");
  }
  const queue = lowPriority ? background : foreground;
  return await new Promise((resolve, reject) => {
    const listener = addAbortListener(deadline, () => {
      const index = queue.indexOf(job);
      if (index >= 0) queue.splice(index, 1);
      reject(deadline.reason);
    });
    const job: Job = {
      request,
      signal: deadline,
      resolve,
      reject,
      dispose: () => listener[Symbol.dispose](),
    };
    queue.push(job);
    void drain();
  });
}

async function drain() {
  if (working) return;
  working = true;
  try {
    for (
      let job = foreground.shift() ?? background.shift();
      job;
      job = foreground.shift() ?? background.shift()
    ) {
      job.dispose();
      try {
        job.signal.throwIfAborted();
        const { articleWorkerUrl } = await import("./article-worker.ts");
        job.signal.throwIfAborted();
        const current =
          worker ?? new Worker(new URL(articleWorkerUrl), { resourceLimits });
        if (!worker) {
          worker = current;
          const forget = () => {
            if (worker === current) worker = undefined;
          };
          current.on("error", forget);
          current.once("exit", forget);
        }
        current.ref();
        try {
          job.resolve(unpack(await send(current, job)));
        } catch (error) {
          const exhaustedMemory =
            error instanceof Error &&
            "code" in error &&
            error.code === "ERR_WORKER_OUT_OF_MEMORY";
          // Release the old worker's heap before starting the next job.
          if (job.signal.aborted || exhaustedMemory) {
            worker = undefined;
            await current.terminate();
          }
          if (exhaustedMemory) {
            throw new PublicDownloadError(
              "article_memory_limit",
              "This page exceeded the reader’s processing limit.",
            );
          }
          throw error;
        } finally {
          current.unref();
        }
      } catch (error) {
        job.reject(error);
      }
    }
  } finally {
    working = false;
  }
}

async function send(current: Worker, job: Job) {
  const result = Promise.withResolvers<ArticleReply>();
  const abort = addAbortListener(job.signal, () =>
    result.reject(job.signal.reason),
  );
  const exit = () => result.reject(new Error("Article worker stopped."));
  current.once("message", result.resolve);
  current.once("error", result.reject);
  current.once("exit", exit);
  try {
    job.signal.throwIfAborted();
    current.postMessage(job.request);
    return await result.promise;
  } finally {
    abort[Symbol.dispose]();
    current.off("message", result.resolve);
    current.off("error", result.reject);
    current.off("exit", exit);
  }
}

function unpack(reply: ArticleReply) {
  if ("article" in reply) return reply.article;
  const { failure, code, message = "", hostname } = reply;
  if (code && failure === "publisher") {
    if (hostname && reply.bookmarkTitle) {
      throw new ArchiveRestrictionError(code, hostname, reply.bookmarkTitle);
    }
    throw new PublicDownloadError(code, message, hostname);
  }
  if (code && failure === "text") {
    throw new TextArticleError(code, message, hostname);
  }
  if (
    code === "pdf_no_text" ||
    code === "pdf_too_long" ||
    code === "pdf_unreadable"
  ) {
    throw new PdfArticleError(code);
  }
  throw new Error("No readable article was found.");
}
