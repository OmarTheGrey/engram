// Human-readable output. Everything printed comes from what the Plane returned.
import type {
  AbsenceExplanation,
  Actor,
  AskAwaitingReview,
  BatchDone,
  BatchPlan,
  BatchPlanEntry,
  CaseReport,
  PolicyHistory as CorePolicyHistory,
  Explanation,
  FacetGrantDone,
  FacetGrantPlan,
  FacetPlanEntry,
  Grant,
  HeldAnswer,
  MemoryEvent,
  MemoryItem,
  PolicyDiff,
  PolicyRun,
  QueuedRequest,
  ReviewMark,
  SimReport,
  StepOutcome,
  TwinDelivery,
  WhoCanReadAnswer,
} from "@engram/core";
import { grantText, nextStepOf, TERM_POSITION, twinRefusal, wordTerms } from "@engram/core";
import type {
  ConsentChangeResponse,
  ConsentListResponse,
  ConsentOptOut,
  EventAttestation,
  NoticeSeenResponse,
  NoticeShape,
  NoticesResponse,
  WithholdChangeResponse,
  WithholdListResponse,
  WithholdRowShape,
} from "@engram/sdk";
import {
  attestationLine,
  attestationsByEvent,
  batchContentText,
  batchFilterWords,
  consentNotice,
  consentWhose,
  consentWords,
  neverGrantable,
  TOPIC_MATCH_NOTE,
} from "@engram/view";
import { stripControls } from "./tui/words.ts";

const n4 = (x: number) => x.toFixed(4);

/**
 * The lines that explain one returned item: score components, admitting
 * rule, grants, validity. Given the guard's `question` (card GV52, card
 * GV5's final review, point 4), a sealable item's `term#<n>` component, the
 * place of a question word the log keeps in place of the word, is printed
 * with the word beside it, read back from the question the asker holds.
 */
export function explanationLines(e: Explanation, question?: string): string[] {
  const words = question === undefined ? [] : wordTerms(question);
  const named = (k: string): string => {
    const m = TERM_POSITION.exec(k);
    const w = m === null ? undefined : words[Number(m[1]) - 1];
    return w === undefined ? k : `${k} (${stripControls(w)})`;
  };
  const parts = Object.entries(e.score.components).map(([k, v]) => `${named(k)} ${n4(v)}`);
  const lines = [`score ${n4(e.score.total)} = ${parts.join(" + ")}`, `admitted by ${e.policy_id}`];
  if (e.grants_used.length > 0) lines.push(`grants ${e.grants_used.join(", ")}`);
  lines.push(
    `valid ${e.validity.valid_from} to ${e.validity.valid_to ?? "open"}, at ${e.validity.at}`,
  );
  return lines;
}

/** The first non-empty line of the content, cut at 100 characters. */
export function preview(item: MemoryItem): string {
  const text =
    typeof item.content === "string"
      ? item.content
      : "body" in item.content && typeof item.content.body === "string"
        ? item.content.body
        : JSON.stringify(item.content);
  const line = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  if (line === undefined) return "";
  return line.length > 100 ? `${line.slice(0, 100)}...` : line;
}

