import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // "@/..." as in tsconfig.json, so a test can load app code that imports that way (tests/cards/edit-guard.test.ts).
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    // docs/link-panel is a separate project with its own tests.
    exclude: [...configDefaults.exclude, "docs/**"],
    // Keeps the computer usable while the tests run. No test starts a database (user, 25-Dec-26).
    maxWorkers: 4,
  },
});
