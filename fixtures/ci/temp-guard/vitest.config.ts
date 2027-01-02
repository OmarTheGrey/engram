// A fixture vitest project for scripts/test/temp.test.ts: the shared settings,
// as every project has them, over *.fixture.ts alone, so no normal project and
// no `make test` picks it up.
import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";
import { timeouts } from "../../../vitest.shared.ts";

/** The files in the order of their names, since state-2 is to run after state-1. */
class ByName extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    return [...files].sort((a, b) => a.moduleId.localeCompare(b.moduleId));
  }
}

export default defineConfig({
  test: {
    ...timeouts,
    include: ["*.fixture.ts"],
    maxWorkers: 1,
    sequence: { sequencer: ByName },
  },
});
