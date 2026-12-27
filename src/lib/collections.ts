import { z } from "zod";

export const collectionId = z.union([z.literal(""), z.uuid()]);
export const collectionDepth = 24;
export const collectionInput = z.object({
  id: collectionId,
  parent: collectionId,
  name: z
    .string()
    .trim()
    .min(1, "Enter a collection name.")
    .max(160)
    .regex(/^[^\p{Cc}]+$/u, "Choose a valid collection name."),
  icon: z
    .string()
    .trim()
    .max(12)
    .regex(/^[^\p{Cc}]*$/u),
});
export type CollectionInput = z.infer<typeof collectionInput>;
export type Collection = {
  id: string;
  name: string;
  icon: string;
  parent_id: string | null;
  ancestors: string[];
  path: string[];
};

export function nestedCollectionCounts(
  items: Collection[],
  counts: Record<string, number>,
) {
  const nested: Record<string, number> = {};
  for (const item of items) {
    for (const ancestor of item.ancestors) {
      nested[ancestor] = (nested[ancestor] ?? 0) + (counts[item.id] ?? 0);
    }
  }
  return nested;
}

export function hiddenCollectionCount(total: number) {
  const extra = total - 8;
  return extra >= 3 ? extra : 0;
}

export function collectionChoices(items: Collection[], empty = "Unfiled") {
  return [
    { value: "", label: empty },
    ...items.map((item) => ({
      value: item.id,
      label: (item.icon ? item.icon + " " : "") + item.path.join(" › "),
    })),
  ];
}
