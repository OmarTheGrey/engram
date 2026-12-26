// Card GV24's review: the Govern console's coverage register
// (docs/design/govern-console.md, "Every route, tool and command"). Every
// route of the HTTP API, every MCP tool and every CLI command is in exactly
// one row: built in the console (GV24), in one of its four other parts
// (GV24b to GV24e, each card there and naming it), or deliberately not in a
// console, with why. A route, tool or command added without a row fails here,
// and so does a row for one that is gone. It lives with the CLI, which alone
// holds all three lists.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_TOOLS } from "@engram/mcp";
import { ROUTES } from "@engram/server";
import { describe, expect, it } from "vitest";
import { REGISTRY } from "../src/registry.ts";
import { CLI_TOOLS } from "../src/tools/index.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DOC = join(ROOT, "docs/design/govern-console.md");
/** The frozen products' own register: their code is kept, in no console that ships. */
const FROZEN = join(ROOT, "docs/design/frozen-products.md");
const PARTS = ["GV24", "GV24b", "GV24c", "GV24d", "GV24e", "not in a console", "frozen"];

interface Row {
  names: string[];
  part: string;
  why: string;
}

/** The rows of both registers for `kind`. */
const rows = (kind: string, text = readFileSync(DOC, "utf8")): Row[] => [
  ...table(kind, text),
  ...table(kind, readFileSync(FROZEN, "utf8")),
];

/** The rows of the table whose first header is `kind`: the names in its first cell, its part, and where or why not. */
function table(kind: string, text: string): Row[] {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith(`| ${kind} |`));
  if (at < 0) throw new Error(`no table of ${kind}`);
  const out: Row[] = [];
  for (const line of lines.slice(at + 2)) {
    if (!line.startsWith("|")) break;
    const [names = "", part = "", why = ""] = line
      .slice(1, -1)
      .split("|")
      .map((c) => c.trim());
    out.push({ names: [...names.matchAll(/`([^`]+)`/g)].map((m) => m[1] as string), part, why });
  }
  return out;
}

const HELD: [string, () => string[]][] = [
  ["Route", () => ROUTES.map((r) => r.path)],
  ["MCP tool", () => [...AGENT_TOOLS, ...CLI_TOOLS].map((t) => t.name)],
  ["Command", () => REGISTRY.map((c) => c.name)],
];

describe("card GV24: every route, tool and command has its place in the console, or a reason it has none", () => {
  for (const [kind, held] of HELD)
    it(`${kind}: each in exactly one row, and no row of one that is gone`, () => {
      const listed = rows(kind).flatMap((r) => r.names);
      const twice = listed.filter((n, i) => listed.indexOf(n) !== i);
      expect(twice, "named in two rows").toEqual([]);
      const now = [...new Set(held())];
      expect(
        now.filter((n) => !listed.includes(n)),
        `${kind}s in no part of the console and not marked as left out: add a row to docs/design/govern-console.md`,
      ).toEqual([]);
      expect(
        listed.filter((n) => !now.includes(n)),
        "rows of ones that are gone",
      ).toEqual([]);
    });

  it("every row names a part and says where, or why not; each part's card is there", () => {
    for (const [kind] of HELD)
      for (const r of rows(kind)) {
        expect(PARTS, r.names.join(", ")).toContain(r.part);
        expect(r.names.length).toBeGreaterThan(0);
        // A place is a few words; a reason for having none is a sentence.
        expect(r.why.length, r.names.join(", ")).toBeGreaterThanOrEqual(
          r.part === "not in a console" ? 30 : 4,
        );
      }
    for (const part of PARTS.slice(0, 5))
      expect(existsSync(join(ROOT, `docs/tasks/${part}.md`)), part).toBe(true);
  });

  it("every route marked built is called by the interface, and no page calls one the register puts elsewhere", () => {
    const src = join(ROOT, "packages/ui/src");
    const files = readdirSync(src).filter((f) => /\.tsx?$/.test(f));
    const text = files.map((f) => readFileSync(join(src, f), "utf8")).join("\n");
    const called = new Set([...text.matchAll(/"\/api\/v1(\/[^"]*)"/g)].map((m) => m[1] as string));
    const built = rows("Route")
      .filter((r) => r.part === "GV24" || r.part === "frozen")
      .flatMap((r) => r.names);
    const standing = rows("Route")
      .filter((r) => r.part === "GV24")
      .flatMap((r) => r.names);
    expect(
      standing.filter((p) => !called.has(p)),
      "marked built and called by no page",
    ).toEqual([]);
    expect(
      [...called].filter((p) => !built.includes(p)),
      "called by a page and not marked built",
    ).toEqual([]);
  });

  it("the console's own register names no frozen product's route, tool or command but the record of reads", () => {
    const named = HELD.flatMap(([kind]) => table(kind, readFileSync(DOC, "utf8")))
      .flatMap((r) => r.names)
      .filter((n) => /twin|consent|procedure|distill|ingest|withhold(?!_)/.test(n));
    expect(named.sort()).toEqual(["/twin/disclosures", "twin disclosures", "twin_disclosures"]);
  });

  it("the check bites: a register without a row misses it, and a stale row is found", () => {
    const text = readFileSync(DOC, "utf8");
    const without = rows("Route", text.replaceAll("`/guard/withheld`", "`/guard/gone`")).flatMap(
      (r) => r.names,
    );
    const paths: string[] = ROUTES.map((r) => r.path);
    expect(paths.filter((p) => !without.includes(p))).toEqual(["/guard/withheld"]);
    expect(without.filter((p) => !paths.includes(p))).toEqual(["/guard/gone"]);
  });
});
