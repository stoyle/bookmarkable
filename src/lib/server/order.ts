import { createHash } from "node:crypto";

export function orderRevision(rows: { id: string }[]) {
  return createHash("sha256")
    .update(rows.map((row) => row.id).join(","))
    .digest("hex");
}

export function isCurrentOrder(
  rows: { id: string }[],
  ids: string[],
  revision: string,
) {
  const requested = new Set(ids);
  return (
    rows.length === ids.length &&
    requested.size === ids.length &&
    orderRevision(rows) === revision &&
    rows.every((row) => requested.has(row.id))
  );
}
