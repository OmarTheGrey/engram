// The keys (card E8.15b, docs/design/tui.md 9.1 and 13): on every screen and
// overlay no key is bound to two actions; every action has a binding with no
// function key, no Alt, and not ctrl+p or F1 alone; Home's letters avoid the
// keys that act everywhere and in lists. Then the key flows of the frame,
// typed through a FakeTerminal as a person types them.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import {
  actionFor,
  actionsOn,
  EVERYWHERE,
  KEYS,
  printable,
  type Where,
} from "../../src/tui/keys.ts";
import { offered } from "../../src/tui/overlays.ts";
import { LETTERS, RESERVED_LETTERS } from "../../src/tui/screens/home.ts";
import { fixtureCopy, tempDir } from "../helpers.ts";
import { type Harness, startHarness, words } from "./harness.ts";

const ALL: Where[] = [...EVERYWHERE, "too-small", "help", "palette", "confirm"];
const _UP = "\x1b[A";
const DOWN = "\x1b[B";
const ESC = "\x1b";
const ENTER = "\r";
const TAB = "\t";

describe("the key table", () => {
  it("binds no key to two actions on any screen or overlay", () => {
    for (const where of ALL) {
      const seen = new Map<string, string>();
      for (const a of actionsOn(where))
        for (const k of a.keys) {
          expect(seen.get(k), `${where}: ${k} is ${seen.get(k)} and ${a.action}`).toBeUndefined();
          seen.set(k, a.action);
        }
      if (where === "home")
        for (const letter of Object.values(LETTERS))
          expect(
            seen.get(letter),
            `home: ${letter} is a letter and ${seen.get(letter)}`,
          ).toBeUndefined();
    }
  });

  it("gives every action a binding with no function key, no Alt, and not ctrl+p or F1 alone", () => {
    for (const a of KEYS) {
      const plain = a.keys.filter(
        (k) => !/^f\d+$/.test(k) && !k.includes("alt+") && k !== "ctrl+p",
      );
      expect(plain.length, `${a.action} needs a key every terminal passes`).toBeGreaterThan(0);
    }
  });

  it("gives every command on Home one letter, none of them a global or list key", () => {
    // Home's rows only: a command Home leaves to another screen has no row and no letter (card E8.17).
    const rows = offered().filter((s) => s.home !== false);
    const letters = rows.map((s) => LETTERS[s.name]);
    for (const s of offered().filter((x) => x.home === false))
      expect(LETTERS[s.name], s.name).toBeUndefined();
    expect(
      letters.every((l) => l !== undefined && l.length === 1),
      JSON.stringify(letters),
    ).toBe(true);
    expect(new Set(letters).size).toBe(letters.length);
    for (const l of letters) expect(RESERVED_LETTERS as readonly string[]).not.toContain(l);
    for (const d of ["1", "2", "3", "4", "5", "6"]) expect(letters).not.toContain(d);
  });

  it("lets a text field type every printable key, : and ; and ? and q included", () => {
    for (const k of [":", ";", "?", "q", "c", "j", "s", " "])
      expect(actionFor(k, "form", true)).toBeUndefined();
    expect(actionFor(";", "home", false)).toBe("palette");
    expect(actionFor("\x07", "form", true)).toBe("help"); // ctrl+g
    expect(actionFor("\x10", "form", true)).toBe("palette"); // ctrl+p
    expect(actionFor(ESC, "form", true)).toBe("back");
    expect(actionFor("\x13", "form", true)).toBe("submit");
    expect(printable("shift+l")).toBe(true);
    expect(printable("ctrl+l")).toBe(false);
  });
});

/** A started TUI on a usable workspace in a temporary folder. */
async function usable(extra: Parameters<typeof startHarness>[0] = {}): Promise<Harness> {
  const cwd = await tempDir();
  return startHarness({ cwd, home: cwd, given: { owner: "dana", db: "engram.db" }, ...extra });
}