export function decisionLines(event: MemoryEvent, item: MemoryItem | null): string[] {
  // A reason that gives its actor a next step prints it on a line of its own
  // (card TW3's review: accept first, then grant).
  const { reason, next } = nextStepOf(event.reason);
  const lines = [
    `${event.op} ${event.id} at ${event.ts} by ${event.actor}`,
    `${event.decision}: ${reason}`,
    `policy ${event.policy_id}`,
    ...(next === null ? [] : [`next step: ${next}`]),
  ];
  if (item) {
    const ref = item.store_ref ? `${item.store_ref.adapter}:${item.store_ref.key}` : "nowhere";
    lines.push(
      `item ${item.id} ${item.class} in ${item.scope}, status ${item.status}, stored at ${ref}`,
    );
  }
  return lines;
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

export const policyName = (r: PolicyRun) => `${r.policy_id} v${r.policy_version}`;

/** One step's outcome in a change line: its decision, and for a read what it returned. */
export function outcomeText(o: StepOutcome): string {
  const retired = [
    o.evicted.length > 0 ? `evicted ${o.evicted.join(", ")}` : "",
    o.expired.length > 0 ? `expired ${o.expired.join(", ")}` : "",
    o.asked > 0 ? plural(o.asked, "ask") : "",
  ].filter(Boolean);
  const head = o.op === "read" ? `returned ${o.returned.length}` : o.decision;
  return [head, ...retired].join(", ");
}

/**
 * The simulator's comparison (card E8.9): one table of decisions, the utility
 * proxy and evictions for the baseline and the candidate, then every step
 * whose outcome differs, with the candidate's rule and reason.
 */
export function simulationLines(report: SimReport): string[] {
  const { baseline: b, candidate: c } = report;
  const steps = b.outcomes.length;
  const active = (r: PolicyRun) => Object.values(r.active).reduce((n, k) => n + k, 0);
  const rows: [string, number | string, number | string][] = [
    ["allow", b.totals.allow, c.totals.allow],
    ["deny", b.totals.deny, c.totals.deny],
    ["ask", b.totals.ask, c.totals.ask],
    ["reads", b.utility.reads, c.utility.reads],
    ["items returned", b.utility.returned, c.utility.returned],
    ["reads with recall", b.utility.reads_with_recall, c.utility.reads_with_recall],
    [
      "mean returned per read",
      b.utility.mean_returned.toFixed(2),
      c.utility.mean_returned.toFixed(2),
    ],
    ["evicted over budget", b.evictions.evicted, c.evictions.evicted],
    ["expired by ttl", b.evictions.expired, c.evictions.expired],
    ["manual eviction asks", b.evictions.asked, c.evictions.asked],
    ["active items at the end", active(b), active(c)],
  ];
  const width = Math.max(...rows.map(([k]) => k.length));
  const left = Math.max(8, policyName(b).length);
  const pad = (v: number | string, n: number) => String(v).padStart(n);
  const lines = [
    `workload ${report.workload_id}: ${plural(steps, "step")}, ${report.model_calls} model calls`,
    `baseline ${policyName(b)}, candidate ${policyName(c)}`,
    "",
    `${"".padEnd(width)}  ${pad("baseline", left)}  candidate`,
    ...rows.map(([k, x, y]) => `${k.padEnd(width)}  ${pad(x, left)}  ${pad(y, 9)}`),
    "",
    `${plural(report.changed.length, "step")} differ${report.changed.length === 1 ? "s" : ""}`,
  ];
  for (const d of report.changed) {
    const what = d.item_id === null ? d.actor : `${d.actor} ${d.item_id}`;
    lines.push(
      `  step ${d.step} ${d.op} ${what}: ${outcomeText(d.baseline)} -> ${outcomeText(d.candidate)}`,
      `    ${d.candidate.reason} (${d.candidate.policy_id})`,
    );
  }
  return lines;
}

/**
 * A who-can-read answer (card E2.13): one line per reader entry with the rule
 * or grant that admits it, then why the item is closed and, for its owner,
 * the grants that admit nobody now.
 */
export function whoCanReadLines(a: WhoCanReadAnswer, actor: Actor): string[] {
  const lines = [
    `who can read ${a.target} at ${a.at} as ${actor.id}: ${a.answered ? "answered" : "refused"}`,
    `  ${a.reason}`,
  ];
  if (!a.answered) return lines;
  if (a.closed) lines.push(`nobody now: ${a.closed.reason} (${a.closed.policy_id})`);
  else if (a.readers.length === 0)
    lines.push("nobody: no read matrix row or live grant admits a reader");
  for (const r of a.readers)
    lines.push(
      r.kind === "members"
        ? `  every member of ${r.scope} reading as ${r.level} (${r.policy_id})`
        : `  ${r.to} by ${r.grant}, until ${r.grant_detail.expires ?? "no expiry"} (${r.policy_id})`,
    );
  for (const d of a.dormant) lines.push(`  dormant ${d.grant}: ${d.reason}`);
  if (a.grants_shown === "yours") lines.push("grants shown: only those naming you");
  return lines;
}

/**
 * Why not this item (card E2.17, `engram explain --absent`): a heading with
 * the item, the read's times and the asker, then the plane's answer: the
 * stage that kept the item out and its rule, that the read returns it, or
 * the refusal.
 */
export function absenceLines(a: AbsenceExplanation, actor: Actor, text?: string): string[] {
  const query = text === undefined ? "no query text" : `query ${JSON.stringify(text)}`;
  const valid = a.valid_at === a.at ? "" : `, validity windows at ${a.valid_at}`;
  const head = `why not ${a.item_id} in a read at ${a.at}${valid} with ${query} as ${actor.id}: `;
  if (!a.answered) return [`${head}refused`, `  ${a.reason}`];
  if (a.absent === false) return [`${head}not absent`, `  ${a.reason}`];
  return [`${head}absent at ${a.stage}`, `  ${a.reason} (${a.policy_id})`];
}

/** An event's scope as the inspector's timeline shows it: from and to when they differ. */
export function scopeText(e: Pick<MemoryEvent, "scope_from" | "scope_to">): string {
  if (e.scope_from !== null && e.scope_to !== null && e.scope_from !== e.scope_to)
    return `${e.scope_from} to ${e.scope_to}`;
  return e.scope_to ?? e.scope_from ?? "-";
}

/**
 * Text from the log as one printed line (fix pass of PR #298): no escape
 * sequence or control character (stripControls), no format character (bidi
 * overrides, zero-width) and no line or paragraph separator, newlines as
 * spaces, so a row edited in the database cannot drive the terminal.
 */
export const printable = (text: string): string =>
  stripControls(text)
    .replace(/[\p{Cf}\p{Zl}\p{Zp}]/gu, "")
    .replace(/\s*\n\s*/g, " ");

/**
 * The timeline (card E8.15a, `engram events`): a heading, then per event its
 * seq, time, op, decision, actor, scope and item, and under it the reason
 * with the rule that decided.
 */
export function eventsLines(
  events: MemoryEvent[],
  actor: Actor,
  after?: number,
  attestations?: readonly EventAttestation[],
): string[] {
  const since = after === undefined ? "" : ` after seq ${after}`;
  const lines = [`events ${actor.id} may see${since}: ${plural(events.length, "event")}`];
  // Card TW4: whose act each was, by event id (card GV31), when asked for (--attestations).
  const byEvent = attestations === undefined ? undefined : attestationsByEvent(attestations);
  for (const e of events) {
    lines.push(
      // A server under --noninterference answers no seq (card GV31): the event is named by its id.
      `  ${typeof e.seq === "number" ? e.seq : e.id} ${e.ts} ${e.op} ${e.decision} by ${e.actor} in ${scopeText(e)}, item ${e.item_id ?? "none"}`,
      `    ${e.reason} (${e.policy_id})`,
    );
    if (byEvent !== undefined)
      lines.push(
        `    whose act: ${printable(attestationLine(byEvent.get(e.id), e.actor === actor.id))}`,
      );
  }
  return lines;
}

/** An item's grants as the inspector's editor lists them (grantLabel). */
export function grantLines(grants: readonly Grant[]): string[] {
  if (grants.length === 0) return ["grants: none"];
  return [
    "grants:",
    ...grants.map(
      (g) =>
        `  ${g.to}: ${g.class ?? "any class"}, ${g.mode}, ${g.expires === undefined ? "no expiry" : `until ${g.expires}`}`,
    ),
  ];
}

/** A fact's value in a line: a list joined, cut at 80 characters. */
const valueLine = (v: unknown) => {
  const t = Array.isArray(v) ? v.join("; ") : typeof v === "string" ? v : JSON.stringify(v);
  return t.length > 80 ? `${t.slice(0, 79)}...` : t;
};

/**
 * A facet grant's plan (card TW12): what it will change and what it cannot,
 * each fact by id, version, key, scope, kind and value (the person's own,
 * shown to the person at the terminal), each refusal with its rule and
 * reason, and the plan's code.
 */
export function facetPlanLines(plan: FacetGrantPlan): string[] {
  const change = [
    ...plan.add.map((g) => `add ${grantText(g)}`),
    ...plan.remove.map((g) => `remove ${grantText(g)}`),
    ...(plan.revoke === null ? [] : [`remove every grant to ${plan.revoke}`]),
  ];
  const entry = (e: FacetPlanEntry) =>
    `  ${e.item_id} v${e.version} ${e.key} (${e.scope}, ${e.kind}${e.status === "active" ? "" : `, ${e.status}`})${e.closed ? ` (closed ${e.valid_to})` : ""}: ${valueLine(e.value)}`;
  return [
    `facet ${plan.facet} of ${plan.person}: plan ${plan.digest}`,
    `change on each fact: ${change.join("; ")}`,
    plan.will.length === 0
      ? "will change: no fact"
      : `will change ${plural(plan.will.length, "fact")}, one grant change and one event each:`,
    ...plan.will.map(entry),
    ...(plan.cannot.length === 0
      ? []
      : [
          `cannot change ${plural(plan.cannot.length, "fact")}:`,
          ...plan.cannot.flatMap((e) => [`${entry(e)}`, `    ${e.policy_id}: ${e.reason}`]),
        ]),
    plan.include_closed
      ? "closed facts are included, each marked closed"
      : "the facet as it stands now: closed facts are left out (--include-closed takes them too)",
    "a fact filed after the act is not granted by it: nothing joins by itself",
  ];
}

/** What a facet grant's act did (card TW12), item by item, and what it skipped. */
export function facetDoneLines(done: FacetGrantDone): string[] {
  const c = done.counts;
  const rules = Object.entries(c.refused_by_rule)
    .map(([r, n]) => `${r} ${n}`)
    .join(", ");
  return [
    `facet ${done.facet} of ${done.person}: ${c.granted} granted, ${c.refused} refused${rules === "" ? "" : ` (${rules})`}${c.failed > 0 ? `, ${c.failed} failed, ${c.not_attempted} not attempted` : ""}`,
    ...done.entries.map(
      (e) =>
        `  ${e.item_id}: ${e.outcome}${e.new_version === null ? "" : `, version ${e.new_version}`}${e.policy_id === null || e.outcome === "granted" ? "" : `: ${e.policy_id}: ${e.reason ?? ""}`}`,
    ),
    ...(done.skipped.length === 0
      ? []
      : [
          `skipped, as the plane refuses them: ${done.skipped.map((e) => `${e.item_id} ${e.key} (${e.policy_id})`).join("; ")}`,
        ]),
    ...(done.not_planned.length === 0
      ? []
      : [
          `not granted, filed after the plan: ${done.not_planned.map((e) => `${e.item_id} ${e.key}`).join("; ")}; plan again to include them`,
        ]),
    ...(done.stopped === null ? [] : [`stopped: ${done.stopped}`]),
  ];
}

/** The scopes an actor can see (card E8.15a over E8.14's route), each with how. */
export function scopesLines(
  answer: { scopes: { scope: string; via: string }[]; event: MemoryEvent; policy: string },
  actor: Actor,
): string[] {
  return [
    `scopes ${actor.id} can see at ${answer.event.ts} under ${answer.policy}: ${plural(answer.scopes.length, "scope")}`,
    ...answer.scopes.map((s) => `  ${s.scope} (${s.via})`),
  ];
}

const YAML_KEY = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const isScalar = (v: unknown) => v === null || typeof v !== "object";
const isEmpty = (v: unknown) =>
  Array.isArray(v)
    ? v.length === 0
    : typeof v === "object" && v !== null && Object.keys(v).length === 0;
/** A JSON value written inline: JSON's scalars and empty collections are YAML flow nodes too. */
const inline = (v: unknown) =>
  Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(", ")}]` : JSON.stringify(v);

/** A JSON value as block YAML, every scalar in JSON's syntax, so the text parses back to the same value. */
function yamlLines(value: unknown, indent: string): string[] {
  const lines: string[] = [];
  if (Array.isArray(value)) {
    for (const v of value) {
      if (isScalar(v) || isEmpty(v)) lines.push(`${indent}- ${inline(v)}`);
      else {
        const [first = "", ...rest] = yamlLines(v, `${indent}  `);
        lines.push(`${indent}- ${first.slice(indent.length + 2)}`, ...rest);
      }
    }
    return lines;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue;
    const key = YAML_KEY.test(k) ? k : JSON.stringify(k);
    if (isScalar(v) || isEmpty(v) || (Array.isArray(v) && v.every(isScalar)))
      lines.push(`${indent}${key}: ${inline(v)}`);
    else lines.push(`${indent}${key}:`, ...yamlLines(v, `${indent}  `));
  }
  return lines;
}

/**
 * The policy in force (card E8.15a, `engram policy`): a comment naming it,
 * then the policy as block YAML a policy file may hold (`--policy <file>`
 * loads it back to the same policy).
 */
export function policyLines(policy: Record<string, unknown>, label: string): string[] {
  return [`# ${label}: the policy the workspace decides with`, ...yamlLines(policy, "")];
}
/**
 * A policy test's report as `engram policy test` prints it (card E2.20): a
 * summary line, then each case, a failed one with its explanation from core.
 */
