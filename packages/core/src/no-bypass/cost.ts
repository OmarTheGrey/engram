// What a shell check may cost (card GV65). The check runs in a hook that has
// a time limit, and a command that outlasts it goes through on a harness that
// does not block on a timed-out hook; inside pi it runs in the session's own
// process. So every step of it is charged to one budget before it is taken,
// and a command that would spend more is refused, never left unanswered.
//
// The unit is about one step of a matcher over one character. A loop charges
// what it reads. A pattern whose work grows with the text alone is charged by
// the text it is given (`spend(text.length)` where the text is first read).
// JavaScript's engine backtracks, though, so some patterns start again at
// every word they could begin with and read on from each: those are made with
// `costly`, which charges an upper bound of that work, counted from the text
// in one pass, before the pattern runs. Under the budget nothing of the check
// changes: the same patterns run on the same text.
//
// test/unit/no-bypass-cost.test.ts holds the bounds to what the patterns
// take, counted, and refuses a pattern in these files that is neither made
// with `costly` nor found to grow with the text alone.

/**
 * The most one shell check may spend (ADR 0014's amendment of card GV65). A
 * step took 25 to 50 nanoseconds on the development machine under other work,
 * so a check ends in about five seconds at most, and what the disk is asked
 * is charged at what it takes when it is slow (paths.ts, LOOK and READ).
 */
export const STEP_BUDGET = 100_000_000;
/**
 * The most everything asked about one tool call may spend: a shell command is
 * read against the stores and against Engram's own files, for Codex on
 * Windows as each of two shells, so four checks, each under its own budget.
 */
export const CALL_BUDGET = 4 * STEP_BUDGET;

/** The budget is spent: the command is refused unread. */
export class BudgetSpent extends Error {
  constructor() {
    super("the command would take too long to check");
    this.name = "BudgetSpent";
  }
}

let left: number | undefined;
/** What the last whole check spent: how far a command is from the budget. */
let last = 0;
export const lastSpent = () => last;

/**
 * Runs `check` under a budget; throws BudgetSpent past it. One run inside
 * another has its own, or what is left of the outer one when that is less,
 * and what it spends is spent of both.
 */
export function withinBudget<T>(check: () => T, budget: number = STEP_BUDGET): T {
  const outer = left;
  const given = outer === undefined ? budget : Math.min(outer, budget);
  left = given;
  try {
    return check();
  } finally {
    const spent = given - (left as number);
    last = spent;
    left = outer === undefined ? undefined : outer - spent;
  }
}

/** Charges work about to be done; nothing outside a check. */
export function spend(units: number): void {
  if (left === undefined) return;
  left -= units;
  if (!(left >= 0)) throw new BudgetSpent();
}

/** What a pattern's work is bounded by, over the length of the text: its cost on `text`. */
export type Cost = (text: string) => number;

/** Every pattern made with `costly`, for the test that holds their bounds. */
export const COSTLY: Costly[] = [];

/** A pattern whose work can grow faster than its text, charged before it runs. */
export class Costly {
  readonly re: RegExp;
  readonly cost: Cost;
  constructor(re: RegExp, cost: Cost) {
    this.re = re;
    this.cost = cost;
  }
  private charge(text: string) {
    // The bounds are counted from the text by patterns of their own, each reading it once.
    spend(8 * text.length + this.cost(text) / 2);
  }
  test(text: string): boolean {
    this.charge(text);
    this.re.lastIndex = 0;
    return this.re.test(text);
  }
  exec(text: string): RegExpExecArray | null {
    this.charge(text);
    this.re.lastIndex = 0;
    return this.re.exec(text);
  }
  matchAll(text: string): RegExpStringIterator<RegExpExecArray> {
    this.charge(text);
    return text.matchAll(this.re);
  }
  // biome-ignore lint/suspicious/noExplicitAny: String.replace's own replacer type.
  replace(text: string, by: string | ((...args: any[]) => string)): string {
    this.charge(text);
    return typeof by === "string" ? text.replace(this.re, by) : text.replace(this.re, by);
  }
}

/** A pattern with the bound of its work; made once, as the module loads. */
export function costly(re: RegExp, ...costs: readonly Cost[]): Costly {
  const made = new Costly(re, (text) => costs.reduce((sum, cost) => sum + cost(text), 0));
  COSTLY.push(made);
  return made;
}

/** The sum of the squares of the lengths of `run`'s matches, or of those that hold `holding`: a run tried from each of its characters. */
export const squares =
  (run: RegExp, holding?: RegExp): Cost =>
  (text) => {
    let sum = 0;
    for (const m of text.matchAll(run))
      if (holding === undefined || holding.test(m[0])) sum += m[0].length ** 2;
    return sum;
  };

/** A cost a few times over: a pattern that tries several things at each step. */
export const times =
  (n: number, cost: Cost): Cost =>
  (text) =>
    n * cost(text);

const longest = (run: RegExp, text: string) => {
  let most = 0;
  for (const m of text.matchAll(run)) if (m[0].length > most) most = m[0].length;
  return most;
};

/** What one of a pattern's heads may read on through, and how often again. */
interface Reading {
  /** A maximal run of what may be read. */
  run: RegExp;
  /** What the reading begins after. */
  head: RegExp;
  /** What makes it read the rest again: each occurrence in the run once more. */
  again?: RegExp;
  /** The space after a head may be split anywhere, each split reading the run again. */
  spaces?: boolean;
  /** What else each reading costs: runs tried again from each of their characters, or read past the run. */
  also?: Cost;
}

/** From each head on, the run it stands in, read as often as `again` says. */
export const readings =
  ({ run, head, again, spaces, also }: Reading): Cost =>
  (text) => {
    // Where each head's reading begins: right after it, and after the space that follows it.
    const starts: number[] = [];
    for (const m of text.matchAll(head)) starts.push(m.index + m[0].length);
    if (starts.length === 0) return 0;
    const splits = spaces === true ? 1 + longest(/\s+/g, text) : 1;
    const extra = also === undefined ? 0 : also(text);
    const twice: number[] = again === undefined ? [] : [];
    if (again !== undefined) for (const m of text.matchAll(again)) twice.push(m.index);
    let sum = starts.length * (extra + splits);
    let s = 0;
    let t = 0;
    /** Heads whose space reaches into the next run. */
    let carried = 0;
    for (const m of text.matchAll(run)) {
      const from = m.index;
      const to = from + m[0].length;
      let heads = carried;
      while (s < starts.length && (starts[s] as number) <= to) {
        heads++;
        s++;
      }
      let more = 0;
      while (t < twice.length && (twice[t] as number) < to) {
        if ((twice[t] as number) >= from) more++;
        t++;
      }
      // Space may be the end of one run and the start of the next: its heads read both.
      carried = m[0].trim() === "" || /\s$/.test(m[0]) || text[to] === "\n" ? heads : 0;
      sum += heads * (1 + more) * splits * m[0].length;
      if (sum > 2 * STEP_BUDGET) return sum;
    }
    return sum;
  };

/** The whole text read again from each head. */
export const wholeFrom =
  (head: RegExp): Cost =>
  (text) => {
    let n = 0;
    for (const _ of text.matchAll(head)) n++;
    return n * text.length;
  };

/** Text up to what ends or joins a command: `;`, `&`, `|` or a newline. */
export const SEGMENT = /[^;&|\n]+/g;
