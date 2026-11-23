export function formatDeploymentTime(timestamp: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(Date.parse(timestamp));
}