export function caseReportLines(report: CaseReport): string[] {
  const out = [
    `engram policy test: ${report.suite} against ${report.policy}: ${report.passed} of ${plural(report.total, "case")} passed`,
  ];
  for (const r of report.results) {
    out.push(`  ${r.passed ? "ok  " : "FAIL"}  ${r.op} ${r.name}`);
    if (!r.passed) for (const line of r.explanation) out.push(`        ${line}`);
  }
  return out;
}

const valueText = (v: unknown) => (v === undefined ? "absent" : JSON.stringify(v));

/**
 * A policy diff as `engram policy diff` prints it (card E2.20): each path that
 * changed, then each widening of the ceiling with core's reason.
 */
export function policyDiffLines(diff: PolicyDiff): string[] {
  const mark = { added: "+", removed: "-", changed: "~" } as const;
  const out = [
    `engram policy diff: ${diff.candidate} against ${diff.baseline}: ${plural(diff.changes.length, "change")}`,
    ...diff.changes.map((c) =>
      c.change === "changed"
        ? `  ${mark[c.change]} ${c.path}: ${valueText(c.from)} -> ${valueText(c.to)}`
        : `  ${mark[c.change]} ${c.path}: ${valueText(c.change === "added" ? c.to : c.from)}`,
    ),
    diff.within
      ? `within the ceiling ${diff.ceiling}: the candidate widens nothing it allows`
      : `widens the ceiling ${diff.ceiling} in ${plural(diff.widenings.length, "place")}:`,
  ];
  for (const w of diff.widenings)
    out.push(
      `  ${w.path}: ${w.reason}`,
      `    ceiling ${valueText(w.ceiling)}, candidate ${valueText(w.candidate)}`,
    );
  return out;
}

