// The README's recording of the terminal interface (`make tui-video`,
// packages/cli/scripts/tui-video.ts, card README): the script's recording,
// made again into a temporary workspace, is the committed
// docs/design/tui-video.svg byte for byte, so a TUI change that moves a frame
// is caught here and the recording is made again with it. It lasts 20 to 45
// seconds, ends on quit's summary, names no folder of this machine, and holds
// still for a viewer who asks for reduced motion.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEMP_PREFIX } from "../../scripts/tui-screens.ts";
import { OUT, record, standIns, svgOf } from "../../scripts/tui-video.ts";

describe("make tui-video", () => {
  it("records the session byte for byte as committed, 20 to 45 seconds, ending on the session's commands", async () => {
    const temp = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    const work = join(temp, "work");
    try {
      const frames = await record(work);
      const seconds = frames.reduce((n, f) => n + f.hold, 0) / 1000;
      expect(seconds).toBeGreaterThanOrEqual(20);
      expect(seconds).toBeLessThanOrEqual(45);
      const all = frames.map((f) => f.text).join("\n");
      for (const shown of [
        "Read and explain",
        "Explain a read",
        "Events naming this item",
        "Test a policy",
        "cases passed",
        "unsigned",
      ])
        expect(all, shown).toContain(shown);
      const last = frames.at(-1)?.text ?? "";
      expect(last).toContain("# engram tui: the commands this session ran");
      expect(last).toContain("engram policy test suite.yaml");
      expect(last).toContain("engram log verify --db engram.db  # exit 3");
      const svg = svgOf(frames);
      expect(svg).not.toContain(work);
      expect(svg).toContain("prefers-reduced-motion");
      expect(svg).toBe(readFileSync(OUT, "utf8"));
      expect(existsSync(join(work, "home", ".engram", "tui.json"))).toBe(false);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }, 120_000);

  it("writes each random digest as the same stand-in wherever it appears, and leaves other text alone", () => {
    const a = "a".repeat(64);
    const b = "b".repeat(64);
    const frame = (text: string) => ({
      rows: [
        [
          {
            col: 0,
            width: text.length,
            text,
            fg: undefined,
            bg: undefined,
            bold: false,
            dim: false,
            italic: false,
            underline: false,
            inverse: false,
          },
        ],
      ],
      hold: 100,
      caption: "",
      text,
    });
    const [one, two] = standIns([frame(`log ${a} head ${b}`), frame(`root ${b} id 0123abcd`)]);
    const first = one?.text.split(" ") ?? [];
    expect(first[1]).not.toBe(a);
    expect(first[3]).not.toBe(b);
    expect(two?.text).toBe(`root ${first[3]} id 0123abcd`);
    expect(one?.rows[0]?.[0]?.text).toBe(one?.text);
  });
});