describe("the frame's keys", () => {
  it("? opens the help overlay with this screen's keys, the global ones and the command's help; esc closes it", async () => {
    const h = await usable();
    await h.press("?");
    expect(h.overlay()).toBe("help");
    const text = await h.text();
    expect(text).toContain("Help: Home");
    expect(text).toContain("This screen");
    expect(text).toContain("Everywhere");
    expect(text).toContain("engram read [query]");
    await h.press(ESC);
    expect(h.overlay()).toBeUndefined();
    await h.quit();
  });

  it("ctrl+g opens help from inside a field, where ? types", async () => {
    const h = await usable();
    await h.press("w"); // Write a memory: the content field is focused
    expect(h.screen()).toBe("write");
    await h.press("?");
    expect(h.overlay()).toBeUndefined();
    expect(await h.text()).toContain("[ ?");
    await h.press("\x07");
    expect(h.overlay()).toBe("help");
    // The command's own help section, from HELP verbatim, below the keys:
    // scrolled to, however many lines the keys and the section take (card
    // TW7 lengthened write's).
    let seen = false;
    for (let i = 0; i < 60 && !seen; i++) {
      await h.press(DOWN);
      seen = (await h.text()).includes("write options:");
    }
    expect(seen).toBe(true);
    await h.quit();
  });

  it("; and ctrl+p open the palette; ctrl+o the workspace; esc goes back", async () => {
    const h = await usable();
    await h.press(";");
    expect(h.overlay()).toBe("palette");
    await h.press(ESC);
    await h.press("\x10");
    expect(h.overlay()).toBe("palette");
    await h.press(ESC);
    await h.press("\x0f");
    expect(h.screen()).toBe("workspace");
    await h.press(ESC);
    expect(h.screen()).toBe("home");
    await h.quit();
  });

  it("q on Home quits; q in a form field types; esc on a form with input asks first", async () => {
    const h = await usable();
    await h.press("w", "q");
    expect(h.screen()).toBe("write"); // Write's own screen since card E8.15c
    expect(await h.text()).toContain("[ q");
    await h.press(ESC);
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("Leave this form?");
    await h.press("y");
    expect(h.screen()).toBe("home");
    const done = h.quit();
    expect((await done).ran).toEqual([]);
  });

  it("1 to 6 jump to a group and a letter opens its command", async () => {
    const h = await usable();
    await h.press("6");
    expect(h.focused()).toBe("doctor");
    await h.press("2");
    expect(h.focused()).toBe("retain");
    await h.press(DOWN);
    expect(h.focused()).toBe("lint");
    await h.press("p");
    expect(h.screen()).toBe("promote"); // Promote's own screen since card E8.15c
    expect(await h.text()).toContain("engram promote");
    await h.quit();
  });

  it("scrolls Home at 80x24 and says how much is below; at 120x40 everything fits", async () => {
    const small = await usable();
    expect(await small.text()).toMatch(/\d+ more below: pgdn/);
    await small.press("6");
    expect(await small.text()).toContain("[d] Doctor");
    await small.quit();
    const wide = await usable({ columns: 120, rows: 40 });
    const text = await wide.text();
    expect(text).not.toContain("more below");
    // Every Home row; the Codex hook and the installer are on the hook setup screen (card E8.17),
    // the audit report's export and verify on the log verify screen (card E9.15);
    // why not this item on the item page and the read screen (card E2.17);
    // approve and reject on the approval queue (card E8.8; the queue is on Home since card TUI-W);
    // the policy's test and diff on the policy screen (card E2.20);
    // erase on the export screen, verify-receipt on the log verify screen (card E9.14);
    // key create and revoke on the keys screen, log checkpoint on the log verify screen (card TUI-W).
    // packages/cli/test/tui/reach.test.ts drives each path.
    for (const s of offered().filter((x) => x.home !== false)) expect(text).toContain(s.title);
    for (const s of offered().filter((x) => x.home === false))
      expect([
        // Card TW13: on the profile screen's Ask button.
        "twin ask",
        // Card TW14: on the profile screen's Who was told button.
        "twin disclosures",
        // Card TW16: the profile screen's Ask the person and Your questions buttons, and the queue's Answer.
        "twin ask-person",
        "twin asks",
        "review answer",
        "hook codex",
        "hook install",
        "audit export",
        "audit verify",
        "audit ropa",
        "export --subject",
        "explain --absent",
        "review approve",
        "review reject",
        "policy test",
        "policy diff",
        // The recorded policy and membership changes: the policy screen (card GV32b).
        "policy history",
        "erase",
        "verify-receipt",
        "key create",
        "key revoke",
        "log checkpoint",
        // The cuts of a growing log, on the log verify screen (card GV18).
        "log rollup",
        "log seal",
        // The projection's rebuild, on the log verify screen too (card GV19).
        "log rebuild",
        // The operator key's commands on the doctor screen (card OKP).
        "operator-key create",
        "operator-key rotate",
        // The installer on the MCP screen (card E8.19).
        "mcp install",
        // The twin profile: T on the read screen, and the Who can read screen (card TW6).
        "twin profile",
        // The twin interview: the profile screen's Interview button (card TW9).
        "twin interview",
        // The person's confirmation: the profile screen's Confirm button (card TW8).
        "twin confirm",
        // The twin's prose answer: the profile screen's Answer an ask button (card TW17).
        "twin answer",
        // The voice profile: the profile screen's Voice button (card TW19).
        "twin voice",
        // What is not recorded, on the policy screen, and its two acts (card TW40).
        "consent list",
        "consent declare",
        "consent withdraw",
        "consent seen",
        // The facet grant, on the grants screen (card TW12).
        "grants --facet",
        // What is held back, on the policy screen, and its four acts (card TW11).
        "withhold list",
        "withhold set",
        "withhold release",
        "pause",
        "resume",
        // The acts of your agent, on the profile screen's Notices buttons (card TW62).
        "notices list",
        "notices seen",
        // The hold for the owner (card TW18): the profile screen's buttons, and the queue's acts.
        "twin hold list",
        "twin hold mark",
        "twin hold unmark",
        "twin held list",
        "twin held release",
        "twin held edit",
        "twin held decline",
        "twin delivered",
        // The guard: G on the read screen (card GV1).
        "guard",
        // The guard statistics: G on the serve screen (card GV23).
        "guard stats",
        // The gateway: W on the serve screen (card GV36).
        "gateway",
      ]).toContain(s.name);
    await wide.quit();
  });

  it("the palette finds the commands Home leaves to the hook setup screen (card E8.17)", async () => {
    const h = await usable({ columns: 120, rows: 40 });
    for (const [typed, title] of [
      ["hook codex", "Codex hook setup"],
      ["hook install", "Install a hook"],
      ["audit export", "Export an audit report"],
      ["audit verify", "Verify an audit report"],
      ["audit ropa", "Record of processing"],
      ["export --subject", "Subject access export"],
      // Card E2.17.
      ["explain --absent", "Why not this item"],
      // Card E2.20.
      ["policy test", "Test a policy"],
      ["policy diff", "Diff a policy against a ceiling"],
      // Card GV32b.
      ["policy history", "Policy and membership changes"],
      // Card E9.14.
      ["erase", "Erase a person"],
      ["verify-receipt", "Verify an erasure receipt"],
    ] as const) {
      await h.press(";");
      await h.type(typed);
      expect(await h.text(), typed).toContain(title);
      await h.press(ESC);
    }
    await h.quit();
  });

  it("the palette finds a command by a flag it takes, and opens a pasted command line filled from its flags", async () => {
    const h = await usable();
    await h.press(";");
    await h.type("--review");
    // Card TW16: more commands' letters now match the flag fuzzily, so the
    // list is walked down until the command that takes it shows.
    const promoteShown = async () =>
      (await h.frame()).find((l) => l.includes(">") && l.includes("Promote an item"));
    for (let i = 0; i < 30 && (await promoteShown()) === undefined; i++) await h.press(DOWN);
    expect(await promoteShown()).toBeDefined();
    await h.press(ESC, ";");
    await h.type("read release --at 2026-10-25T12:00:00Z");
    expect(await h.text()).toContain("Open as typed");
    await h.press(ENTER);
    expect(h.screen()).toBe("read"); // Read's own screen since card E8.15c
    const app = h.app.top() as unknown as { form: { argv(ws: unknown): string[] } };
    expect(app.form.argv(h.app.ws)).toEqual([
      "read",
      "release",
      "--at",
      "2026-10-25T12:00:00Z",
      "--db",
      "engram.db",
      "--owner",
      "dana",
    ]);
    await h.quit();
  });

  it("the palette says did you mean for a query that matches nothing", async () => {
    const h = await usable();
    await h.press(";");
    await h.type("readd zq");
    expect(await h.text()).toContain("No command matches. Did you mean read?");
    await h.quit();
  });

  it("keeps the session through a resize below 80x24: the form's input is there when it grows back", async () => {
    const h = await usable();
    await h.press("w");
    await h.type("kept across the resize");
    await h.resize(79, 24);
    expect(await h.text()).toContain("engram tui needs 80x24; this terminal is 79x24.");
    await h.press("x"); // ignored while too small
    await h.resize(80, 23);
    expect(await h.text()).toContain("this terminal is 80x23");
    await h.resize(80, 24);
    expect(h.screen()).toBe("write");
    expect(await h.text()).toContain("kept across the resize");
    await h.quit();
  });

  it("ctrl+c quits from inside an overlay", async () => {
    const h = await usable();
    await h.press("?");
    await h.press("\x03");
    await expect(h.app.done).resolves.toBeDefined();
  });

  it("c copies the command; with no clipboard path it is printed on quit", async () => {
    const h = await usable();
    await h.press("c");
    expect(await h.text()).toContain("not copied: it will be printed when you quit");
    const s = await h.quit();
    expect(s.deferred).toEqual(["engram read --db engram.db --owner dana"]);
  });

  it("copies by OSC 52 in Windows Terminal", async () => {
    const h = await usable({ env: { WT_SESSION: "1" } });
    await h.press("c");
    expect(h.term.output).toContain(
      `\x1b]52;c;${Buffer.from("engram read --db engram.db --owner dana").toString("base64")}\x07`,
    );
    expect(await h.text()).toContain("copied");
    await h.quit();
  });
});

