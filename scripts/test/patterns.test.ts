// No pattern that a caller's, a model's or an imported file's text reaches
// grows faster than that text (card GV66): each one of core, the tag, the kit,
// the AI SDK adapter, ingest, the MCP server, the HTTP server, the pi
// extension, the gateway and the CLI's import is judged on texts made of its
// own pieces, in steps counted by scripts/pattern-steps.ts, so a busy machine
// makes it neither pass nor fail. One that stays past the line is named in
// EXCEPTIONS with its reason. The shell check's own are
// no-bypass-cost.test.ts's.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, test } from "vitest";
import { EXCEPTIONS, type Placed, pastLine, pastTheLine, placed } from "../pattern-steps.ts";

describe("what someone else's text reaches", () => {
  let all: Placed[] = [];
  beforeAll(() => {
    // Loaded by Node itself, in a process of its own: a package loaded before would build nothing again.
    const script = fileURLToPath(new URL("../pattern-steps.ts", import.meta.url));
    const list = execFileSync(process.execPath, [script, "--list"], {
      encoding: "utf8",
      maxBuffer: 1 << 26,
      stdio: ["ignore", "pipe", "ignore"],
    });
    all = (JSON.parse(list) as { where: string; source: string; flags: string }[]).map((p) => ({
      where: p.where,
      re: new RegExp(p.source, p.flags),
    }));
  });

  test("grows with the text alone", () => {
    // Each package is read, and what core builds as it loads.
    for (const from of [
      "packages/core/src/policy/secrets.ts (built)",
      "packages/ingest/src/readers/whatsapp.ts (built)",
      "packages/tag/src/",
      "packages/kit/src/",
      "packages/mcp/src/",
      "packages/server/src/",
      "packages/pi-extension/src/",
      "packages/gateway/src/",
      "packages/cli/src/import/",
    ])
      expect(
        all.some((p) => p.where.startsWith(from)),
        from,
      ).toBe(true);
    expect(pastTheLine(all)).toEqual([]);
  });

  test.each(EXCEPTIONS.map((e) => [`${e.file} ${e.begins}`, e] as const))(
    "is past the line still where an exception says so: %s",
    (_name, e) => {
      const named = all.filter(
        (p) => p.where.startsWith(e.file) && p.re.source.startsWith(e.begins),
      );
      expect(named.length).toBeGreaterThan(0);
      for (const p of named) expect(pastLine(p.re)).not.toBeNull();
    },
  );
});

test("a new pattern past the line is named, with its place and its text", () => {
  const source = "const a = 1;\nexport const trimmed = (s: string) => s.replace(/;+$/, '');\n";
  const [line, ...more] = pastTheLine(placed(["packages/core/src/new.ts"], () => source));
  expect(more).toEqual([]);
  expect(line).toMatch(/^packages\/core\/src\/new\.ts:2 grows 1[56]\.\d times from 256 to 1024/);
  expect(line).toContain("/;+$/");
});

// What stood in the code before the card, one of each shape: the judge finds
// every one, and would again were it put back.
const BEFORE: readonly RegExp[] = [
  /\b(?:reviewed|approved)\s+(?:it|this|this answer|the answer)\b[^.!?\n]*?\b(?:before|prior to)\b|\b(?:has|have|had)\s+(?:reviewed|approved)\s+(?:it|this)\b/i,
  /^\s*```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\s*```\s*$/,
  /([a-z]*)tokens/g,
  /([A-Z]+)([A-Z][a-z]{2,})/g,
  /(\b[A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|AUTH|CREDENTIALS?)[A-Za-z0-9_]*=)(?:'[^']*'|"[^"]*"|\S+)/gi,
  /^\s*(?:#+\s*)?(?:\*\*)?\s*Workflow\s+\d+\s*[:.]\s*(.*?)\s*(?:\*\*)?\s*$/i,
  /^\s*(?:\*\*)?Use when(?:\*\*)?\s*:\s*(.*?)\s*$/i,
  /<think>([\s\S]*?)<\/think>\s*<action>([\s\S]*?)<\/action>|<action>([\s\S]*?)<\/action>/g,
  /(?:^|\s)(?:wrote|schrieb|a écrit|escribió|ha scritto|schreef|skrev|kirjoitti|napisał)(?:\s.*)?\s?:\s*$/i,
  /<system-reminder>[\s\S]*?<\/system-reminder>/g,
  /<post-tool-use-hook>[\s\S]*?<\/post-tool-use-hook>/g,
  /^\[\s*(\d{1,4}[.\-/]\d{1,2}[.\-/]\d{1,4}(?:,\s*|\s+)\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[APap]\.?[Mm]\.?)?)\s*\]\s+([^:]{1,100}?):\s(.*)$/,
  /^(?:\[\s*\d{1,4}[.\-/]\d{1,2}[.\-/]\d{1,4}(?:,\s*|\s+)\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[APap]\.?[Mm]\.?)?\s*\]\s|\d{1,4}[.\-/]\d{1,2}[.\-/]\d{1,4}(?:,\s*|\s+)\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[APap]\.?[Mm]\.?)?\s+-\s)/,
  /^#{1,6}\s+(.+?)\s*#*\s*$/,
  /^\{\{[ \t]*[\w ().|]+[ \t]*}}$/,
  /^\$\{\{[ \t]*(?:(?:env|github|secrets|vars)(?:\.[A-Za-z]\w+)+[\w "'&./=|]*)[ \t]*}}$/,
  /.+EXAMPLE$/,
  /[a-z0-9-]*?api[a-z0-9-]*?:jar:/i,
  /; adoption dropped .*?; the plane narrows, never widens/gs,
  /\d+ projected (?:item|items) outside the reader's reach were not candidates/,
  /0+$/,
  /^-+|-+$/g,
  /\s*[,;]\s*/,
  /\s+#.*$/,
  // Past the line only when a line's end follows, which `.` does not match.
  /^(?:[-*+\u2022]|\d{1,3}[.)])\s+(.*)$/u,
  /^\[([^\]]*)\]\s*(?:-|\u2013|\u2014|:)\s*(.+)$/u,
  // Made of a letter the pool of samples lacks.
  /<@([UW][A-Z0-9]{2,})(?:\|[^>]*)?>/g,
];
test.each(BEFORE.map((re) => [String(re).slice(0, 90), re] as const))(
  "the judge finds what the card replaced: %s",
  (_name, re) => {
    expect(pastLine(re)?.ratio).toBeGreaterThan(14);
  },
);

// What it must not name: bounded repeats, a run read once, a mark that cannot be spelt two ways.
test.each([
  /\[[^[\]\n]{1,800}\]/g,
  /\s+/g,
  /(?<!\d)\d+ projected/,
  /\b(?=[A-Za-z0-9_]*?(?:KEY|TOKEN))[A-Za-z0-9_]+=/gi,
  /"[^"]*"/g,
  /:jar:(?<=api[a-z0-9-]*:jar:)/i,
  /^(?:[-*+\u2022]|\d{1,3}[.)])\s+(?!\s)(.*)$/u,
  /^\[([^\]]*)\]\s*(?:-|\u2013|\u2014|:)\s*(?!\s)(.+)$/u,
  // One beginning and one run: the run is read once.
  /foo\s*\n/,
])("the judge leaves %s", (re) => {
  expect(pastLine(re)).toBeNull();
});
