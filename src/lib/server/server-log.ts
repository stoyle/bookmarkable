type Fields = Record<string, unknown>;
type Level = "info" | "warn" | "error";

export function logServer(level: Level, event: string, fields: Fields = {}) {
  console[level](
    JSON.stringify({
      ...fields,
      time: new Date().toISOString(),
      level,
      event,
    }),
  );
}

const errorTypes = new Set([
  "AbortError",
  "AggregateError",
  "DatabaseError",
  "Error",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TimeoutError",
  "TypeError",
]);

export function errorDetails(error: unknown): {
  type: string;
  code?: string;
  frames?: string[];
  column?: string;
} {
  if (!(error instanceof Error)) return { type: "NonError" };
  const type = errorTypes.has(error.name) ? error.name : "Error";
  const code =
    "code" in error &&
    typeof error.code === "string" &&
    /^(?:[A-Z0-9]{5}|E(?:ACCES|AGAIN|CONNABORTED|CONNREFUSED|CONNRESET|HOSTUNREACH|NETUNREACH|NOTFOUND|PIPE|TIMEDOUT))$/.test(
      error.code,
    )
      ? error.code
      : undefined;
  // Keep code locations while dropping exception messages, function names,
  // untrusted URLs and absolute filesystem paths.
  const frames = (error.stack ?? "")
    .split("\n")
    .slice(1)
    .flatMap((line) => {
      const frame =
        /^\s+at (?:[^()]+ \()?((?:file:\/\/\/|\/)[^\r\n]+|node:[^()\s]+):(\d+):(\d+)\)?$/.exec(
          line,
        );
      if (!frame) return [];
      const [, path, row, column] = frame;
      const location =
        /\/(src|build|\.svelte-kit)\/([\w./()[\]@+-]+\.[cm]?[jt]s)$/.exec(path);
      if (location) return [`${location[1]}/${location[2]}:${row}:${column}`];
      if (/^node:[\w/.-]+$/.test(path)) return [`${path}:${row}:${column}`];
      return [];
    })
    .slice(0, 8);
  const column =
    code === "42703"
      ? /^column "([a-z_][a-z0-9_]{0,62})" does not exist$/.exec(
          error.message,
        )?.[1]
      : undefined;
  return { type, code, frames, ...(column ? { column } : {}) };
}

export function logServerError(
  event: string,
  error: unknown,
  fields: Fields = {},
) {
  logServer("error", event, { ...fields, error: errorDetails(error) });
}
