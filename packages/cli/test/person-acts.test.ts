// Card TW62, the acceptance test: every person-only act through the MCP.
// Under the twin profile with an approval route naming `owner`, Dana's agent
// session (`engram mcp --as person:dana`, delegated authority, in process
// with the CLI's tools) completes each of the eight acts the code can reach
// today (1, 2, 3, 6, 7 and 8; 4 and 5 are cards not built) through its MCP
// tool, end to end. Each first call answers a plan and a confirm token naming
// what it changes; the second carries the token and acts. Each allowed event
// is attested `delegated` and its reason names the act as the agent's for
// Dana with its plan. Each act is a notice on Dana's twin profile and on
// twin_notices until it is marked seen, which the agent may do too. Where the
// client declares form elicitation the person is asked and the answer is in
// the reason; a decline does nothing; a client that cannot be asked does not
// stop the act. Under --authority model the same calls are refused as before.
// Temporary homes and folders only; no network, no model.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Actor,
  allEvents,
  confirmationOf,
  type MemoryEvent,
  type MemoryItem,
  type Policy,
  parsePolicy,
} from "@engram/core";
import { attestations, createApp } from "@engram/server";
import { describe, expect, it } from "vitest";
import {
  type AgentWorkspace,
  agentClient,
  agentWorkspace,
  askingAgentClient,
  DANA_X,
  SAM,
  userItem,
} from "../../mcp/test/agent-helpers.ts";
import { NOW } from "../../mcp/test/helpers.ts";
import { mcpExtraTools } from "../src/mcp-tools.ts";
import type { Io } from "../src/run.ts";
import { REPO, tempDir } from "./helpers.ts";

process.env.ENGRAM_OFFLINE = "1";

const TWIN = parsePolicy(
  readFileSync(join(REPO, "packages/pi-package/profiles/twin.yaml"), "utf8"),
  "twin.yaml",
);
/** The twin profile with card TW16's route: a question asked of a person waits for its owner. */
const POLICY: Policy = {
  ...TWIN,
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 86_400 }] },
};
const KIM: Actor = { id: "person:kim", level: "person", memberships: ["person:kim", "org"] };
const LEE: Actor = { id: "person:lee", level: "person", memberships: ["person:lee", "org"] };
const DANA = { ...DANA_X, source: "user" as const };
const AGENT_ACT = "an agent's act for person:dana under its delegated authority";
const FACT = { facet: "preferences", key: "updates", value: "written, weekly" };

/** A temporary home and project, and the CLI tools bound to them. */
async function launch() {
  const home = await tempDir();
  const project = await tempDir();
  mkdirSync(join(home, ".engram"), { recursive: true });
  let n = 0;
  const io: Io = {
    out: () => undefined,
    err: () => undefined,
    cwd: project,
    home,
    now: () => NOW,
    newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    env: { ENGRAM_OFFLINE: "1", HOME: home, USERPROFILE: home },
    nodeVersion: process.versions.node,
    repo: undefined,
  };
  return { home, project, extraTools: mcpExtraTools({ io, flags: {}, allowPaths: [] }) };
}

/** An agent session whose client declares form elicitation and answers `answer`; null declares none. */
async function askingSession(
  ws: AgentWorkspace,
  extraTools: Awaited<ReturnType<typeof launch>>["extraTools"],
  answer: "accept" | "decline" | null,
) {
  const { call, asked } = await askingAgentClient(ws, answer, DANA_X, { extraTools });
  const act = async (name: string, args: Record<string, unknown>) => {
    const first = await call(name, args);
    expect(first.structured.outcome, `${name}: ${first.text}`).toBe("plan");
    return {
      plan: String(first.structured.plan),
      done: await call(name, { ...args, confirm: first.structured.confirm }),
    };
  };
  return { call, act, asked };
}

/** The events appended since `before`. */
const since = (ws: AgentWorkspace, before: number): MemoryEvent[] =>
  allEvents(ws.raw).slice(before);

