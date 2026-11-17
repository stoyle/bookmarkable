import { subscribeToBookmarks } from "#lib/server/bookmark-events.ts";
import type { RequestHandler } from "./$types";

const encoder = new TextEncoder();
const update = encoder.encode("data: bookmarks\n\n");
const heartbeat = encoder.encode(": keepalive\n\n");

export const GET: RequestHandler = ({ request }) => {
  let stop: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const unsubscribe = subscribeToBookmarks(() => {
        if ((controller.desiredSize ?? 0) > 0) controller.enqueue(update);
      });
      const timer = setInterval(() => {
        if ((controller.desiredSize ?? 0) > 0) controller.enqueue(heartbeat);
      }, 20_000);

      stop = () => {
        clearInterval(timer);
        unsubscribe();
        request.signal.removeEventListener("abort", abort);
      };
      function abort() {
        stop();
        controller.close();
      }

      controller.enqueue(heartbeat);
      if (request.signal.aborted) abort();
      else request.signal.addEventListener("abort", abort, { once: true });
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "X-Accel-Buffering": "no",
    },
  });
};
