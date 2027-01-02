import { defineConfig } from "vitest/config";
import { LongestFirst } from "./scripts/test/longest-first.ts";

export default defineConfig({
  test: {
    projects: ["packages/*", "scripts"],
    passWithNoTests: true,
    sequence: { sequencer: LongestFirst },
  },
});
