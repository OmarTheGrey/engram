// A git call killed by a signal, the timeout's above all, is reported as a
// kill and not as git's own exit 128 (docs/log/2026-12-21-residue-rows-failure-
// letta-exit-128.md: a commit slowed past the limit under machine load read
// "git commit failed (exit 128): no message"). A fake runner stands in for the
// killed git, so no test waits for the limit.
import { describe, expect, test } from "vitest";
import { GIT_TIMEOUT_MS, type GitOptions, gitFailure, runGit } from "../../src/letta/git.ts";
import { createLettaAdapter } from "../../src/letta/index.ts";
import { freshLettaRepo, item } from "./helpers.ts";

const empty = Buffer.alloc(0);

describe("gitFailure", () => {
  test("a git that exits by itself is reported by its code and its message", () => {
    expect(gitFailure({ code: 128, stdout: empty, stderr: "fatal: bad object\n" })).toBe(
      "(exit 128): fatal: bad object",
    );
    expect(gitFailure({ code: 1, stdout: empty, stderr: "" })).toBe("(exit 1): no message");
  });

  test("a kill for the timeout names the signal and the limit", () => {
    expect(GIT_TIMEOUT_MS).toBe(60_000);
    expect(
      gitFailure({ code: 128, stdout: empty, stderr: "", signal: "SIGTERM", timedOut: true }),
    ).toBe("(killed by SIGTERM after the 60-second limit): no message");
  });

  test("any other kill names its signal, never exit 128", () => {
    const message = gitFailure({ code: 128, stdout: empty, stderr: "", signal: "SIGKILL" });
    expect(message).toBe("(killed by SIGKILL): no message");
    expect(message).not.toContain("exit 128");
  });
});

describe("the adapter's error for a killed commit", () => {
  /** git as usual, except that `commit` comes back killed for the timeout. */
  const commitTimesOut = (args: readonly string[], options: GitOptions) =>
    args.includes("commit")
      ? Promise.resolve({
          code: 128,
          stdout: empty,
          stderr: "",
          signal: "SIGTERM" as const,
          timedOut: true,
        })
      : runGit(args, options);

  test("names the timeout kill", async () => {
    const root = await freshLettaRepo();
    const adapter = await createLettaAdapter({ root, gitRunner: commitTimesOut });
    const error = (await adapter.write(item(1)).catch((e: Error) => e)) as Error;
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain(
      "git commit failed (killed by SIGTERM after the 60-second limit)",
    );
    expect(error.message).not.toContain("exit 128");
  });
});
