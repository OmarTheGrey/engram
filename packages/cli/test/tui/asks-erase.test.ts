// The TUI's confirmation before engram erase (card E9.14's review, E9.14-3):
// erase's own words, never key revoke's, and the word to type is the
// --person value by name, wherever --person stands on the command line; the
// app parses the line as run will.
import { describe, expect, it } from "vitest";
import { type CommandSpec, command } from "../../src/registry.ts";
import { tempDir } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const ERASE = command("erase") as CommandSpec;

describe("the confirmation before engram erase", () => {
  it("names what is erased and asks for the person typed, in either argument order", async () => {
    const cwd = await tempDir();
    const h = await startHarness({ cwd, home: cwd, given: {} });
    const lines = [
      ["erase", "--person", "person:dana", "--handover", "role:lead=person:bo", "--root", "mem"],
      ["erase", "--handover", "role:lead=person:bo", "--person", "person:dana", "--root", "mem"],
    ];
    for (const argv of lines) {
      const ask = h.app.confirmation(ERASE, argv, "erase");
      expect(ask?.typed, argv.join(" ")).toBe("person:dana");
      expect(ask?.typedIs).toBe("the person");
      expect(ask?.action).toBe("Erase");
      const text = (ask?.lines ?? []).join("\n");
      expect(text).toContain("Erases person:dana as ");
      expect(text).toContain("its records in the store");
      expect(text).toContain("First hands over role:lead=person:bo");
      expect(text).toContain("This cannot be undone. Type person:dana to erase it.");
      expect(text).not.toContain("revoked key");
    }
    const withReceipt = h.app.confirmation(
      ERASE,
      ["erase", "--person", "person:dana", "--receipt", "r.json", "--key", "op.pem"],
      "erase",
    );
    expect(withReceipt?.lines).toContain("Then writes a signed receipt to r.json.");
    expect((withReceipt?.lines ?? []).join(" ")).not.toContain("reclaims");
    // Card E9.14's verification, E914V-5: --reclaim is named when given.
    const reclaiming = h.app.confirmation(
      ERASE,
      ["erase", "--person", "person:dana", "--reclaim", "--root", "mem"],
      "erase",
    );
    expect(reclaiming?.lines).toContain(
      "Then reclaims the log's file: secure_delete, a VACUUM that rewrites the whole log, and a truncating checkpoint.",
    );
    // Key revoke keeps its own words.
    const revoke = h.app.confirmation(
      command("key revoke") as CommandSpec,
      ["key", "revoke", "k1", "--keys", "keys.json"],
      "erase",
    );
    expect(revoke?.lines).toEqual([
      "This cannot be undone: a revoked key is never accepted again.",
    ]);
    expect(revoke?.typed).toBe("k1");
    await h.quit();
  });
});
