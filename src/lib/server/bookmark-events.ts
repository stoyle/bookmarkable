import { env } from "node:process";
import pg from "pg";

const subscribers = new Map<() => void, string>();
let listener: pg.Client | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;

function broadcast(owner?: string) {
  for (const [subscriber, userId] of subscribers) {
    if (owner === undefined || owner === userId) subscriber();
  }
}

function close(client: pg.Client) {
  void client.end().catch(() => {});
}

function listen() {
  if (listener || subscribers.size === 0) return;
  const client = new pg.Client({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
    keepAlive: true,
  });
  listener = client;

  function disconnected() {
    if (listener !== client) return;
    listener = undefined;
    close(client);
    retry = setTimeout(listen, 1000);
  }

  client.on("notification", (notice) => {
    if (notice.payload) broadcast(notice.payload);
  });
  client.on("error", disconnected);
  client.on("end", disconnected);
  void client.connect()
    .then(() => client.query("LISTEN bookmark_changes"))
    .then(() => broadcast(), disconnected);
}

export function subscribeToBookmarks(userId: string, subscriber: () => void) {
  subscribers.set(subscriber, userId);
  listen();

  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size !== 0) return;
    clearTimeout(retry);
    if (listener) {
      const client = listener;
      listener = undefined;
      close(client);
    }
  };
}
