import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

// Unit tests for server-side logic. They mock @/lib/db and @/lib/auth, so no
// database or Next.js runtime is needed: `npm test`.
export default defineConfig({
  test: {
    root,
    environment: "node",
    include: ["src/**/*.test.ts"],
    exclude: ["node_modules/**", "src/.next/**", ".next/**"],
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