const setText = (xs: readonly string[]) => (xs.length === 0 ? "nothing" : xs.join(", "));

// A server under --noninterference answers no seq (card GV31): a change is
// then named by its event's id, and where the head was recorded is not said.
const changeName = (c: { seq?: number; id: string }) =>
  c.seq === undefined ? `event ${c.id}` : `seq ${c.seq}`;
const headAt = (seq: number | null | undefined) =>
  seq === undefined
    ? ""
    : seq === null
      ? ", the log's baseline (no event)"
      : `, recorded at seq ${seq}`;

/**
 * The recorded policy and membership changes as `engram policy history`
 * prints them (card GV32b): the last recorded policy to an auditor, then each change, oldest
 * first, with its seq, time, recorder and the policy's sha256 then, and the
 * answer's notes.
 */
export function policyHistoryLines(h: PolicyHistory, viewer: string): string[] {
  const out = [
    h.auditor
      ? `engram policy history: ${plural(h.changes.length, "change")}, shown to ${viewer} as an auditor (a member of ${h.audit_scope})`
      : `engram policy history: ${plural(h.changes.length, "change")} of ${viewer}'s own memberships (${viewer} is no member of the audit scope ${h.audit_scope})`,
  ];
  if (h.policy !== null)
    out.push(`  last recorded policy: sha256 ${h.policy.sha256}${headAt(h.policy.seq)}`);
  else if (h.auditor)
    out.push(
      "  last recorded policy: none (no governed workspace that records has opened this log)",
    );
  for (const c of h.changes) {
    const at = `${changeName(c)} at ${c.ts}, recorded by ${c.recorded_by}`;
    if (c.change.kind === "policy")
      out.push(
        `  ${at}: policy ${c.change.policy_id} v${c.change.policy_version}`,
        `    sha256 ${c.change.from} -> ${c.change.to}`,
      );
    else {
      const m = c.change;
      const moved = (s: { from: string[]; to: string[] }, name: string) =>
        s.from.join(",") === s.to.join(",")
          ? []
          : [`${name} ${setText(s.from)} -> ${setText(s.to)}`];
      out.push(
        `  ${at}: memberships of ${m.subject} (${setText(m.files)})`,
        `    added ${setText(m.added)}; removed ${setText(m.removed)}${[...moved(m.levels, "level"), ...moved(m.sources, "source")].map((x) => `; ${x}`).join("")}`,
      );
    }
    if (c.policy_sha256 !== null) out.push(`    under policy sha256 ${c.policy_sha256}`);
  }
  for (const n of h.notes) out.push(`note: ${n}`);
  return out;
}

/** What POST /policy/history answers (card GV32b; core's policyHistory and the route's notes). */
export type PolicyHistory = CorePolicyHistory & { notes: string[] };

