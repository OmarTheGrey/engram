// Card E9.6: the Procedures screens' view logic (@engram/view's
// procedures.ts) on its own: the pages a location hash names, a replay file
// read or refused, and the scan's labels. What the client returns is tested
// with these labels in packages/ui/test/procedures.test.ts.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Replay } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import {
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
});
