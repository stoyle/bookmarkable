export function requestSlots(limit: number) {
  const active = new Set<string>();
  return (account: string) => {
    if (active.size >= limit || active.has(account)) return null;
    active.add(account);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      active.delete(account);
    };
  };
}