/** The supersede route's answer as engram supersede prints it (card L6). */
export interface SupersedeAnswer {
  item_id: string;
  head:
    | { ok: true; head_id: string; chain: string[] }
    | { ok: false; error: string; chain: string[] };
  proposals: {
    item_id: string;
    action: "close" | "review";
    relation: string | null;
    valid_to: string | null;
    reason: string;
  }[];
  applied: { item: MemoryItem | null; event: MemoryEvent }[];
  stopped: { item_id: string; event: MemoryEvent } | null;
}

/**
 * The lines of engram supersede's answer (card L6): the head, each
 * proposal, each write's decision, and when the store refused a close
 * (review fix L6-3) the closes that landed before it and those not sent,
 * then the command that applies the closes not yet accepted.
 */
export function supersedeLines(plan: SupersedeAnswer, accept: readonly string[]): string[] {
  const lines = [
    plan.head.ok
      ? `head ${plan.head.head_id}, chain ${plan.head.chain.join(" -> ")}`
      : `${plan.head.error}: the chain from ${plan.item_id} does not resolve (${plan.head.chain.join(" -> ") || "nothing readable"}); nothing proposed`,
  ];
  if (plan.head.ok && plan.proposals.length === 0) lines.push("nothing to propose");
  for (const p of plan.proposals)
    lines.push(
      p.action === "close"
        ? `close ${p.item_id}: valid_to ${p.valid_to} (${p.relation}); ${p.reason}`
        : `review ${p.item_id} (${p.relation ?? "no relation"}): ${p.reason}`,
    );
  for (const { event, item } of plan.applied) lines.push("", ...decisionLines(event, item));
  const stopped = plan.stopped;
  if (stopped !== null) {
    const landed = plan.applied
      .filter((a) => a.event.decision === "allow")
      .map((a) => a.event.item_id);
    const unsent = accept.filter(
      (id) => id !== stopped.item_id && !plan.applied.some((a) => a.event.item_id === id),
    );
    lines.push(
      "",
      `not applied: ${stopped.item_id}, the store refused it`,
      ...decisionLines(stopped.event, null),
      `landed before it: ${landed.join(", ") || "none"}; not sent: ${unsent.join(", ") || "none"}`,
    );
  }
  const open = plan.proposals.filter((p) => p.action === "close" && !accept.includes(p.item_id));
  if (open.length > 0)
    lines.push(
      "",
      `to apply: engram supersede ${plan.item_id} ${open.map((p) => `--accept ${p.item_id}`).join(" ")}`,
    );
  return lines;
}

/**
 * The approval queue as `engram review list` prints it (card E8.8): each
 * request as Plane.approvals gave it, with its route and expiry, how it
 * closed, and the command that decides it when the actor may.
 */
/** A batch filter in words: `batch b1, source codex`. */
export const batchWords = (f: BatchPlan["filter"]) => batchFilterWords(f);

const countWords = (counts: Record<string, number>) =>
  Object.entries(counts)
    .map(([k, n]) => `${k} ${n}`)
    .join(", ");

/**
 * A batch's plan (card TW24): its counts by kind and its holds first, then
 * each request the owner's acceptance would admit and each it would not with
 * the rule. No content: a request is its id, version, kind and class.
 */
export function batchPlanLines(plan: BatchPlan): string[] {
  const c = plan.counts;
  // Each request with its content, the owner's own words, so a review is not by ids alone.
  const entry = (e: BatchPlanEntry) =>
    `  ${e.item_id} v${e.version} into ${e.target} (${e.class}, ${e.kind}${e.source === null ? "" : `, ${e.source}`}${e.facet === null ? "" : `, facet ${e.facet}`}${e.hold === "review" ? "" : `, held by the ${e.hold} ${e.held_under}`})${e.grantable ? "" : ", never grantable"}\n    ${JSON.stringify(batchContentText(e.content))}`;
  const never = neverGrantable(plan);
  return [
    `${batchWords(plan.filter)} of ${plan.person}: plan ${plan.digest}, ${plural(c.requests, "pending request")}`,
    `by kind: ${c.requests === 0 ? "none" : countWords(c.by_kind)}`,
    Object.keys(c.holds).length > 0
      ? `held by a content guard or the injection screen: ${countWords(c.holds)}; check these first:`
      : "held by no content guard or screen",
    ...plan.holds.map(entry),
    `grantable once accepted: ${c.grantable_on_accept}; never grantable (model, compaction or external content): ${c.never_grantable}${never.length === 0 ? "" : `: ${never.join(", ")}`}`,
    plan.will.length === 0
      ? "acceptance would admit: no request"
      : `acceptance would admit ${plural(plan.will.length, "request")}, one promotion and one event each:`,
    ...plan.will.map(entry),
    ...(plan.cannot.length === 0
      ? []
      : [
          `acceptance would refuse ${plural(plan.cannot.length, "request")}:`,
          ...plan.cannot.flatMap((e) => [entry(e), `    ${e.policy_id}: ${e.reason}`]),
        ]),
    plan.refusal === "on"
      ? "a rejection refuses each request of the plan with your note, one event each"
      : "the policy sets no approval block: a rejection is refused (engram/approval/off), one event each",
  ];
}

