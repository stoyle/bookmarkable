import { youtubePlayers } from "./src/lib/youtube.ts";
import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
const run = promisify(execFile);

function watchMigrations(): Plugin {
  return {
    name: "bookmarkable-migrations",
    configureServer(server) {
      const directory = resolve(
        fileURLToPath(new URL("./migrations/", import.meta.url)),
      );
      const devUser = process.env.BOOKMARKABLE_DEV_USER;
      if (
        devUser &&
        devUser !== "off" &&
        !["localhost", "127.0.0.1", "::1"].includes(
          String(server.config.server.host),
        )
      ) {
        throw new Error(
          "Development users require a loopback-bound Vite server.",
        );
      }
      let pending = Promise.resolve();

      function apply(file: string) {
        if (
          dirname(file) !== directory ||
          !/^\d+_.*\.sql$/.test(basename(file))
        )
          return;
        pending = pending
          .then(async () => {
            const { stdout } = await run("dbmate", [
              "--migrations-dir",
              directory,
              "--no-dump-schema",
              "migrate",
            ]);
            if (stdout.trim()) server.config.logger.info(stdout.trim());
            server.ws.send({ type: "full-reload" });
          })
          .catch((error) => {
            server.config.logger.error(`Migration failed: ${String(error)}`);
          });
      }

      server.watcher.add(directory).on("add", apply).on("change", apply);
      server.middlewares.use((_request, _response, next) => {
        void pending.then(() => next());
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  build: { license: { fileName: "third-party-licenses.md" } },
  plugins: [
    watchMigrations(),
    sveltekit({
      adapter: adapter(),
      csp: {
        directives: {
          "default-src": ["self"],
          "object-src": ["none"],
          "script-src": ["self"],
          "style-src": ["self"],
          // SvelteKit's live region uses one fixed, visually hidden style.
          "style-src-attr": [
            "unsafe-hashes",
            "sha256-S8qMpvofolR8Mpjy4kQvEm7m1q8clzU4dfDH0AmvZjo=",
          ],
          "font-src": ["self"],
          "connect-src":
            command === "serve"
              ? ["self", "ws://127.0.0.1:*", "ws://localhost:*"]
              : ["self"],
          "frame-src": ["self", ...Object.values(youtubePlayers)],
          "base-uri": ["none"],
          "frame-ancestors": ["none"],
          "form-action": ["self"],
          // Direct Reader needs publisher images. The server adds a narrower policy for the other modes.
          "img-src": ["self", "data:", "https:", "http:"],
        },
      },
    }),
  ],
}));
