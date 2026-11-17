import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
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