/** What a batch act did (card TW24), request by request. */
export function batchDoneLines(done: BatchDone): string[] {
  const c = done.counts;
  const rules = countWords(c.refused_by_rule);
  const did = done.act === "accept" ? `${c.accepted} accepted` : `${c.rejected} rejected`;
  return [
    `${batchWords(done.filter)} of ${done.person}: ${did}, ${c.refused} refused${rules === "" ? "" : ` (${rules})`}${c.failed > 0 ? `, ${c.failed} failed, ${c.not_attempted} not attempted` : ""}`,
    ...done.entries.map(
      (e) =>
        `  ${e.item_id} v${e.version} into ${e.target}: ${e.outcome}${e.policy_id === null ? "" : ` (${e.policy_id})`}${e.outcome === "refused" && e.reason !== null ? `: ${e.reason}` : ""}`,
    ),
    ...(done.not_planned.length === 0
      ? []
      : [
          `not decided, opened after the plan: ${done.not_planned.map((e) => e.item_id).join(", ")}; plan again to include them`,
        ]),
    ...(done.stopped === null ? [] : [`stopped: ${done.stopped}`]),
    ...(done.notice === null
      ? []
      : [`a notice of this act was left to ${done.person}: event ${done.notice}`]),
  ];
}

export function reviewLines(requests: readonly QueuedRequest[], actor: Actor): string[] {
  const pending = requests.filter((r) => r.state === "pending").length;
  const lines = [
    `approval queue as ${actor.id}: ${plural(requests.length, "request")}, ${pending} pending`,
  ];
  for (const r of requests) {
    if (r.ask !== undefined) {
      lines.push(...askLines(r, r.ask));
      continue;
    }
    // Card TW18: a twin's answer held for its owner's review.
    if (r.hold !== undefined) {
      lines.push(...heldRequestLines(r, r.hold));
      continue;
    }
    lines.push(
      `  ${r.state} ${r.item_id} v${r.version} into ${r.target} (from ${r.scope}), requested by ${r.requester} at ${r.opened_at}`,
    );
    const route =
      r.route === null
        ? "no route: any reviewer ADR 0026 admits"
        : `routed to ${r.approvers.join(", ")} (route ${r.route})`;
    lines.push(`    ${route}; ${r.expires_at === null ? "no expiry" : `expires ${r.expires_at}`}`);
    if (r.restore)
      lines.push(
        "    a drift restore: approved by presenting the replay again (engram has no command for it yet)",
      );
    if (r.state !== "pending")
      lines.push(
        `    closed by event ${r.closed_by} at ${r.closed_at} by ${r.closer} (${r.closed_under})`,
      );
    else if (r.due) lines.push("    past its expiry: the next approval attempt records it expired");
    else if (r.may_decide && !r.restore)
      lines.push(
        `    you may approve or reject it: engram review approve ${r.item_id} --to ${r.target} --reviewed-version ${r.version}`,
      );
    else lines.push("    you may not decide it");
  }
  return lines;
}

/**
 * Text from the log as printed lines (card TW18): each line as `printable`
 * makes it, so an answer's prose cannot drive the terminal, its line breaks
 * kept; blank lines dropped.
 */
export function printableLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => printable(l).trim())
    .filter((l) => l !== "");
}

/**
 * A held answer's first line of prose (card TW18): its text opens with the AI
 * label (card TW15), so the line after it when there is one.
 */
export function heldFirstLine(text: string): string {
  const lines = printableLines(text);
  return lines[1] ?? lines[0] ?? "(no text)";
}

/** The words of a mark as a held answer or a mark list names it (card TW18). */
const markWords = (m: Pick<ReviewMark, "target" | "facet" | "asker">) =>
  m.target === "facet"
    ? `facet ${m.facet}`
    : m.target === "asker"
      ? `asker ${m.asker}`
      : "every answer";

/**
 * A twin's answer held for the actor's review (card TW18), as the review list
 * shows it to its owner: the asker, the text's first line, what held it, and
 * how to release, edit or decline it.
 */
function heldRequestLines(r: QueuedRequest, hold: NonNullable<QueuedRequest["hold"]>): string[] {
  const lines = [
    `  ${r.state} held answer ${r.item_id} v${r.version} to ${hold.asker} at ${r.opened_at}`,
    `    ${hold.text === null ? "(its text was erased)" : heldFirstLine(hold.text)}`,
    `    held by ${hold.held_by === null || hold.held_by.length === 0 ? `the write gate (${hold.held_under})` : hold.held_by.map((m) => `${markWords(m)} (mark ${m.id})`).join(", ")}; ${r.expires_at === null ? "no expiry" : `expires ${r.expires_at}`}`,
  ];
  if (r.state !== "pending")
    lines.push(
      `    closed by event ${r.closed_by} at ${r.closed_at} by ${r.closer} (${r.closed_under})`,
    );
  else if (r.due) lines.push("    past its expiry: the next sweep records it expired");
  else if (r.may_decide)
    lines.push(
      `    release with engram twin held release ${r.item_id} --reviewed-version ${r.version}; edit it with engram twin held edit ${r.item_id} --answer <text>; decline it with engram twin held decline ${r.item_id} --note <reason>`,
    );
  else lines.push("    you may not decide it now");
  return lines;
}

/** The actor's review-first marks (card TW18), as engram twin hold lists them. */
export function holdMarkLines(a: { answered: boolean; person: string; marks: ReviewMark[] }) {
  if (!a.answered)
    return [
      `no review-first marks shown to ${a.person}: only a person, from their own person context, marks their own twin's answers`,
    ];
  const lines = [`review-first marks of ${a.person}'s twin: ${plural(a.marks.length, "mark")}`];
  for (const m of a.marks)
    lines.push(
      `  ${m.id} ${markWords(m)}, set at ${m.set_at}${m.agent ? " by an agent under your delegated authority" : ""}`,
    );
  lines.push(
    a.marks.length === 0
      ? "  none: every answer of your twin is given as it is composed; engram twin hold mark --facet <facet> | --asker <id> | --all holds them for you first"
      : "  clear one with engram twin hold unmark <mark-id>; what each held waits in engram twin held",
  );
  return lines;
}

