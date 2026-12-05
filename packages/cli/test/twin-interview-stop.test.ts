// Card TW9: `engram twin interview` stops on ctrl+c as on /quit. main.ts
// turns a SIGINT into `io.stop`, so the interview closes its input when the
// signal is aborted and ends with what was answered, never waiting on stdin.
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { cli, REPO, tempDir } from "./helpers.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");

describe("engram twin interview and ctrl+c", () => {
  it("ends with the summary when stopped, though stdin never ends", async () => {
    const dir = await tempDir();
    const stdin = new PassThrough();
    const stop = new AbortController();
    stop.abort();
    const r = await cli(
      [
        ...["twin", "interview", "--root", await tempDir(), "--owner", "dana"],
        ...["--db", join(dir, "engram.db"), "--policy", TWIN],
      ],
      { stdin, stop: stop.signal },
    );
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("stopped: 0 of 13 answered");
    expect(r.out).toContain("nothing is shared until you grant it");
  });
});
