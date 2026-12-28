// The inventory as a person reads it, and as a program does (`make speed
// LIST=1`, with JSON=1): counts per surface and class, then every entry.
import { BUDGETS, type BudgetClass, INPUTS, SIZES } from "./budgets.ts";
import { type Entry, SURFACES, type Surface } from "./entry.ts";
import { counts } from "./inventory.ts";
import { WORLD } from "./world.ts";

export interface Filter {
  surface?: string;
  class?: string;
  /** An entry's id, whole. */
  entry?: string;
}

/** The entries a filter leaves; a surface, a class or an id that is none is refused, naming what there is. */
export function filtered(entries: readonly Entry[], filter: Filter): readonly Entry[] {
  const known = (what: string, value: string | undefined, all: readonly string[]) => {
    if (value !== undefined && !all.includes(value))
      throw new Error(`no ${what} ${value}: ${all.join(", ")}`);
  };
  known("surface", filter.surface, Object.keys(SURFACES));
  known("class", filter.class, Object.keys(BUDGETS));
  const found = entries.filter(
    (e) =>
      (filter.surface === undefined || e.surface === filter.surface) &&
      (filter.class === undefined || e.class === filter.class) &&
      (filter.entry === undefined || e.id === filter.entry),
  );
  if (filter.entry !== undefined && found.length === 0) throw new Error(`no entry ${filter.entry}`);
  return found;
}

/** A budget in words: its limits, or what it is held to instead. */
export function budgetText(name: BudgetClass): string {
  const { limits, ...budget } = BUDGETS[name];
  const parts = Object.entries(limits as Record<string, number>).map(
    ([k, ms]) => `${ms} ms at ${k.replace("_ms", "")}`,
  );
  const also = "also" in budget ? [budget.also] : [];
  return [...parts, ...also].join("; ");
}

/** How an entry is run, in one line. */
export function runText({ run }: Entry): string {
  const quoted = (a: string) => (/^[\w$./:@,=-]+$/.test(a) ? a : JSON.stringify(a));
  switch (run.by) {
    case "process":
      return (
        ["engram", ...run.argv.map(quoted)].join(" ") + (run.stdin === undefined ? "" : " < stdin")
      );
    case "request":
      return `${run.server}: ${run.method} ${run.path}`;
    case "mcp": {
      const name = (run.params as { name?: string; uri?: string } | undefined)?.name;
      return [
        `mcp --tools ${run.profile}`,
        ...(run.flags ?? []),
        `${run.method}${name === undefined ? "" : ` ${name}`}`,
        ...(run.confirm === true ? ["(a plan, then its token)"] : []),
      ].join(" ");
    }
    case "keys": {
      const keys = (all: readonly string[]) => all.map((k) => JSON.stringify(k)).join(" ");
      return [
        "engram tui",
        ...(run.open === undefined ? [] : [`on "${run.open}"`]),
        ...(run.before === undefined ? [] : [`after ${keys(run.before)}`]),
        `press ${keys(run.press)}`,
      ].join(", ");
    }
    case "page":
      return `${run.build} ${run.hash}${run.act === undefined ? "" : `, ${run.act.event} ${run.act.selector}`}`;
    case "lifecycle":
      return `engram ${run.argv[0]}: ${run.phase}, to ${run.probe}`;
    case "call":
      return `${run.module}: ${run.call}`;
    case "make":
      return [
        "make",
        run.target,
        ...Object.entries(run.vars ?? {}).map(([k, v]) => `${k}=${v}`),
      ].join(" ");
    case "none":
      return `not run by itself: ${run.why}${run.standsIn === null ? "" : `; ${run.standsIn} stands in`}`;
  }
}

/** The whole listing as JSON: the budgets, the sizes, what each input and each `$name` means, and the entries. */
export const asJson = (entries: readonly Entry[]) => ({
  budgets: BUDGETS,
  sizes: SIZES,
  inputs: INPUTS,
  world: WORLD,
  entries,
});

/** The listing in words. */
export function asText(entries: readonly Entry[]): string {
  const out: string[] = [];
  const frozen = entries.filter((e) => e.frozen !== null).length;
  const cannot = entries.filter((e) => e.run.by === "none").length;
  out.push(
    `${entries.length} entries: ${frozen} of the frozen products (listed and measured, not worked on), ${cannot} not run by themselves`,
    "",
    "surface    entries  by budget class",
  );
  const table = counts(entries);
  for (const surface of Object.keys(SURFACES) as Surface[]) {
    const row = table.get(surface);
    if (row === undefined) continue;
    const total = [...row.values()].reduce((a, b) => a + b, 0);
    const classes = [...row].map(([c, n]) => `${c} ${n}`).join(", ");
    out.push(`${surface.padEnd(10)} ${String(total).padStart(7)}  ${classes}`);
  }
  out.push("", "class          entries  budget, at the middle size");
  for (const name of Object.keys(BUDGETS) as BudgetClass[]) {
    const n = entries.filter((e) => e.class === name).length;
    if (n > 0) out.push(`${name.padEnd(14)} ${String(n).padStart(7)}  ${budgetText(name)}`);
  }
  let surface: Surface | undefined;
  for (const e of entries) {
    if (e.surface !== surface) {
      surface = e.surface;
      out.push("", `== ${surface}: ${SURFACES[surface]}`);
    }
    const marks = [
      e.class,
      ...(e.frozen === null ? [] : [`frozen: ${e.frozen}`]),
      ...(e.inputs.length === 0 ? [] : [`grows with ${e.inputs.join(", ")}`]),
      ...(e.run.by === "none" || e.run.by === "make"
        ? []
        : e.sizes.length === 0
          ? ["opens no log"]
          : e.backends.length === 0
            ? ["at three sizes"]
            : e.stores.length === 0
              ? [`at three sizes on ${e.backends.join(" and ")}, its own store`]
              : [`at three sizes on ${e.backends.join(" and ")}, store ${e.stores.join(" and ")}`]),
      ...(e.fresh ? ["a fresh world a sample"] : []),
      ...(e.log === "main" ? [] : [`on the ${e.log} log`]),
    ];
    out.push(e.id, `    ${marks.join("; ")}`, `    ${runText(e)}`);
    if (e.note !== undefined) out.push(`    ${e.note}`);
  }
  return `${out.join("\n")}\n`;
}