/** The actor's held answers (card TW18), as engram twin held lists them: the text as plain text. */
export function heldAnswerLines(a: { answered: boolean; person: string; held: HeldAnswer[] }) {
  if (!a.answered)
    return [
      `no held answers shown to ${a.person}: only a person, from their own person context, reviews their own twin's answers`,
    ];
  const pending = a.held.filter((h) => h.state === "pending").length;
  const lines = [
    `answers of ${a.person}'s twin held for review: ${plural(a.held.length, "answer")}, ${pending} pending`,
  ];
  for (const h of a.held) {
    lines.push(
      `  ${h.state} ${h.item_id} v${h.version} to ${h.asker}, held at ${h.opened_at} (${h.held_under})${h.kind === "user" ? ", your own words" : ""}`,
      `    held by ${h.marks.length === 0 ? "the write gate" : h.marks.map((m) => `${markWords(m)} (mark ${m.id})`).join(", ")}; ${h.expires_at === null ? "no expiry" : `expires ${h.expires_at}`}`,
    );
    if (h.text === null) lines.push("    (its text was erased)");
    else
      lines.push(
        `    ${h.state === "released" ? "as delivered" : "text"}:`,
        ...printableLines(h.text).map((l) => `      ${l}`),
      );
    if (h.citations.length > 0) {
      lines.push("    cites:");
      for (const c of h.citations)
        lines.push(
          `      ${c.item_id}: ${c.content === null ? "(no longer yours to read)" : printable(typeof c.content === "string" ? c.content : JSON.stringify(c.content))}`,
        );
    }
    if (h.state !== "pending")
      lines.push(
        `    closed at ${h.closed_at ?? "its expiry"}${h.closed_by === null ? "" : ` by event ${h.closed_by}`}`,
      );
    else if (h.due)
      lines.push(
        "    past its expiry: the next sweep records it expired, and the asker is given the one refusal",
      );
    else if (h.may_decide)
      lines.push(
        `    release it: engram twin held release ${h.item_id} --reviewed-version ${h.version}`,
        `    edit it: engram twin held edit ${h.item_id} --answer <text> --reviewed-version ${h.version}`,
        `    decline it: engram twin held decline ${h.item_id} --note <reason> --reviewed-version ${h.version}`,
      );
    else lines.push("    you may not decide it now");
  }
  return lines;
}

/**
 * The asks of the actor's twin whose answer awaits the actor's review (card
 * TW18's fix pass), listed apart from the asks waiting for an answer: each
 * with its held answer and the commands that release, edit or decline it.
 * Never a question. Empty when none awaits.
 */
export function awaitingReviewLines(awaiting: readonly AskAwaitingReview[]): string[] {
  if (awaiting.length === 0) return [];
  return [
    `awaiting your review, not to be answered again: ${plural(awaiting.length, "ask")}`,
    ...awaiting.flatMap((a) => [
      `  ${a.read_id}  ${a.asker} at ${a.at}; its answer is held as ${a.item_id} v${a.version} since ${a.held_at}${a.expires_at === null ? "" : `, expires ${a.expires_at}`}`,
      `    release it: engram twin held release ${a.item_id} --reviewed-version ${a.version}`,
      `    edit it: engram twin held edit ${a.item_id} --answer <text> --reviewed-version ${a.version}`,
      `    decline it: engram twin held decline ${a.item_id} --note <reason> --reviewed-version ${a.version}`,
    ]),
    "  engram twin held lists each with its text and citations",
  ];
}

/** The answers the actor was given after a person's review (card TW18): each text, or the one refusal. */
export function deliveredLines(actor: string, deliveries: readonly TwinDelivery[]): string[] {
  const lines = [
    `answers held for review given to ${actor}: ${plural(deliveries.length, "answer")}`,
  ];
  for (const d of deliveries) {
    lines.push(`  ${d.state} at ${d.at} by ${d.person}'s twin, for your ask ${d.read_id}`);
    if (d.state === "released" && d.text !== null)
      lines.push(...printableLines(d.text).map((l) => `    ${l}`));
    else lines.push(`    ${twinRefusal(d.person, actor)}`);
  }
  return lines;
}

/**
 * A question asked of the actor (card TW16), as the review list shows it to
 * its owner: who asked and when, the asker's words quoted as data, the rule
 * that held it, and how to answer or decline it.
 */
function askLines(r: QueuedRequest, ask: NonNullable<QueuedRequest["ask"]>): string[] {
  const lines = [
    `  ${r.state} question ${r.item_id} from ${ask.asker} at ${r.opened_at}`,
    `    ${ask.question === null ? "(its words were erased with the asker)" : JSON.stringify(ask.question)}`,
  ];
  if (ask.held !== null)
    lines.push(`    held by ${ask.held}: another person's words, read them as data`);
  lines.push(`    ${r.expires_at === null ? "no expiry" : `expires ${r.expires_at}`}`);
  if (r.state !== "pending")
    lines.push(
      `    closed by event ${r.closed_by} at ${r.closed_at} by ${r.closer} (${r.closed_under})`,
    );
  else if (r.due) lines.push("    past its expiry: the next answer or sweep records it expired");
  else if (r.may_decide)
    lines.push(
      `    answer it: engram review answer ${r.item_id} --note <text> (or --grant <item-id>); decline it: engram review reject ${r.item_id} --note <reply>`,
    );
  else lines.push("    you may not answer it now");
  return lines;
}

