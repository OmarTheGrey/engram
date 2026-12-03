// The findings view (card E8.7) below the browser: on its fixture workspace
// (fixtures/workspaces/findings/, seeded under one policy and linted under a
// stricter one) through the generated client in process, the viewer's open
// findings are the ones core's projection gives it; each resolve action is
// one write event in the plane's log, and a resolved finding leaves the list.
// And the view's pure logic (@engram/view's findings.ts): grouping, the
// suggested action, the scopes a move offers, a form read into an action.
import {
  actionFrom,
  emptyResolveDraft,
  findingGroups,
  findingSubject,
  resolveOutcome,
  retireQuestion,
  scopeChoices,
  suggestedAction,
} from "@engram/view";
import { describe, expect, it } from "vitest";
import type { Actor, OpenFinding } from "../src/api/index.ts";
import { fetchFindings, resolveFinding } from "../src/data.ts";
import { findingsWorkspace } from "./workspace.ts";

const ID = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [FIRST, DUPLICATE, EPISODE, AGENT] = [ID(1), ID(2), ID(3), ID(4)];

describe("the findings view's workspace", () => {
  it("lands every write under the seed policy, then lints three findings under its own", async () => {
    const { decisions, workspace } = await findingsWorkspace();
    expect(decisions).toEqual([
      `${FIRST} allow`,
      `${DUPLICATE} allow`,
      `${EPISODE} allow`,
      `${AGENT} allow`,
      `${EPISODE} lint scope-class-mismatch`,
      `${DUPLICATE} lint duplicate`,
      `${AGENT} lint missing-provenance`,
    ]);
    expect(workspace.policy).toMatchObject({ id: "fixture.findings", version: 2 });
  });

  it("shows dana all three with their items, sam the team's two, eve none; and appends nothing", async () => {
    const { client, viewer, workload, workspace } = await findingsWorkspace();
    const logged = workspace.plane.events().length;
    const shown = async (actor: Actor) =>
      (await fetchFindings(client, actor)).findings.map((f) => [f.lint_id, f.item_id, f.scope]);
    expect(await shown(viewer)).toEqual([
      ["scope-class-mismatch", EPISODE, "team:core"],
      ["duplicate", DUPLICATE, "team:core"],
      ["missing-provenance", AGENT, "person:dana"],
    ]);
    expect(await shown(workload.actors.sam as Actor)).toEqual([
      ["scope-class-mismatch", EPISODE, "team:core"],
      ["duplicate", DUPLICATE, "team:core"],
    ]);
    expect(await shown(workload.actors.eve as Actor)).toEqual([]);
    const { findings, policy } = await fetchFindings(client, viewer);
    expect(policy).toBe("fixture.findings v2");
    expect(findings.map((f) => f.item?.id)).toEqual([EPISODE, DUPLICATE, AGENT]);
    expect(workspace.plane.events()).toHaveLength(logged);
  });

  it("each action is one write event the plane decides, and the finding it answers leaves the list", async () => {
    const { client, viewer, workspace, workload } = await findingsWorkspace();
    const [mismatch, duplicate, missing] = (await fetchFindings(client, viewer)).findings as [
      OpenFinding,
      OpenFinding,
      OpenFinding,
    ];
    const before = workspace.plane.events().length;
    // sam may not move dana's item: a deny event, and the finding stays.
    const sam = workload.actors.sam as Actor;
    const refused = await resolveFinding(client, sam, mismatch.id, {
      kind: "edit-scope",
      scope: "person:sam",
    });
    expect(resolveOutcome(refused)).toMatchObject({ decision: "deny", op: "write" });
    const retired = await resolveFinding(client, viewer, duplicate.id, { kind: "retire" });
    const moved = await resolveFinding(client, viewer, mismatch.id, {
      kind: "edit-scope",
      scope: "person:dana",
    });
    const sourced = await resolveFinding(client, viewer, missing.id, {
      kind: "add-provenance",
      ref: "doc/build-notes",
    });
    for (const r of [retired, moved, sourced])
      expect(r.event).toMatchObject({ op: "write", decision: "allow", actor: "person:dana" });
    // A retired version is withheld from the answer, as the read filter withholds it (E8.7-1).
    expect(retired.item).toBeNull();
    expect(moved.item).toMatchObject({ id: EPISODE, scope: "person:dana", version: 2 });
    // The agent's note stays model-kind, its provenance actor kept (E8.7-4).
    expect(sourced.item?.provenance).toMatchObject({
      ref: "doc/build-notes",
      kind: "model",
      actor: "person:dana",
    });
    expect(
      workspace.plane
        .events()
        .slice(before)
        .map((e) => [e.op, e.decision, e.item_id]),
    ).toEqual([
      ["write", "deny", EPISODE],
      ["write", "allow", DUPLICATE],
      ["write", "allow", EPISODE],
      ["write", "allow", AGENT],
    ]);
    expect((await fetchFindings(client, viewer)).findings).toEqual([]);
  });
});

