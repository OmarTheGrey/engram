import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GOVERN_DEADLINE_MS,
  loadSessionProfiles,
  ownerFromLogin,
  packageConfig,
  protectedPaths,
  sessionGuard,
} from "../../src/config.ts";

const cwd = join("work", "project");

describe("packageConfig", () => {
  it("defaults to a files store in the project and the login as owner", () => {
    expect(packageConfig({}, cwd, "shady")).toEqual({
      root: resolve(cwd, ".engram", "memory"),
      owner: "shady",
      actor: { id: "person:shady", level: "person", memberships: ["person:shady"] },
    });
  });

  it("takes root, store, policy and actor from ENGRAM_ variables", () => {
    const config = packageConfig(
      {
        ENGRAM_ROOT: "mem",
        ENGRAM_STORE: "letta",
        ENGRAM_POLICY: "strict",
        ENGRAM_OWNER: "omar",
        ENGRAM_AS: "team:platform",
        ENGRAM_MEMBER: "team:platform, person:omar",
      },
      cwd,
      "shady",
    );
    expect(config).toEqual({
      root: resolve(cwd, "mem"),
      store: "letta",
      policy: "strict",
      owner: "omar",
      actor: { id: "team:platform", level: "team", memberships: ["team:platform", "person:omar"] },
    });
  });

  it("turns the twin responder on with ENGRAM_TWIN_ANSWER, and leaves it absent otherwise (card TW17)", () => {
    for (const on of ["on", "1", "true", "YES"])
      expect(packageConfig({ ENGRAM_TWIN_ANSWER: on }, cwd, "shady").twinAnswer).toBe(true);
    for (const off of ["off", "0", "", "false"])
      expect(packageConfig({ ENGRAM_TWIN_ANSWER: off }, cwd, "shady")).not.toHaveProperty(
        "twinAnswer",
      );
    expect(() => packageConfig({ ENGRAM_TWIN_ANSWER: "maybe" }, cwd, "shady")).toThrow(
      /ENGRAM_TWIN_ANSWER/,
    );
  });

  it("keeps an absolute ENGRAM_ROOT as given", () => {
    const root = resolve("elsewhere", "memory");
    expect(packageConfig({ ENGRAM_ROOT: root }, cwd, "shady").root).toBe(root);
  });

  it("gives an agent principal no memberships unless ENGRAM_MEMBER names them", () => {
    expect(packageConfig({ ENGRAM_AS: "agent:pi" }, cwd, "shady").actor).toEqual({
      id: "agent:pi",
      level: "person",
      memberships: [],
    });
  });

  it("refuses an ENGRAM_MEMBER entry that is not a scope", () => {
    expect(() => packageConfig({ ENGRAM_MEMBER: "everyone" }, cwd, "shady")).toThrow(
      "ENGRAM_MEMBER: everyone is not a scope",
    );
  });
});

// Card GV35: the Govern profile guards the recall before each prompt with a
// deadline; ENGRAM_GUARD and ENGRAM_GUARD_K change it for any policy.
describe("the guard before each prompt (card GV35)", () => {
  const profiles = loadSessionProfiles();
  const guard = (env: Record<string, string>, policyId: string) =>
    sessionGuard(packageConfig(env, cwd, "shady").guard, policyId, profiles);

  it("the Govern profile (profile.knowledge) turns it on at 50 ms, and no other policy does", () => {
    expect(profiles["profile.knowledge"]?.guard).toEqual({
      deadline_ms: GOVERN_DEADLINE_MS,
      retrieval: "index",
    });
    expect(GOVERN_DEADLINE_MS).toBe(50);
    expect(guard({}, "profile.knowledge")).toEqual({ deadline_ms: 50, retrieval: "index" });
    for (const other of ["preset.medium", "preset.strict", "preset.permissive", "profile.twin"])
      expect(guard({}, other)).toBeUndefined();
  });

  it("is absent from the package's configuration unless ENGRAM_GUARD or ENGRAM_GUARD_K is set", () => {
    expect(packageConfig({}, cwd, "shady")).not.toHaveProperty("guard");
  });

  it("ENGRAM_GUARD=off turns it off, on turns it on at the default, and a number names the deadline", () => {
    expect(guard({ ENGRAM_GUARD: "off" }, "profile.knowledge")).toBeUndefined();
    expect(guard({ ENGRAM_GUARD: "on" }, "preset.medium")).toEqual({
      deadline_ms: 50,
      retrieval: "index",
    });
    expect(guard({ ENGRAM_GUARD: "20" }, "preset.medium")).toEqual({
      deadline_ms: 20,
      retrieval: "index",
    });
    expect(guard({ ENGRAM_GUARD: "2.5" }, "profile.knowledge")).toEqual({
      deadline_ms: 2.5,
      retrieval: "index",
    });
    expect(guard({ ENGRAM_GUARD_K: "3" }, "profile.knowledge")).toEqual({
      deadline_ms: 50,
      k: 3,
      retrieval: "index",
    });
    expect(guard({ ENGRAM_GUARD: "30", ENGRAM_GUARD_K: "5" }, "preset.medium")).toEqual({
      deadline_ms: 30,
      retrieval: "index",
      k: 5,
    });
  });

  it("refuses a setting it cannot read, so a bad one fails the load and not a later call", () => {
    for (const bad of ["fast", "-1", "60001", "1e400"])
      expect(() => packageConfig({ ENGRAM_GUARD: bad }, cwd, "shady")).toThrow(/ENGRAM_GUARD/);
    for (const bad of ["0", "101", "2.5", "ten"])
      expect(() => packageConfig({ ENGRAM_GUARD_K: bad }, cwd, "shady")).toThrow(/ENGRAM_GUARD_K/);
    expect(() => packageConfig({ ENGRAM_GUARD: "off", ENGRAM_GUARD_K: "3" }, cwd, "shady")).toThrow(
      /ENGRAM_GUARD_K/,
    );
  });
});

describe("ownerFromLogin", () => {
  it("replaces characters a scope refuses and never returns an empty owner", () => {
    expect(ownerFromLogin("DOMAIN\\Shady Adham")).toBe("DOMAIN-Shady-Adham");
    expect(ownerFromLogin("")).toBe("local");
  });
});

describe("protectedPaths (card RV5, RV-SRF-3)", () => {
  const agentDir = join("home", ".pi", "agent");
  it("guards a SQLite log with its -wal, -shm, -journal and .lease files, the project's .pi and pi's agent folder", () => {
    const log = join("home", ".engram", "engram.db");
    expect(protectedPaths({ logPath: log, cwd, configDir: ".pi", agentDir })).toEqual([
      log,
      `${log}-wal`,
      `${log}-shm`,
      `${log}-journal`,
      `${log}.lease`,
      join(cwd, ".pi"),
      agentDir,
    ]);
  });

  it("guards no log file when the log is not a file", () => {
    expect(protectedPaths({ logPath: undefined, cwd, configDir: ".pi", agentDir })).toEqual([
      join(cwd, ".pi"),
      agentDir,
    ]);
  });
});
