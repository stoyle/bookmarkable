import { env } from "node:process";
import pg from "pg";

type Subscriber = (revision: string) => void;

const subscribers = new Map<Subscriber, string>();
const revisions = new Map<string, string>();
const eventSource = crypto.randomUUID();
let nextRevision = 0;
let listener: pg.Client | undefined;
let ready = false;
let retry: ReturnType<typeof setTimeout> | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;

function revisionFor(owner: string) {
  const existing = revisions.get(owner);
  if (existing) return existing;

  const revision = `${eventSource}:${++nextRevision}`;
  if (revisions.size >= 512) revisions.delete(revisions.keys().next().value!);
  revisions.set(owner, revision);
  return revision;
}

function broadcast(owner?: string) {
  if (owner !== undefined) revisions.delete(owner);
  for (const [subscriber, userId] of subscribers) {
    if (owner === undefined || owner === userId) {
      subscriber(revisionFor(userId));
    }
  }
}

function closeListener() {
  const client = listener;
  listener = undefined;
  ready = false;
  revisions.clear();
  void client?.end().catch(() => {});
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
    closeListener();
    if (subscribers.size) retry = setTimeout(listen, 1000);
  }

  client.on("notification", (notice) => {
    if (ready && listener === client && notice.payload) {
      broadcast(notice.payload);
    }
  });
  client.on("error", disconnected);
  client.on("end", disconnected);
  void client.connect()
    .then(() => client.query("LISTEN bookmark_changes"))
    .then(() => {
      if (listener !== client) return;
      ready = true;
      broadcast();
    }, disconnected);
}

export function subscribeToBookmarks(userId: string, subscriber: Subscriber) {
  clearTimeout(idle);
  subscribers.set(subscriber, userId);
  if (ready) subscriber(revisionFor(userId));
  else listen();

  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size !== 0) return;
    clearTimeout(retry);
    // Keep LISTEN active while the browser renews its authenticated stream.
    idle = setTimeout(closeListener, 15_000);
    idle.unref();
  };
}
