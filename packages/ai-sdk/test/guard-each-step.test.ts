// The runnable example (scripts/guard-each-step.ts, card GV35) prints one
// guard before each model call of generateText's own tool loop, shows the
// second call what the first one saved, never another person's fact, and with
// a deadline of 0 ms no memory and no read.
import { expect, test } from "vitest";
import { guardEachStep } from "../scripts/guard-each-step.ts";

async function printed(deadline: number): Promise<string[]> {
  const lines: string[] = [];
  await guardEachStep(deadline, (line) => lines.push(line));
  return lines;
}

test("the example guards before each step, and the second guard shows what the first step saved", async () => {
  const lines = await printed(50);
  expect(lines.slice(0, 6)).toEqual([
    'deadline 50 ms, question "When are the platform deploys?"',
    '  model call 1: {"read_id":"01990000-0000-7000-8000-000000000003","complete":true,"cut":null}',
    "    shown: dana deploys the platform on fridays",
    '  model call 2: {"read_id":"01990000-0000-7000-8000-000000000005","complete":true,"cut":null}',
    "    shown: dana deploys the platform on fridays",
    "    shown: dana deploys only with a second approval",
  ]);
  const log = lines.filter((l) => l.startsWith("  log: "));
  expect(log.map((l) => l.slice(7, l.indexOf(":", 7)))).toEqual([
    "read allow",
    "write allow",
    "read allow",
  ]);
  for (const read of log.filter((l) => l.includes("log: read"))) expect(read).toMatch(/; guard$/);
  expect(lines.join("\n")).not.toContain("payroll");
});

test("with a deadline of 0 ms the example shows no memory and records no read", async () => {
  const lines = await printed(0);
  expect(lines.slice(1, 3)).toEqual(["  model call 1: no memory", "  model call 2: no memory"]);
  expect(lines.filter((l) => l.includes("log: read"))).toEqual([]);
});
