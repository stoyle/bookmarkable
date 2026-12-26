export function requestSlots(limit: number, perAccount = 1) {
  const accounts = new Map<string, number>();
  let active = 0;
  return (account: string) => {
    const count = accounts.get(account) ?? 0;
    if (active >= limit || count >= perAccount) return null;
    accounts.set(account, count + 1);
    active++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      active--;
      const remaining = (accounts.get(account) ?? 1) - 1;
      if (remaining) accounts.set(account, remaining);
      else accounts.delete(account);
    };
  };
}
