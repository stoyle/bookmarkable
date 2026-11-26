import { requestSlots } from "./request-slots.ts";

// Leave capacity in the main database pool for signed-in requests.
export const publicWriteSlot = requestSlots(3, 2);

export function requestRateLimit(
  total: number,
  perAddress: number,
  windowMs: number,
) {
  const requests = new Map<string, number>();
  let remaining = total;
  let resetsAt = 0;
  return (address: string, now = Date.now()) => {
    if (now >= resetsAt) {
      remaining = total;
      resetsAt = now + windowMs;
      requests.clear();
    }
    const used = requests.get(address) ?? 0;
    if (!remaining || used >= perAddress) return true;
    remaining--;
    requests.set(address, used + 1);
    return false;
  };
}

export async function readPublicRequestText(
  request: Request,
  maxBytes: number,
  deadline = AbortSignal.timeout(10_000),
): Promise<{ text: string } | { status: 408 | 413 }> {
  if (Number(request.headers.get("content-length")) > maxBytes) {
    return { status: 413 };
  }
  const signal = AbortSignal.any([request.signal, deadline]);
  if (signal.aborted) return { status: 408 };
  const reader = request.body?.getReader();
  if (!reader) return { text: "" };
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  // The Node adapter drains unread bytes after sending the response. Cancelling
  // its stream would destroy the connection before the response can be sent.
  const stop = () => reader.releaseLock();
  signal.addEventListener("abort", stop, { once: true });
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return { text: text + decoder.decode() };
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) return { status: 413 };
      text += decoder.decode(chunk.value, { stream: true });
    }
  } catch (error) {
    if (signal.aborted) return { status: 408 };
    throw error;
  } finally {
    signal.removeEventListener("abort", stop);
    reader.releaseLock();
  }
}
