// Card GV24: the Govern console's fixture workspace (fixtures/workspaces/
// govern/) and the console's calls on it, in process through the generated
// client: the decisions the workload leaves, view as from the lead's side for
// sam (who reaches a pay team the lead does not), the withheld-recall counts
// per purpose, and what each dashboard's view logic makes of the lead's own
// timeline. Nothing the lead may not read reaches any answer.

import { readGuard } from "@engram/core";
import { SLO_WHAT, STATS_NOTES, STATS_REFUSAL, UNVERIFIED, WITHHELD_NOTES } from "@engram/server";
import {
  byActor,
  byOp,
  byOperation,
  decisionTotals,
  heldAmong,
  openedRequests,
  plainText,
  viewAsLines,
  withheldTable,
} from "@engram/view";
import { describe, expect, test } from "vitest";
import type { Actor } from "../src/api/index.ts";
import { fetchApprovals } from "../src/data.ts";
import {
  fetchCounts,
  fetchEvents,
  fetchEventsById,
  fetchGuardStats,
  fetchPolicy,
  fetchViewAs,
  fetchWithheld,
} from "../src/govern-data.ts";
import { actsOf, byRule } from "../src/rules.ts";
import { governWorkspace } from "./workspace.ts";

const id = (n: number) => `01940000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const HIDDEN = id(105);

describe("card GV24: the Govern console on its fixture workspace", () => {
  test("the workload's writes: allowed, one denied, one held for review; and its guards", async () => {
    const f = await governWorkspace();
    expect(f.decisions.filter((d) => d.endsWith(" deny"))).toEqual([`${id(108)} deny`]);
    expect(f.decisions.filter((d) => d.startsWith(id(109)))).toEqual([`${id(109)} allow`]);
    expect(f.decisions.filter((d) => d.startsWith("guard support")).length).toBe(6);
    expect(f.decisions.filter((d) => d === "guard support 0").length).toBe(3);
  });

  test("the lead's timeline holds no event of the pay team, and the dashboards count only it", async () => {
    const f = await governWorkspace();
    const lead = f.workload.actors.lead as Actor;
    const events = await fetchEvents(f.client, lead);
    expect(JSON.stringify(events)).not.toContain(HIDDEN);
    expect(JSON.stringify(events)).not.toContain("canary");
    // The org write is allowed as a candidate: the queue says it opened a request, so it is held.
    const opened = openedRequests((await fetchApprovals(f.client, lead)).requests);
    const held = heldAmong(await fetchEventsById(f.client, lead, opened), opened);
    const counts = await fetchCounts(f.client, lead);
    expect(counts.total).toBe(events.length);
    const acts = actsOf(counts, held);
    const totals = decisionTotals(acts);
    expect(totals.deny).toBeGreaterThanOrEqual(1);
    expect(totals.held).toBe(1);
    const rules = byRule(acts);
    const rule = (key: string) => rules.find((r) => r.key === key);
    expect(rule("fixture.govern/write/org")).toMatchObject({ allow: 0, held: 1, deny: 0 });
    expect(rule("fixture.govern/write/team")).toMatchObject({ held: 0, deny: 1 });
    // Most first, and every breakdown adds up to the one tally, held and allowed apart.
    expect(rules[0]?.key).toBe("fixture.govern/read/person");
    expect(rules.length).toBeGreaterThan(1);
    for (const rows of [rules, byOp(acts), byActor(acts)])
      for (const k of ["allow", "held", "ask", "deny", "total"] as const)
        expect(
          rows.reduce((n, r) => n + r[k], 0),
          k,
        ).toBe(totals[k]);
    // Without the queue's answer nothing is held, and nothing claims to be.
    expect(decisionTotals(actsOf(counts, null)).held).toBe(0);
    // The guards told apart are the reads whose reason the plane marked as one.
    expect(byOperation(acts).find((r) => r.key === "guard")?.total ?? 0).toBe(
      events.filter((e) => readGuard(e) !== null).length,
    );
    expect((await fetchPolicy(f.client)).policy.purposes?.list).toEqual(["support", "payroll"]);
  });

  test("view as sam: the lead's own items sam reaches, the pay team's never; a purpose narrows them", async () => {
    const f = await governWorkspace();
    const lead = f.workload.actors.lead as Actor;
    const sam = f.workload.actors.sam as Actor;
    const plain = await fetchViewAs(f.client, lead, { as: sam, question: "release" });
    expect(
      viewAsLines(plain)
        .map((l) => l.id)
        .sort(),
    ).toEqual([id(101), id(102), id(103), id(104)].sort());
    expect(JSON.stringify(plain)).not.toContain(HIDDEN);
    expect(JSON.stringify(plain)).not.toContain("canary");
    const support = await fetchViewAs(f.client, lead, {
      as: sam,
      question: "release",
      purpose: "support",
    });
    expect(
      viewAsLines(support)
        .map((l) => l.id)
        .sort(),
    ).toEqual([id(101), id(102)].sort());
    expect(viewAsLines(plain).find((l) => l.id === id(103))).toMatchObject({
      level: "sensitive",
      category: "pay",
    });
  });

  test("the withheld-recall counts: support shown, payroll and none below the minimum", async () => {
    const f = await governWorkspace();
    const t = withheldTable(await fetchWithheld(f.client));
    expect(t.categories).toEqual(["general", "pay", "health"]);
    const row = (p: string) => t.rows.find((r) => r.purpose === p);
    expect(row("support")?.guards).toEqual({ value: 5, text: "5 to 9" });
    // Three of six found nothing: below the minimum of five.
    expect(row("support")?.releasedNothing).toEqual({ value: null, text: "not shown" });
    expect(row("payroll")?.guards.value).toBeNull();
    expect(row("No purpose")?.guards).toEqual({ value: 5, text: "5 to 9" });
    // Every count, shown or not, names nothing: no id, actor or scope.
    const text = JSON.stringify(await fetchWithheld(f.client));
    for (const word of ["person:", "team:", HIDDEN]) expect(text).not.toContain(word);
  });

  test("no refusal or note the pages show names a card or a decision record", () => {
    const shown = [
      STATS_REFUSAL,
      SLO_WHAT,
      ...STATS_NOTES,
      ...WITHHELD_NOTES,
      ...Object.values(UNVERIFIED).flatMap((u) => [u.clause, u.remedy]),
    ].map(plainText);
    for (const s of shown) expect(s).not.toMatch(/\bcards? [A-Z]+\d|ADR \d{4}/);
  });

  test("the guard statistics count the workload's thirteen guards, read without a timing run", async () => {
    const f = await governWorkspace();
    const s = await fetchGuardStats(f.client);
    expect(s.guards).toBe(13);
    expect(s.surfaces).toEqual({ in_process: 13 });
    expect(s.slo?.source).toMatch(/console's service level/);
    expect(s.snapshot).not.toBeNull();
  });
});