/**
 * Each allowed event of `events` is attested delegated and names the act as
 * the agent's, with `shown`'s plan: a CLI tool shows core's plan, then the
 * arguments it resolved.
 */
function accountable(ws: AgentWorkspace, events: readonly MemoryEvent[], shown: string) {
  const plan = shown.split(" (resolved: ")[0] as string;
  const allowed = events.filter((e) => e.decision === "allow");
  expect(
    allowed.length,
    JSON.stringify(events.map((e) => [e.policy_id, e.reason])),
  ).toBeGreaterThan(0);
  const byEvent = new Map(attestations(ws.raw).map((a) => [a.event_id, a]));
  for (const e of allowed) {
    expect(byEvent.get(e.id)?.method, `${e.policy_id}: attested`).toBe("delegated");
    expect(e.reason, e.policy_id).toContain(AGENT_ACT);
    expect(e.reason, e.policy_id).toContain(JSON.stringify(plan));
  }
}

/** The person's own setting: an opt-out, a withhold and a pause, a guess, and three questions. */
async function setting(ws: AgentWorkspace) {
  const plane = ws.workspace.plane;
  const optOut = await plane.declareConsent(DANA, { scope: DANA.id, topic: "salary" }, NOW);
  expect(optOut.decision).toBe("allow");
  await plane.write(DANA, userItem(110, DANA.id, "Dana's roadmap draft."), NOW);
  const held = await plane.withhold(DANA, { item_id: userItem(110, DANA.id, "").id }, NOW);
  expect(held.decision).toBe("allow");
  const paused = await plane.pause(DANA, NOW);
  expect(paused.decision).toBe("allow");
  const asks: string[] = [];
  for (const asker of [SAM, KIM, LEE]) {
    const sent = await plane.askPerson(
      { ...asker, source: "user" },
      DANA.id,
      `When does the team ship? (${asker.id})`,
      NOW,
    );
    expect(sent.decision, sent.event.reason).toBe("allow");
    asks.push(sent.ask_id as string);
  }
  return {
    optOut: optOut.opt_out?.id as string,
    withhold: held.withhold?.id as string,
    asks,
  };
}

