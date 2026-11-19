export const tourSteps = ["welcome", "save", "read", "find"] as const;

export function tourStep(value: string | null) {
  return tourSteps.find((step) => step === value) ?? tourSteps[0];
}

export function tourPath(step: (typeof tourSteps)[number], replay = false) {
  const query = new URLSearchParams();
  if (step !== "welcome") query.set("step", step);
  if (replay) query.set("replay", "1");
  return query.size ? `/onboarding?${query}` : "/onboarding";
}
