import { subscribeToBookmarks } from "#lib/server/bookmark-events.ts";
import type { RequestHandler } from "./$types";

const encoder = new TextEncoder();
const heartbeat = encoder.encode(": keepalive\n\n");

export const GET: RequestHandler = ({ locals, request, url }) => {
  const account = locals.account;
  if (!account) return new Response(null, { status: 401 });
  let stop: () => void;
  let sentRevision =
    request.headers.get("last-event-id") ?? url.searchParams.get("since");
  let pendingRevision: string | undefined;
  function sendUpdate(controller: ReadableStreamDefaultController<Uint8Array>) {
    if (!pendingRevision || (controller.desiredSize ?? 0) <= 0) return;
    if (pendingRevision !== sentRevision) {
      sentRevision = pendingRevision;
      controller.enqueue(
        encoder.encode(`id: ${sentRevision}\ndata: bookmarks\n\n`),
      );
    }
    pendingRevision = undefined;
  }
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(heartbeat);
      const unsubscribe = subscribeToBookmarks(account.id, (revision) => {
        pendingRevision = revision;
        sendUpdate(controller);
      });
      const timer = setInterval(() => {
        if ((controller.desiredSize ?? 0) > 0) controller.enqueue(heartbeat);
      }, 20_000);
      const reconnect = setTimeout(() => {
        stop();
        controller.close();
      }, 60_000);

      stop = () => {
        clearInterval(timer);
        clearTimeout(reconnect);
        unsubscribe();
        request.signal.removeEventListener("abort", abort);
      };
      function abort() {
        stop();
        controller.close();
      }

      if (request.signal.aborted) abort();
      else request.signal.addEventListener("abort", abort, { once: true });
    },
    pull: sendUpdate,
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
};
