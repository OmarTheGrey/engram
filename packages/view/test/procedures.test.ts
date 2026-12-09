// Card E9.6: the Procedures screens' view logic (@engram/view's
// procedures.ts) on its own: the pages a location hash names, a replay file
// read or refused, and the scan's labels. What the client returns is tested
// with these labels in packages/ui/test/procedures.test.ts.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Replay } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import {
  admissionText,
  PROCEDURES_HASH,
  parseProceduresRoute,
  parseReplay,
  procedureHref,
  REPLAY_TRUST_NOTE,
  scanText,
} from "../src/index.ts";

const PASSING = "edit-a-file-and-check-the-edit";
const replay = (name: string) =>
  JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL(`../../../fixtures/workspaces/procedures/replays/${name}.json`, import.meta.url),
      ),
      "utf8",
    ),
  ) as Replay;

describe("the screens' view logic", () => {
  it("reads the pages from the location hash", () => {
    expect(parseProceduresRoute(PROCEDURES_HASH)).toEqual({ page: "queue" });
    expect(parseProceduresRoute(procedureHref("a b"))).toEqual({
      page: "procedure",
      itemId: "a b",
    });
    expect(parseProceduresRoute("#/queue")).toBeNull();
    expect(parseProceduresRoute("#/procedures/%E0")).toBeNull();
  });

  it("reads a replay file, or says why it holds none", () => {
    expect(parseReplay("{")).toBe("the file is not JSON");
    expect(parseReplay("[]")).toBe("the file holds no replay object");
    expect(parseReplay("{}")).toBe("the file holds no replay: it needs item_id and outcomes");
    expect(parseReplay(JSON.stringify(replay(PASSING)))).toEqual(replay(PASSING));
  });

  it("labels a scan that is off, one that finds nothing and one that holds", () => {
    expect(scanText({ mode: "off", findings: null, holds: false })).toBe(
      "the safety scan is off under this policy",
    );
    expect(scanText({ mode: "report", findings: [], holds: false })).toBe(
      "the safety scan (report) finds nothing",
    );
    const finding = {
      rule: "fetch-pipe-shell",
      class: "shell-injection" as const,
      severity: "critical" as const,
      field: "body",
      start: 1,
      end: 9,
    };
    expect(scanText({ mode: "hold", findings: [finding], holds: true })).toBe(
      "the safety scan (hold) finds 1 critical and 0 warning; under hold it is not admitted until released with a reason",
    );
  });

  it("says what the plane cannot verify of a replay (ADR 0046, decisions 2 and 8)", () => {
    expect(REPLAY_TRUST_NOTE).toContain("cannot verify the rewards");
    expect(REPLAY_TRUST_NOTE).toContain("the config's seeded draw");
  });

  // Card TW42's review fix pass: a replay that passes but is refused is said so.
  it("says whether admission would follow, naming a hold the record alone meets", () => {
    const base = {
      item_id: "i",
      replay_sha256: "sha256:x",
      judged_by: [],
      rule: { replay_k: 4, replay_n: 5, threshold: 2 / 3 },
      record: null,
      tasks: [],
      outcomes: [],
    };
    const held = {
      ...base,
      decision: {
        decision: "deny" as const,
        policy_id: "engram/promote/person-content",
        reason: "r",
      },
      admission: {
        admitted: false,
        held_for: "engram/promote/person-content",
        line: "5 of 5 pass, but",
      },
    };
    expect(admissionText(held)).toBe(
      "The replay passes, but admission is held under engram/promote/person-content: 5 of 5 pass, but",
    );
    const allowed = {
      ...base,
      decision: { decision: "allow" as const, policy_id: "p", reason: "r" },
      admission: { admitted: true, held_for: null, line: "4 of 5" },
    };
    expect(admissionText(allowed)).toBe("Admission would follow: 4 of 5");
    const refused = { ...held, admission: { ...held.admission, held_for: null, line: "2 of 5" } };
    expect(admissionText(refused)).toBe("Admission would be refused: 2 of 5");
  });
});
