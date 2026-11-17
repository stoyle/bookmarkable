import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import {
  migrate,
  migrationDirectory,
  migrationFilename,
} from "./scripts/migrations.ts";

function watchMigrations(): Plugin {
  return {
    name: "bookmarkable-migrations",
    configureServer(server) {
      const directory = resolve(fileURLToPath(migrationDirectory));
      let pending = Promise.resolve();

      function apply(file: string) {
        if (
          dirname(file) !== directory || !migrationFilename.test(basename(file))
        ) return;
        pending = pending.then(async () => {
          if (await migrate()) server.ws.send({ type: "full-reload" });
        }).catch((error) => {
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

export default defineConfig({
  plugins: [
    watchMigrations(),
    sveltekit({
      adapter: adapter(),
      csp: {
        directives: {
          "object-src": ["none"],
          "script-src": ["self"],
          "base-uri": ["none"],
          "frame-ancestors": ["none"],
          "form-action": ["self"],
          "img-src": ["self", "https:", "http:"],
        },
      },
    }),
  ],
});
