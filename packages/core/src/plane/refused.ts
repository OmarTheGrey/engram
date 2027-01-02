// What a surface says of the store records the policy keeps out of the log
// (card GV54, item 20): how many, and under which rules, and never a word of a
// record, its id or its file, since a log or a status line is read by whoever
// looks at the screen. The adoption's report names them, and is given to the
// store's owner alone (before-read.ts).
//
// What is refused is the record as the store has it. Memory may hold an
// earlier version of it, and the refusal is of when it was last judged: a
// policy changed since judges it only once its content changes.
import type { AdoptReport } from "./adopt.ts";

/** A rule id names a policy by what its file calls it: no control or format character of it reaches a terminal. */
const plain = (rule: string) => rule.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "");

/** The refusals of one adoption, new and standing, in words; undefined when the log took every record. */
export function refusedWords(
  report: Pick<AdoptReport, "denials" | "refused_by_rule">,
): string | undefined {
  const rules = new Map(Object.entries(report.refused_by_rule));
  for (const r of report.denials) rules.set(r.policy_id, (rules.get(r.policy_id) ?? 0) + 1);
  const all = [...rules.values()].reduce((n, m) => n + m, 0);
  if (all === 0) return undefined;
  const by = [...rules]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([rule, n]) => `${n} under ${plain(rule)}`);
  const one = all === 1;
  return `${one ? "1 record of the memory store was" : `${all} records of the memory store were`} refused when last judged: ${by.join(", ")}; until ${one ? "its content changes and it is" : "their content changes and they are"} judged again, memory holds an earlier version or none`;
}
