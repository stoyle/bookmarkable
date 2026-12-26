export const tourSteps = ["welcome", "save", "read", "feeds", "find"] as const;

export function tourStep(value: string | null) {
  return tourSteps.find((step) => step === value) ?? tourSteps[0];
}

export function tourPath(step: (typeof tourSteps)[number], replay = false) {
  const query = new URLSearchParams();
  if (step !== "welcome") query.set("step", step);
  if (replay) query.set("replay", "1");
  return query.size ? `/onboarding?${query}` : "/onboarding";
}

export const onboardingReturnKey = "bookmarkable.onboarding-return";

export function onboardingReturn(value: string | null, origin: string) {
  if (
    !value?.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return null;
  }
  const url = URL.parse(value, origin);
  if (
    !url ||
    url.origin !== origin ||
    url.pathname.startsWith("//") ||
    ["/onboarding", "/login", "/auth"].includes(
      url.pathname.replace(/\/+$/, ""),
    )
  )
    return null;
  return url.pathname + url.search + url.hash;
}
