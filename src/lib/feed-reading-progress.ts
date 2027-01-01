import { writable } from "svelte/store";
import { z } from "zod";

interface ReadingState {
  id: string;
  read: boolean;
}

const batchLimit = 30;
const markedItems = z.array(z.uuid());

async function writeReadingState(ids: string[], read: boolean) {
  const body = new URLSearchParams({ state: read ? "read" : "unread" });
  for (const id of ids) body.append("item", id);
  const response = await fetch("/feeds/reading/items", {
    method: "POST",
    body,
    keepalive: true,
  });
  if (!response.ok) throw new Error("Couldn’t save reading status.");
  return markedItems.parse(await response.json());
}

export function readingProgress(write = writeReadingState) {
  const pending = new Map<string, { read: boolean; initial: boolean }>();
  const saved = new Map<string, boolean>();
  let unreadChange = 0;
  let saving: Promise<void> | undefined;
  let failed = false;
  const status = writable({ unreadChange, failed });
  const report = () => status.set({ unreadChange, failed });

  function setRead(items: readonly ReadingState[], read: boolean) {
    const previous = unreadChange;
    for (const item of items) {
      const current =
        pending.get(item.id)?.read ?? saved.get(item.id) ?? item.read;
      if (current === read) continue;
      pending.set(item.id, { read, initial: item.read });
      unreadChange += read ? -1 : 1;
    }
    if (previous !== unreadChange) report();
  }

  function save(retry = false) {
    if (saving) return saving;
    if ((failed && !retry) || !pending.size) return Promise.resolve();
    saving = flush().finally(() => {
      saving = undefined;
    });
    return saving;
  }

  async function flush() {
    try {
      if (failed) {
        failed = false;
        report();
      }
      while (pending.size) {
        const first = pending.values().next().value;
        if (!first) break;
        const { read } = first;
        const ids: string[] = [];
        for (const [id, state] of pending) {
          if (state.read === read) ids.push(id);
          if (ids.length === batchLimit) break;
        }
        const marked = new Set(await write(ids, read));
        const previous = unreadChange;
        for (const id of ids) {
          const latest = pending.get(id);
          if (!latest) continue;
          if (marked.has(id)) {
            if (read === latest.initial) saved.delete(id);
            else saved.set(id, read);
          }
          // Scrolling in the other direction can supersede an in-flight write.
          if (latest.read !== read) continue;
          pending.delete(id);
          if ((saved.get(id) ?? latest.initial) !== read) {
            unreadChange += read ? 1 : -1;
          }
        }
        if (previous !== unreadChange) report();
      }
    } catch {
      failed = true;
      report();
    }
  }

  async function finish(items: readonly ReadingState[]) {
    setRead(items, true);
    await save(true);
    return !failed;
  }

  return { subscribe: status.subscribe, setRead, save, finish };
}
