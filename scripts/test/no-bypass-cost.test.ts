// Every pattern the shell check runs on a command is measured (card GV65):
// either its work grows with the command alone, or it is made with `costly`
// (packages/core/src/no-bypass/cost.ts), whose stated cost must be an upper
// bound of the steps it takes. A pattern added to those files and measured by
// neither fails here. Steps are counted by scripts/pattern-steps.ts, so a
// busy machine can make it neither pass nor fail.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { runsFile } from "../../packages/core/src/no-bypass/computed.ts";
import { COSTLY, type Costly } from "../../packages/core/src/no-bypass/cost.ts";
import "../../packages/core/src/no-bypass.ts";
import { built, Counted, growth, literals, material } from "../pattern-steps.ts";

const SRC = new URL("../../packages/core/src/", import.meta.url);
const FILES = [
  "no-bypass.ts",
  ...readdirSync(new URL("no-bypass/", SRC)).map((f) => `no-bypass/${f}`),
];
const priced = new Set(COSTLY.map((c) => String(c.re)));
/** The steps a unit of cost stands for, at most: what a pattern does at one character. */
const STEPS_A_UNIT = 12;

/** What the check is charged for a pattern on a text. */
const charged = (c: Costly, text: string) => 8 * text.length + c.cost(text) / 2;

/** Texts made of the pattern's own pieces: each beginning, then a piece again and again, or two in turn. */
function* texts(c: Costly): Generator<string> {
  const { heads, pumps } = material(c.re, new Counted(c.re).tree);
  for (const h of heads.slice(0, 9))
    for (const p of pumps.slice(0, 45))
      for (const n of [48, 384]) yield `${h}${p.repeat(Math.ceil(n / p.length))}\u0001`;
  let seed = 65;
  const next = (n: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return (seed >>> 8) % n;
  };
  const all = [...heads, ...pumps].filter((p) => p !== "");
  for (let i = 0; i < 150; i++)
    yield Array.from({ length: 4 + next(40) }, () =>
      (all[next(all.length)] as string).repeat(1 + next(6)),
    )
      .join("")
      .slice(0, 1200);
}

describe("every pattern of the shell check is measured", () => {
  test("those not made with costly grow with the command alone", async () => {
    const loose: string[] = [];
    let seen = 0;
    const look = (where: string, re: RegExp) => {
      if (priced.has(String(re))) return;
      seen++;
      const g = growth(re);
      if (typeof g === "string") loose.push(`${where} ${re}: not counted (${g})`);
      else if (g.ratio > 6)
        loose.push(`${where} ${re}: ${g.ratio.toFixed(1)} times from n to 4n on ${g.shape}`);
    };
    for (const f of FILES)
      for (const { line, re } of literals(readFileSync(new URL(f, SRC), "utf8")))
        look(`${f}:${line}`, re);
    for (const re of await built(fileURLToPath(new URL("no-bypass.ts", SRC))))
      look("built at load", re);
    expect(seen).toBeGreaterThan(100);
    expect(loose).toEqual([]);
  });

  test.each([...COSTLY, runsFile("out.sh")].map((c) => [String(c.re).slice(0, 110), c] as const))(
    "the stated cost bounds what it takes: %s",
    (_name, c) => {
      const counted = new Counted(c.re);
      let worst = { over: 0, text: "" };
      for (const text of texts(c)) {
        const count = { n: 0, most: 2e6 };
        try {
          counted.all(text, count);
        } catch {
          // Past what is counted here: as many steps as were.
        }
        const over = count.n / (STEPS_A_UNIT * charged(c, text));
        if (over > worst.over) worst = { over, text };
      }
      expect(worst.over, JSON.stringify(worst.text.slice(0, 200))).toBeLessThanOrEqual(1);
    },
  );
});
