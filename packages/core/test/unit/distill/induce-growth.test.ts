// An induction model's reply read in work that grows with its length (card
// GV66): the workflows found are those the patterns found, kept here word for
// word as the oracle, on generated replies; and the steps of the blocks'
// scan are counted.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { parseWorkflows, workflowBlocks, workflowBody } from "../../../src/distill/induce.ts";
import { replayProblem } from "../../../src/distill/validate.ts";

const WORKFLOW_LINE = /^\s*(?:#+\s*)?(?:\*\*)?\s*Workflow\s+\d+\s*[:.]\s*(.*?)\s*(?:\*\*)?\s*$/i;
const WHEN_LINE = /^\s*(?:\*\*)?Use when(?:\*\*)?\s*:\s*(.*?)\s*$/i;
const BLOCK =
  /<think>([\s\S]*?)<\/think>\s*<action>([\s\S]*?)<\/action>|<action>([\s\S]*?)<\/action>/g;

function parseBefore(text: string) {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  const starts = lines.flatMap((l, i) => (WORKFLOW_LINE.test(l) ? [i] : []));
  return starts.map((start, k) => {
    const end = starts[k + 1] ?? lines.length;
    const title = (WORKFLOW_LINE.exec(lines[start] as string)?.[1] ?? "")
      .replace(/\*+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const rest = lines.slice(start + 1, end);
    const firstBlock = rest.findIndex((l) => /<think>|<action>/.test(l));
    const head = firstBlock < 0 ? rest : rest.slice(0, firstBlock);
    const whenLine = head.map((l) => WHEN_LINE.exec(l)).find((m) => m !== null);
    const steps = [];
    for (const m of rest.join("\n").matchAll(BLOCK)) {
      const think = (m[1] ?? "").replace(/\s+/g, " ").trim();
      const actions = (m[2] ?? m[3] ?? "")
        .split("\n")
        .map((a) => a.trim())
        .filter((a) => a !== "");
      steps.push({ think, actions });
    }
    return { title, when: whenLine?.[1]?.trim() || null, steps };
  });
}
const blocksBefore = (body: string) =>
  [...body.matchAll(BLOCK)].map((m) => ({ think: m[1] ?? "", action: m[2] ?? m[3] ?? "" }));

const text = (pieces: readonly string[], maxLength: number) =>
  fc.array(fc.constantFrom(...pieces), { maxLength }).map((p) => p.join(""));
const TAGS = [
  "<think>",
  "</think>",
  "<action>",
  "</action>",
  " ",
  "\n",
  "a",
  "<",
  "</think> <action>",
];
const LINE = [
  ...[
    "Workflow 1:",
    "Workflow",
    " 2.",
    "workflow  12 : ",
    "Use when: ",
    "**",
    "*",
    "#",
    "## ",
    " ",
  ],
  ...["  ", "\t", "\r", "\u2028", "\u00a0", "fix it", "a", ".", ":", "Use when", "**Use when**:"],
];

describe("the workflows found are those the patterns found", () => {
  test("the blocks of a body", () => {
    let found = 0;
    fc.assert(
      fc.property(text(TAGS, 16), (body) => {
        const before = blocksBefore(body);
        found += before.length;
        expect(workflowBlocks(body)).toEqual(before);
      }),
      { seed: 66, numRuns: 60_000 },
    );
    expect(found).toBeGreaterThan(10_000);
  });

  test("a line's title, and when to use it", () => {
    let titles = 0;
    fc.assert(
      fc.property(text(LINE, 8), text(LINE, 6), (title, when) => {
        const reply = `Workflow 1: ${title}\n**Use when**:${when}\n${title}\n${when}`;
        const bold = ` ## ** Workflow 3. ${title}** \nUse when : ${when}`;
        for (const t of [reply, bold, title, `${title}\n${when}`]) {
          const before = parseBefore(t);
          if (before.some((w) => w.title !== "" && w.when !== null)) titles++;
          expect(parseWorkflows(t)).toEqual(before);
        }
      }),
      { seed: 66, numRuns: 30_000 },
    );
    expect(titles).toBeGreaterThan(10_000);
  });

  test("whole replies", () => {
    fc.assert(
      fc.property(text([...TAGS, ...LINE, "\n", "\nWorkflow 2: t\n", "\r\n"], 24), (reply) => {
        expect(parseWorkflows(reply)).toEqual(parseBefore(reply));
      }),
      { seed: 66, numRuns: 30_000 },
    );
  });

  test("a sentence loses the period and the space it ends in", () => {
    const clause = (s: string) =>
      s
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[.\s]+$/, "");
    fc.assert(
      fc.property(text([".", " ", "\n", "\u2028", "a", ". ", "!"], 10), (title) => {
        expect(workflowBody({ title, when: null, steps: [] })).toBe(
          `# ${clause(title)}\n\n${clause(title)}.\n\n## Steps\n\n\n`,
        );
      }),
      { seed: 66, numRuns: 10_000 },
    );
  });
});

describe("the blocks' steps grow with the body and nothing else", () => {
  test.each([
    ["thoughts nothing closes", "<think>"],
    ["thoughts that no action follows", "<think></think>"],
    ["joints with no action's end", "<think></think><action>"],
    ["actions nothing closes", "<action>"],
    ["whole blocks", "<think>a</think>\n<action>b</action>"],
    ["thoughts before one block", "<think> "],
  ])("%s", (_name, piece) => {
    const count = (n: number) => {
      const steps = { n: 0 };
      const body = piece.repeat(Math.ceil(n / piece.length));
      workflowBlocks(piece.endsWith(" ") ? `${body}</think><action>x</action>` : body, steps);
      return steps.n;
    };
    const [small, large] = [count(4096), count(4 * 4096)];
    expect(large).toBeLessThanOrEqual(4.1 * small + 64);
    expect(large).toBeLessThanOrEqual(5 * 4 * 4096);
  });
});

test("a replay of very many seeds is refused for the seed it repeats", () => {
  const outcome = (seed: number) => ({ task: "t", seed, without: 0, with: 1 });
  const evidence = (seeds: number[]) => ({
    item_id: "x",
    content_hash: `sha256:${"0".repeat(64)}`,
    induced_from: [],
    threshold: 2 / 3,
    outcomes: seeds.map(outcome),
  });
  const seeds = Array.from({ length: 5000 }, (_, i) => i);
  // biome-ignore lint/suspicious/noExplicitAny: the evidence's shape is checked at run time
  expect(replayProblem(evidence([...seeds, 17]) as any)).toBe("task t ran twice on seed 17");
  // biome-ignore lint/suspicious/noExplicitAny: as above
  expect(replayProblem(evidence([1, 2, 3]) as any)).toBeNull();
});
