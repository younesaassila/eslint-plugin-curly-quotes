import { defineConfig } from "tsdown";

// The oldest Node.js version the output must support is read from `engines.node` in package.json.
export default defineConfig({
  entry: "src/index.ts",
  format: "cjs",
  fixedExtension: false, // Output `.js` instead of `.cjs`.
  dts: true,
  minify: true,
});