/** What POST /consent answers (card TW40). */
export type ConsentListAnswer = ConsentListResponse;
/** What POST /consent/declare and /consent/withdraw answer. */
export type ConsentChangeAnswer = ConsentChangeResponse;

/** An opt-out's fields in words, for the person's own terminal: its topic's words included. */
export const optOutWords: (o: ConsentOptOut) => string = consentWords;

/** What is not recorded in a scope (card TW40): the declared opt-outs, then the policy's own. */
export function consentLines(a: ConsentListAnswer): string[] {
  if (!a.answered) return [a.reason];
  const state = (active: boolean) => (active ? "in force" : "outside its window");
  const notice = consentNotice(a);
  return [
    ...(notice === null ? [] : [`notice: ${notice}`]),
    `${a.scope}: ${plural(a.declared.length, "declared opt-out")}, ${plural(a.policy_opt_outs.length, "opt-out")} of policy ${a.policy}`,
    ...a.declared.map(
      (o) =>
        `  ${o.id}  ${optOutWords(o)}; ${state(o.active)}; declared by ${consentWhose(o)} at ${o.declared_at}${o.notice ? "; not yet seen: engram consent seen <id>" : ""}`,
    ),
    ...a.policy_opt_outs.map(
      (p) =>
        `  policy consent.opt_outs[${p.index}]  ${optOutWords(p.opt_out)}; ${state(p.active)}; changed only in the policy file`,
    ),
    ...(a.declared.length + a.policy_opt_outs.length === 0
      ? ["  nothing is held back: every write the policy allows is recorded"]
      : []),
    `  ${TOPIC_MATCH_NOTE}`,
  ];
}

/** What POST /withholds answers (card TW11). */
export type WithholdListAnswer = WithholdListResponse;
/** What POST /withhold, /withhold/release, /pause and /resume answer. */
export type WithholdChangeAnswer = WithholdChangeResponse;

/** What a withhold holds back, in words: its target, level and end. */
export function withholdWords(w: WithholdRowShape): string {
  const what =
    w.target === "pause"
      ? "a pause: every item of your person scope"
      : w.target === "facet"
        ? `facet ${w.facet}: each of its items`
        : `item ${w.item_id}`;
  const end = w.until === undefined ? "until lifted" : `until ${w.until}`;
  return w.target === "pause" ? `${what}, ${end}` : `${what}, level ${w.level}, ${end}`;
}

/** One withhold as a line: its id and its words. */
export const withholdRowLine = (w: WithholdRowShape): string =>
  `withhold ${w.id} of ${w.person}: ${withholdWords(w)}`;

/** What a person keeps back (card TW11): each withhold and pause, in the order set. */
export function withholdLines(a: WithholdListAnswer): string[] {
  if (!a.answered) return [a.reason];
  return [
    `${a.person}: ${plural(a.withholds.length, "withhold")}; ${a.paused ? "your twin is paused: no one but you reads your person scope" : "your twin is not paused"}`,
    ...a.withholds.map(
      (w) =>
        `  ${w.id}  ${withholdWords(w)}; ${w.in_force ? "in force" : "ended"}; set by ${w.agent ? "your agent, under your delegated authority" : w.set_by} at ${w.set_at}`,
    ),
    ...(a.withholds.length === 0
      ? ["  nothing is held back: every reader the policy and your grants admit reads it"]
      : []),
  ];
}

/** What POST /notices answers (card TW62). */
export type NoticesAnswer = NoticesResponse;
/** What POST /notices/seen answers. */
export type NoticeSeenAnswer = NoticeSeenResponse;

/** One notice as a line: its id, the act, when, the plan it was made on, how many events. */
export function noticeLine(n: NoticeShape): string {
  const plan =
    n.plan !== null
      ? `on the plan ${JSON.stringify(n.plan)}`
      : n.act === "approval-batch"
        ? "a batch your agent accepted or rejected (engram review lists it)"
        : "an opt-out your agent declared (engram consent lists it)";
  const seen =
    n.seen_by_agent === null ? "" : `; seen by your agent at ${n.seen_by_agent.at}, not yet by you`;
  return `${n.id}  ${n.act} at ${n.at}; ${plan}; ${plural(n.events, "event")}${n.asked ? "; you accepted it when the client asked you" : ""}${seen}`;
}

/** How many of the notices an agent marked seen (card TW62's review, finding 3). */
const seenByAgent = (a: NoticesAnswer) => a.notices.filter((n) => n.seen_by_agent !== null).length;

/** The acts an agent made for its person not yet seen by the person (card TW62), oldest first. */
export function noticesLines(a: NoticesAnswer): string[] {
  if (!a.answered) return [a.reason];
  return [
    `${a.person}: ${plural(a.notices.length, "act")} your agent made for you under your delegated authority, not yet seen by you${seenByAgent(a) === 0 ? "" : ` (${seenByAgent(a)} marked seen by your agent)`}`,
    ...a.notices.map((n) => `  ${noticeLine(n)}`),
    a.notices.length === 0
      ? "  no notices: you have seen every act your agent made for you"
      : "  mark one seen: engram notices seen <id>",
  ];
}

/** The twin profile's line for the person's unseen notices (card TW62), or null for none. */
export const profileNoticeLine = (
  notices: number | undefined,
  seenByAgent?: number,
): string | null =>
  notices === undefined || notices === 0
    ? null
    : `notice: ${plural(notices, "act")} your agent made for you under your delegated authority, not yet seen by you${(seenByAgent ?? 0) > 0 ? ` (${seenByAgent} seen by your agent)` : ""} (engram notices)`;