describe("card TW62: every person-only act through the MCP", () => {
  it("an agent under delegated authority completes each act, planned, attested, recorded and a notice until seen", async () => {
    const ws = await agentWorkspace(POLICY);
    const { project, home, extraTools } = await launch();
    const s = await setting(ws);
    const dana = await agentClient(ws, DANA_X, { extraTools });
    const plan = async (name: string, args: Record<string, unknown>) => {
      const first = await dana.call(name, args);
      expect(first.structured.outcome, `${name}: ${first.text}`).toBe("plan");
      return { text: String(first.structured.plan), token: String(first.structured.confirm) };
    };
    const acted = async (name: string, args: Record<string, unknown>) => {
      const p = await plan(name, args);
      const before = allEvents(ws.raw).length;
      const done = await dana.call(name, { ...args, confirm: p.token });
      expect(done.isError, `${name}: ${done.text}`).toBe(false);
      for (const line of done.text.split("\n"))
        expect(line, name).not.toMatch(/themselves|leave it to them|by their own act/);
      const events = since(ws, before);
      accountable(ws, events, p.text);
      return { plan: p.text, done, events };
    };

    // Act 6: withdraw the person's opt-out; its plan names it.
    const withdrawn = await acted("memory_consent_withdraw", { id: s.optOut });
    expect(withdrawn.plan).toContain(s.optOut);
    expect(withdrawn.events.at(-1)?.policy_id).toBe("engram/consent/withdraw");

    // Act 6: mark an agent's declaration seen (a declaration of a whole source is a notice).
    const declared = await dana.call("memory_consent_declare", {
      from: "document",
      for_minutes: 120,
    });
    expect(declared.isError, declared.text).toBe(false);
    const declaredId = (declared.structured.opt_out as { id: string }).id;
    const seen = await acted("memory_consent", { seen: declaredId });
    expect(seen.events.at(-1)?.policy_id).toBe("engram/consent/seen");

    // Act 7: release the withhold, then resume after the pause.
    const released = await acted("twin_withholds", { release: s.withhold });
    expect(released.plan).toContain(s.withhold);
    expect(released.events.at(-1)?.policy_id).toBe("engram/withhold/release");
    const resumed = await acted("twin_withholds", { resume: true });
    expect(resumed.events.at(-1)?.policy_id).toBe("engram/withhold/resume");

    // Act 3: confirm the twin's guess; absent confirmation.delegated is open.
    const guess = await dana.call("twin_fact", FACT);
    expect(guess.isError, guess.text).toBe(false);
    const guessId = String(guess.structured.item_id);
    const confirmed = await acted("twin_confirm", { item_id: guessId });
    expect(confirmed.plan).toContain(guessId);
    expect(confirmed.done.structured.confirmed).toBe("confirmed");
    const statement = (confirmed.done.structured.item as MemoryItem).id;
    expect(confirmationOf(ws.raw, statement)).toMatchObject({
      proposal_id: guessId,
      delegated: true,
    });

    // Act 8: answer one question with a note, one with a grant, decline the third.
    const [byNote, byGrant, declined] = s.asks as [string, string, string];
    const note = await acted("memory_approve", {
      item_id: byNote,
      to: DANA.id,
      note: "We ship on Thursdays.",
    });
    expect(note.plan).toContain(byNote);
    expect(note.events.map((e) => e.policy_id)).toContain("engram/ask/answered");
    const shared = userItem(100, DANA.id, "").id;
    const grant = await acted("memory_approve", { item_id: byGrant, to: DANA.id, grant: shared });
    expect(grant.plan).toContain(shared);
    expect(grant.events.map((e) => e.policy_id)).toContain("engram/ask/answered");
    const decline = await acted("memory_reject", { item_id: declined, reason: "Not now." });
    expect(decline.plan).toContain(declined);
    expect(decline.events.at(-1)?.policy_id).toBe("engram/approval/refused");

    // Act 1: import a list as the person's own, as at the CLI: import:<person>, kind import.
    writeFileSync(join(project, "list.txt"), "- Prefers written updates.\n- Works from Cairo.\n");
    const imported = await acted("memory_import", { claude: "list.txt", as_person: true });
    expect(imported.plan).toContain("import:person:dana");
    const rows = imported.events.filter((e) => e.op === "write" && e.decision === "allow");
    expect(rows).toHaveLength(2);
    for (const e of rows) {
      expect(e.actor).toBe("import:person:dana");
      expect(e.item?.provenance.kind).toBe("import");
    }

    // Act 2: a key that outranks the agent, a person's user key and an import key.
    for (const source of ["user", "import"] as const) {
      const key = await acted("engram_key_create", { source, as_person: true });
      expect(key.done.structured.delegate).toBe(false);
      expect(key.done.text).not.toMatch(/egk_[0-9a-f]+_[0-9A-Za-z]{20,}/);
      const secret = readFileSync(String(key.done.structured.secret_file), "utf8").trim();
      expect(key.done.text).not.toContain(secret);
      expect(String(key.done.structured.secret_file).startsWith(home)).toBe(true);
      expect(key.events.at(-1)?.policy_id).toBe("engram/key/minted");
    }

    // The notices: one per act but the seen mark, on twin_notices and the profile. The
    // declaration the agent marked seen stays listed as seen by it (card TW62's review,
    // finding 3), until the person's own mark.
    const listed = await dana.call("twin_notices", {});
    expect(listed.isError, listed.text).toBe(false);
    const notices = listed.structured.notices as {
      id: string;
      act: string;
      plan: string;
      seen_by_agent: unknown;
    }[];
    expect(notices.filter((n) => n.seen_by_agent !== null).map((n) => [n.id, n.act])).toEqual([
      [declaredId, "consent-declare"],
    ]);
    expect(new Set(notices.map((n) => n.act))).toEqual(
      new Set([
        "consent-declare",
        "consent-withdraw",
        "withhold-release",
        "withhold-resume",
        "confirm",
        "ask-answer",
        "ask-decline",
        "import",
        "key",
      ]),
    );
    expect(notices.filter((n) => n.act === "ask-answer")).toHaveLength(2);
    expect(notices.filter((n) => n.act === "key")).toHaveLength(2);
    expect(notices.filter((n) => n.act === "import")).toHaveLength(1);
    const profile = await dana.call("twin_profile", {});
    expect(profile.structured.notices).toBe(notices.length);
    // Marking one seen is the agent's to do as well, through its own plan.
    const first = notices[0] as { id: string };
    const marked = await acted("twin_notices", { seen: first.id });
    expect(marked.events.at(-1)?.policy_id).toBe("engram/notice/seen");
    const after = await dana.call("twin_notices", {});
    const still = (after.structured.notices as { id: string; seen_by_agent: unknown }[]).find(
      (n) => n.id === first.id,
    );
    expect(still?.seen_by_agent).not.toBeNull();
  });

  it("asks the person where the client can be asked: an accept is recorded, a decline does nothing", async () => {
    const ws = await agentWorkspace(POLICY);
    const { extraTools } = await launch();
    const s = await setting(ws);
    const accept = await askingSession(ws, extraTools, "accept");
    const before = allEvents(ws.raw).length;
    const r = await accept.act("memory_consent_withdraw", { id: s.optOut });
    expect(r.done.isError, r.done.text).toBe(false);
    expect(accept.asked).toHaveLength(1);
    expect(accept.asked[0]).toContain(s.optOut);
    const [event] = since(ws, before).filter((e) => e.decision === "allow");
    expect(event?.reason).toContain("which the person accepted when the client asked them");

    const decline = await askingSession(ws, extraTools, "decline");
    const quiet = allEvents(ws.raw).length;
    const d = await decline.act("twin_withholds", { release: s.withhold });
    expect(d.done.isError, d.done.text).toBe(false);
    expect(d.done.structured.outcome).toBe("declined");
    expect(allEvents(ws.raw).length).toBe(quiet);

    const unasked = await askingSession(ws, extraTools, null);
    const u = await unasked.act("twin_withholds", { release: s.withhold });
    expect(u.done.isError, u.done.text).toBe(false);
    expect(u.done.structured.decision).toBe("allow");
  });

  it("under --authority model, each act is refused as before", async () => {
    const ws = await agentWorkspace(POLICY);
    const { extraTools } = await launch();
    const s = await setting(ws);
    const model = await agentClient(ws, DANA_X, { extraTools, authority: "model" });
    const withdraw = await model.act("memory_consent_withdraw", { id: s.optOut });
    expect(withdraw.text).toContain("engram/consent/owner");
    const release = await model.act("twin_withholds", { release: s.withhold });
    expect(release.text).toContain("engram/withhold/owner");
    const answer = await model.act("memory_approve", {
      item_id: s.asks[0],
      to: DANA.id,
      note: "No.",
    });
    expect(answer.text).toContain("engram/ask/source");
    const key = await model.act("engram_key_create", { source: "import", as_person: true });
    expect(key.isError).toBe(true);
    // Nothing the model session tried is a notice.
    const listed = await model.call("twin_notices", {});
    expect(listed.structured.notices ?? []).toEqual([]);
  });

  it("the person's own act is what it was: no plan asked, no clause, no notice", async () => {
    const ws = await agentWorkspace(POLICY);
    const s = await setting(ws);
    const before = allEvents(ws.raw).length;
    const done = await ws.workspace.plane.withdrawConsent(DANA, s.optOut, NOW);
    expect(done.decision).toBe("allow");
    expect(done.event.reason).not.toContain("delegated authority");
    expect(since(ws, before)).toHaveLength(1);
    const app = createApp(ws.workspace, { port: 7313, now: () => NOW });
    const listed = await app.fetch(
      new Request("http://127.0.0.1:7313/api/v1/notices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: DANA }),
      }),
    );
    expect(((await listed.json()) as { notices: unknown[] }).notices).toEqual([]);
  });
});
