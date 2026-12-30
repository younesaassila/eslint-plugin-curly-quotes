import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    dir: "tests",
    // ESLint's RuleTester relies on global `describe` and `it` functions.
    globals: true,
  },
});
