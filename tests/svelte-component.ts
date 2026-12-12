import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { compile } from "svelte/compiler";
import { svelteClientUrl } from "./svelte-client.ts";

// Node defaults to Svelte's server runtime. Keep the two component graphs
// separate, including packages that re-export Svelte components from JS.
export async function loadComponent(
  filename: string,
  generate: "client" | "server",
) {
  const suffix = "?svelte=" + generate;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (!context.parentURL?.endsWith(suffix)) return next(specifier, context);
      if (specifier === "svelte" && generate === "client") {
        return { url: svelteClientUrl.href, shortCircuit: true };
      }
      const resolved = next(specifier, context);
      if (
        resolved.url.endsWith(".svelte") ||
        resolved.url.includes("/@lucide/svelte/")
      ) {
        return { ...resolved, url: resolved.url + suffix };
      }
      return resolved;
    },
    load(url, context, next) {
      if (!url.endsWith(".svelte" + suffix)) return next(url, context);
      const file = new URL(url);
      const { js } = compile(readFileSync(file, "utf8"), {
        filename: file.pathname,
        generate,
      });
      return { format: "module", source: js.code, shortCircuit: true };
    },
  });
  try {
    const url = new URL(`../src/lib/${filename}${suffix}`, import.meta.url);
    return (await import(url.href)).default;
  } finally {
    hooks.deregister();
  }
}
