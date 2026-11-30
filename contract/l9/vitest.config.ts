import path from "node:path";
import { defineConfig } from "vitest/config";

// The same tests as ../test, run against the Ledger 9 build: the compiled contract comes from ../build-l9 and the
// Compact runtime is 0.21 (this package's), not the Ledger 8 build and runtime 0.15 of the parent package.
const here = import.meta.dirname;
export default defineConfig({
  root: path.resolve(here, ".."),
  resolve: {
    alias: [
      { find: /^(\.\.\/)+build\/contract\/index\.js$/, replacement: path.resolve(here, "../build-l9-js/contract/index.js") },
      { find: /^@midnight-ntwrk\/compact-runtime$/, replacement: path.resolve(here, "runtime-compat.ts") },
    ],
  },
  test: { include: ["l9/test/**/*.test.ts"], testTimeout: 600_000, hookTimeout: 600_000 },
});