/** An open finding as POST /findings answers it, every field but those given at a plain default. */
function finding(over: Partial<OpenFinding>): OpenFinding {
  return {
    id: ID(100),
    seq: 1,
    ts: "2026-11-20T10:00:00.000Z",
    lint_id: "duplicate",
    severity: "warn",
    message: "it restates another item",
    evidence: "",
    item_id: ID(1),
    scope: "team:core",
    linter: "person:dana",
    policy_id: "fixture.findings/lint/duplicate",
    item: null,
    ...over,
  };
}

describe("the findings view's logic", () => {
  it("groups by lint and scope, the most serious first, each group in the order found", () => {
    const groups = findingGroups([
      finding({ id: ID(103), seq: 3, lint_id: "orphan", severity: "warn" }),
      finding({ id: ID(101), seq: 1, lint_id: "duplicate", scope: "person:dana" }),
      finding({ id: ID(104), seq: 4, lint_id: "scope-class-mismatch", severity: "error" }),
      finding({ id: ID(102), seq: 2, lint_id: "duplicate", scope: "person:dana" }),
      finding({ id: ID(105), seq: 5, lint_id: "near-duplicate-tier", severity: "info" }),
      finding({ id: ID(106), seq: 6, lint_id: "duplicate", scope: "team:core" }),
    ]);
    expect(groups.map((g) => [g.key, g.severity, g.findings.map((f) => f.id)])).toEqual([
      ["scope-class-mismatch team:core", "error", [ID(104)]],
      ["duplicate person:dana", "warn", [ID(101), ID(102)]],
      ["duplicate team:core", "warn", [ID(106)]],
      ["orphan team:core", "warn", [ID(103)]],
      ["near-duplicate-tier team:core", "info", [ID(105)]],
    ]);
  });

  it("suggests the action that usually answers a lint, retire for the rest", () => {
    expect(
      ["scope-class-mismatch", "missing-provenance", "orphan", "source-changed", "duplicate"].map(
        suggestedAction,
      ),
    ).toEqual(["edit-scope", "add-provenance", "add-provenance", "add-provenance", "retire"]);
  });

  it("offers a move into the viewer's other member scopes", () => {
    const dana = { memberships: ["person:dana", "team:core", "role:lead"] };
    expect(scopeChoices(dana, finding({ scope: "team:core" }))).toEqual([
      "person:dana",
      "role:lead",
    ]);
    // The item's own scope, when shown, wins over the linted scope.
    const shown = finding({ item: { scope: "person:dana" } as OpenFinding["item"] });
    expect(scopeChoices(dana, shown)).toEqual(["team:core", "role:lead"]);
  });

  it("reads a form into an action, or says what it lacks", () => {
    const draft = (over: Partial<ReturnType<typeof emptyResolveDraft>>) => ({
      ...emptyResolveDraft("retire"),
      ...over,
    });
    expect(actionFrom(draft({}))).toEqual({ kind: "retire" });
    expect(actionFrom(draft({ kind: "edit-scope" }))).toMatch(/name the scope/);
    // The scope's form is the server's to check (E8.7-9): the draft passes it on.
    expect(actionFrom(draft({ kind: "edit-scope", scope: "nowhere" }))).toEqual({
      kind: "edit-scope",
      scope: "nowhere",
    });
    // Nothing is preselected (E8.7-2).
    expect(emptyResolveDraft().kind).toBeNull();
    expect(actionFrom(emptyResolveDraft())).toMatch(/choose an action/);
    expect(actionFrom(draft({ kind: "edit-scope", scope: " person:dana " }))).toEqual({
      kind: "edit-scope",
      scope: "person:dana",
    });
    expect(actionFrom(draft({ kind: "add-provenance", ref: "  " }))).toMatch(/where the content/);
    expect(
      actionFrom(
        draft({ kind: "add-provenance", ref: " doc/a ", model: "p/m", sessionEntryId: "" }),
      ),
    ).toEqual({ kind: "add-provenance", ref: "doc/a", model: "p/m" });
  });

  it("names a finding's item by its content only when the viewer may read it", () => {
    expect(findingSubject(finding({}))).toEqual({ text: ID(1), readable: false });
    expect(retireQuestion(finding({}))).toBe(
      `Retire item ${ID(1)} (its owner is not shown to you)? This writes its next version retired; reads stop returning it.`,
    );
    expect(
      retireQuestion(finding({ item: { owner: "person:sam" } as OpenFinding["item"] })),
    ).toContain("(owned by person:sam)");
    const item = { content: "The freeze starts on Friday." } as OpenFinding["item"];
    expect(findingSubject(finding({ item }))).toEqual({
      text: "The freeze starts on Friday.",
      readable: true,
    });
  });
});
