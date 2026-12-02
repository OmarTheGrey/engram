// Card TUI-W: every destructive command asks in its own words, and the word
// to type comes from the named field of the command line being run, wherever
// it stands, as card E9.14's review fixed for erase (asks-erase.test.ts).
// Key revoke takes its id by its positional, a grant's removal the holder of
// each grant --remove names, the operator key's rotation the new key file
// --out or --to names (designed here; card OKP brings the command). Review's
// approve and reject say their own words, never the retention sweep's; a
// written file is named from --out by name, with what it holds.
import { describe, expect, it } from "vitest";
import { type CommandSpec, command } from "../../src/registry.ts";
import { tempDir } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const ITEM = "01930000-0000-7000-8000-000000000001";
const spec = (name: string) => command(name) as CommandSpec;

async function app() {
  const cwd = await tempDir();
  return startHarness({ cwd, home: cwd, given: {} });
}

describe("the confirmation before a destructive command", () => {
  it("key revoke: the id typed is the positional, wherever the flags stand", async () => {
    const h = await app();
    for (const argv of [
      ["key", "revoke", "k1", "--keys", "keys.json"],
      ["key", "revoke", "--keys", "keys.json", "k1"],
    ]) {
      const ask = h.app.confirmation(spec("key revoke"), argv, "erase");
      expect(ask?.typed, argv.join(" ")).toBe("k1");
      expect(ask?.typedIs).toBe("the id");
      expect(ask?.action).toBe("Revoke");
      expect(ask?.lines).toEqual(["This cannot be undone: a revoked key is never accepted again."]);
    }
    await h.quit();
  });

  it("hook install: the harness by its positional, wherever the flags stand", async () => {
    // Card TUI-W's review, TUI-W-3: `hook install --project . codex` named Claude Code's file.
    const h = await app();
    for (const argv of [
      ["hook", "install", "codex", "--project", "."],
      ["hook", "install", "--project", ".", "codex"],
    ]) {
      const ask = h.app.confirmation(spec("hook install"), argv, "file");
      expect(ask?.lines[0], argv.join(" ")).toMatch(
        /^Merges the engram hook codex entry into .*[\\/]\.codex[\\/]hooks\.json/,
      );
    }
    const claude = h.app.confirmation(
      spec("hook install"),
      ["hook", "install", "--project", ".", "claude-code"],
      "file",
    );
    expect(claude?.lines[0]).toMatch(
      /hook claude-code entry into .*[\\/]\.claude[\\/]settings\.json/,
    );
    await h.quit();
  });

  it("grants --remove: its own words, the holder of each removed grant typed", async () => {
    const h = await app();
    for (const argv of [
      ["grants", ITEM, "--remove", "person:sam,mode=read", "--as", "person:dana"],
      ["grants", "--remove", "person:sam,mode=read", ITEM, "--as", "person:dana"],
    ]) {
      const ask = h.app.confirmation(spec("grants"), argv, "state");
      expect(ask?.typed, argv.join(" ")).toBe("person:sam");
      expect(ask?.typedIs).toBe("the holder");
      expect(ask?.action).toBe("Remove");
      expect(ask?.title).toBe("Remove a grant?");
      const text = (ask?.lines ?? []).join("\n");
      expect(text).toContain("Removes the grant of person:sam as ");
      expect(text).toContain("the item is then not read through it. The plane decides.");
    }
    // Two holders, and an add beside them: each holder once, the add named.
    const two = h.app.confirmation(
      spec("grants"),
      [
        ...["grants", ITEM, "--remove", "person:sam,mode=read", "--remove", "team:ops"],
        ...["--remove", "person:sam,class=episodic,mode=read", "--add", "person:bo"],
      ],
      "state",
    );
    expect(two?.typed).toBe("person:sam,team:ops");
    expect(two?.typedIs).toBe("the holders");
    expect(two?.lines.join("\n")).toContain("Removes 3 grants of person:sam, team:ops as ");
    expect(two?.lines.join("\n")).toContain("Also adds 1 grant: person:bo.");
    // An add alone keeps the change of state's words, with nothing typed.
    const add = h.app.confirmation(spec("grants"), ["grants", ITEM, "--add", "person:bo"], "state");
    expect(add?.typed).toBeUndefined();
    expect(add?.action).toBe("Change grants");
    await h.quit();
  });

  it("review reject and approve: their own words, never the retention sweep's", async () => {
    const h = await app();
    const reject = h.app.confirmation(
      spec("review reject"),
      [
        "review",
        "reject",
        ITEM,
        "--note",
        "not ours",
        "--to",
        "team:ops",
        "--reviewed-version",
        "2",
      ],
      "retire",
    );
    const text = (reject?.lines ?? []).join("\n");
    expect(text).not.toContain("retention");
    expect(text).not.toContain("Sweeps");
    expect(text).toContain(
      `This refuses the request for item ${ITEM} at version 2 into team:ops, with your reason: a held candidate is retired, a widening denied.`,
    );
    expect(text).toContain('The reason the event records: "not ours".');
    expect(reject?.action).toBe("Reject");
    const approve = h.app.confirmation(
      spec("review approve"),
      ["review", "approve", "--to", "team:ops", ITEM],
      "state",
    );
    expect((approve?.lines ?? []).join("\n")).toContain(
      `This approves the request for item ${ITEM} at its current version into team:ops: its promotion, as a reviewer.`,
    );
    expect(approve?.action).toBe("Approve");
    await h.quit();
  });

  it("key create and log checkpoint: their own words, each file named by its flag", async () => {
    // Card TUI-W's review, TUI-W-7: neither is a plane decision recorded as an event.
    const h = await app();
    const key = h.app.confirmation(
      spec("key create"),
      [
        ...["key", "create", "--keys", "k/keys.json", "--as", "person:dana"],
        ...["--source", "user", "--expires", "2027-01-01T00:00:00Z"],
      ],
      "state",
    );
    const keyText = (key?.lines ?? []).join("\n");
    expect(keyText).toContain(
      "Creates a key for person:dana (source user), expiring 2027-01-01T00:00:00Z, in k/keys.json",
    );
    expect(keyText).toContain("no plane call and no event");
    expect(keyText).not.toContain("the plane decides");
    expect(key?.action).toBe("Create");
    const point = h.app.confirmation(
      spec("log checkpoint"),
      ["log", "checkpoint", "--db", "e.db", "--key", "op.pem", "--out", "cp.txt"],
      "state",
    );
    const pointText = (point?.lines ?? []).join("\n");
    expect(pointText).toContain(
      "Records a checkpoint of the chain's head in e.db, signed with op.pem",
    );
    expect(pointText).toContain("Also writes it to cp.txt");
    expect(pointText).not.toContain("the plane decides");
    const unsigned = h.app.confirmation(spec("log checkpoint"), ["log", "checkpoint"], "state");
    expect((unsigned?.lines ?? []).join("\n")).toContain(
      "Records a checkpoint of the chain's head in the log, unsigned (no --key)",
    );
    await h.quit();
  });

  it("review approve without --to names the request's target, not a guess", async () => {
    // Card TUI-W's review, TUI-W-8.
    const h = await app();
    const ask = h.app.confirmation(spec("review approve"), ["review", "approve", ITEM], "state");
    const text = (ask?.lines ?? []).join("\n");
    expect(text).toContain("into the request's target");
    expect(text).not.toContain("its own scope");
    await h.quit();
  });

  it("a written file is named from --out by name, with what it holds", async () => {
    const h = await app();
    // The app parses a two-word command with no positionals as run does (its words are not positionals).
    expect(
      h.app.flagsOf(spec("audit export"), ["audit", "export", "--out", "report.json"]),
    ).toMatchObject({ out: "report.json" });
    const audit = h.app.confirmation(
      spec("audit export"),
      ["audit", "export", "--key", "op.pem", "--out", "report.json"],
      "file",
    );
    expect(audit?.lines[0]).toBe("Writes the signed audit report to report.json.");
    const bundle = h.app.confirmation(
      spec("export"),
      ["export", "--out", "b.jsonl", "--as", "person:dana"],
      "file",
    );
    expect(bundle?.lines[0]).toBe("Writes the bundle to b.jsonl.");
    const subject = h.app.confirmation(
      spec("export --subject"),
      ["export", "--subject", "person:dana", "--out", "s.jsonl"],
      "file",
    );
    expect(subject?.lines[0]).toBe("Writes the bundle to s.jsonl.");
    await h.quit();
  });

  // Card OKP's commands (#214), on their registry entries (card TUI-W's step 7).
  it("operator-key rotate: its own words, the new key file typed from --out or --to, in either order", async () => {
    const h = await app();
    for (const argv of [
      ["operator-key", "rotate", "--operator-key", "old.key", "--out", "new.key"],
      ["operator-key", "rotate", "--out", "new.key", "--operator-key", "old.key"],
    ]) {
      const out = h.app.confirmation(spec("operator-key rotate"), argv, "state");
      expect(out?.typed, argv.join(" ")).toBe("new.key");
      expect(out?.typedIs).toBe("the key file");
      expect(out?.action).toBe("Rotate");
      const text = (out?.lines ?? []).join("\n");
      expect(text).toContain(
        "Rewraps every data key and digest key of the log under new.key, recorded as operator",
      );
      expect(text).toContain("old.key is retired for good");
      expect(text).toContain("This cannot be undone. Type new.key to rotate.");
      expect(text).not.toContain("the plane decides it and records the decision");
    }
    const to = h.app.confirmation(
      spec("operator-key rotate"),
      ["operator-key", "rotate", "--db", "e.db", "--to", "shared.key", "--as", "person:ops"],
      "state",
    );
    expect(to?.typed).toBe("shared.key");
    expect(to?.lines.join("\n")).toContain("of e.db under shared.key, recorded as person:ops");
    expect(to?.lines.join("\n")).toContain("the key named by $ENGRAM_OPERATOR_KEY is retired");
    await h.quit();
  });

  it("the doctor screen's Rotate opens rotate's form, whose run asks for the new key file typed", async () => {
    const cwd = await tempDir();
    const h = await startHarness({
      cwd,
      home: cwd,
      columns: 120,
      rows: 40,
      given: { owner: "dana", db: "engram.db" },
    });
    await h.press("d");
    await h.focusField("button:operator-key-rotate");
    await h.press("\r");
    expect(h.app.top().spec?.(h.app)?.name).toBe("operator-key rotate");
    await h.focusField("out");
    await h.type("new.key");
    await h.press("\x13");
    expect(h.overlay()).toBe("confirm");
    const text = (await h.text()).replace(/\s+/g, " ");
    expect(text).toContain("Rotate the operator key?");
    expect(text).toContain("Type new.key to go on");
    expect(text).toContain("enter rotates once the key file is typed");
    await h.press("\x1b");
    expect(h.ran().filter((a) => a[0] === "operator-key")).toEqual([]);
    await h.quit();
  });

  it("operator-key create: names the new operator key from --out", async () => {
    const h = await app();
    for (const argv of [
      ["operator-key", "create", "--out", "op.key", "--db", "e.db"],
      ["operator-key", "create", "--db", "e.db", "--out", "op.key"],
    ]) {
      const made = h.app.confirmation(spec("operator-key create"), argv, "file");
      expect(made?.lines[0], argv.join(" ")).toBe("Writes the new operator key to op.key.");
      expect(made?.lines[1]).toBe("op.key does not exist yet: it will be created.");
      expect(made?.action).toBe("Create");
      expect(made?.typed).toBeUndefined();
    }
    await h.quit();
  });

  it("erase keeps card E9.14's words and its person typed after card OKP's registry changes", async () => {
    const h = await app();
    const ask = h.app.confirmation(
      spec("erase"),
      ["erase", "--root", "mem", "--person", "person:dana"],
      "erase",
    );
    expect(ask?.typed).toBe("person:dana");
    expect(ask?.typedIs).toBe("the person");
    expect(ask?.action).toBe("Erase");
    expect(ask?.lines.join("\n")).toContain("This cannot be undone. Type person:dana to erase it.");
    await h.quit();
  });
});