describe("confirmation (9.5)", () => {
  it("asks before a write, the safe button focused: enter cancels and nothing runs", async () => {
    const root = await fixtureCopy();
    const h = await usable({ given: { owner: "dana", db: "engram.db", root } });
    await h.press("w");
    await h.type("a memory");
    await h.press("\x13");
    expect(h.overlay()).toBe("confirm");
    const text = await h.text();
    expect(text).toContain("Write a memory?");
    expect(text).toContain("$ engram write --content");
    await h.press(ENTER);
    expect(h.overlay()).toBeUndefined();
    expect(h.ran()).toEqual([]);
    await h.press("\x13", "y");
    expect(h.screen()).toBe("write"); // the result is drawn on Write's own screen (E8.15c)
    expect(h.ran()).toHaveLength(1);
    expect(await h.text()).toContain("exit 0");
    await h.quit();
  });

  it("asks before the first read with a store folder in a session, and not before the second", async () => {
    const root = await fixtureCopy();
    const h = await usable({ given: { owner: "dana", db: "engram.db", root } });
    await h.press("r", "\x13");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("sweeps the owner's retention");
    expect(h.ran()).toEqual([]);
    await h.press("y");
    expect(h.ran()).toHaveLength(1);
    await h.press(ESC); // back to the form
    await h.press("\x13");
    expect(h.overlay()).toBeUndefined();
    expect(h.ran()).toHaveLength(2);
    await h.quit();
  });

  it("asks for the key id typed before a key is revoked", async () => {
    const cwd = await tempDir();
    mkdirSync(join(cwd, "k"));
    const h = await usable({ cwd });
    // Off Home since card TUI-W: the palette and the keys screen open it.
    await h.press(";");
    await h.type("Revoke a key");
    await h.press(ENTER);
    await h.type("ab12cd34");
    // Card E8.15d's Revoke screen holds the key file under the id.
    await h.press(TAB);
    expect(h.focused()).toBe("keys");
    await h.type("k/keys.json");
    await h.press("\x13");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("Type ab12cd34 to go on");
    await h.press(ENTER, TAB, ENTER);
    expect(h.ran()).toEqual([]);
    await h.type("ab12cd34");
    await h.press(TAB, ENTER);
    expect(h.ran()).toEqual([["key", "revoke", "ab12cd34", "--keys", "k/keys.json"]]);
    await h.quit();
  });

  it("never runs mcp over stdio or the hook on its own terminal: their screens are setup, and Try it a child (card E8.15d)", async () => {
    const cwd = await tempDir();
    // Tall enough for what Try it says below a path of any length.
    const h = await usable({ cwd, rows: 60 });
    const missing = { command: join(cwd, "missing-engram.exe"), prefix: [], note: undefined };
    await h.press("b");
    expect(await h.text()).toContain(".claude/settings.json, hooks.PreToolUse:");
    (h.app.top() as unknown as { setLaunch(l: typeof missing): void }).setLaunch(missing);
    await h.press("\x13"); // Try it
    expect(words(await h.text())).toContain("the hook did not run");
    await h.press(ESC, "m");
    expect(await h.text()).toContain("For Claude Code, .mcp.json:");
    (h.app.top() as unknown as { setLaunch(l: typeof missing): void }).setLaunch(missing);
    await h.press("\x13"); // Try it
    expect(words(await h.text())).toContain("the harness would get no Engram tools");
    expect(h.ran()).toEqual([]);
    // The router itself never runs them: a pasted or rerun line is refused, with the reason.
    expect(await h.app.act(command("mcp") as never, ["mcp"], {})).toBeUndefined();
    expect(
      await h.app.act(command("hook claude-code") as never, ["hook", "claude-code"], {}),
    ).toBeUndefined();
    expect(h.ran()).toEqual([]);
    await h.quit();
  });
});

describe("the first loop", () => {
  it("first run, then write, read and explain, each the plain command shown before it runs", async () => {
    const cwd = await tempDir();
    const root = await fixtureCopy();
    const h = await startHarness({ cwd, home: cwd, given: { db: "engram.db", root } });
    expect(h.screen()).toBe("first-run");
    // It opens on the question that failed: who you are.
    expect(h.focused()).toBe("who");
    await h.type("dana");
    await h.press(ENTER, ENTER);
    expect(h.screen()).toBe("loop");
    expect(await h.text()).toContain(
      '1  Write    engram write --content "The deploy key rotates every 90 days."',
    );
    await h.press(ENTER);
    await h.press(ENTER);
    await h.press(ENTER);
    const ran = h.ran();
    expect(ran.map((a) => a[0])).toEqual(["write", "read", "explain"]);
    expect(ran[1]?.[1]).toBe("deploy");
    expect(ran[2]?.[1]).toMatch(/^01930000-0000-7000-8000-\d{12}$/);
    expect(await h.text()).toContain("Done. Press enter for Home");
    await h.press(ENTER);
    expect(h.screen()).toBe("home");
    const s = await h.quit();
    expect(s.ran.map((r) => r.code)).toEqual([0, 0, 0]);
  });
});
