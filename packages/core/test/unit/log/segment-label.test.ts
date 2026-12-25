// Card GV18 at its merge step over card GV9: an item's label (sensitivity
// and category) is a part an erasure rewrites (log/redact.ts), so a content
// segment, which no erasure ever rewrites, seals it in the file under the
// person scope's data key, as it seals the provenance ref, hash and session
// entry id. The file verifies alone and against the log, and after the
// person's offboarding shreds the key the label no longer opens.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { isSealed, openField } from "../../../src/crypto/sealed.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { keepChain } from "../../../src/log/chain.ts";
import {
  type CutFile,
  decompressCut,
  encodeCutFile,
  type SegmentFile,
  verifyCutFiles,
  verifyWithCuts,
} from "../../../src/log/cut.ts";
import {
  LABEL_SEAL_BYTES,
  padLabel,
  SEALED_LABEL,
  sealSegment,
  segmentAad,
} from "../../../src/log/segment.ts";
import { walkChain, writeCheckpoint } from "../../../src/log/verify.ts";
import { createPlane, offboard, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const LATER = "2026-10-26T12:00:00Z";
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead"],
  source: "user",
};
const LEE: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee", "role:lead"],
  source: "user",
};
const signer = fixedSigner();

forEachBackend((backend) => {
  describe("a content segment seals an item's label", () => {
    test("the label of a person scope's item is sealed in the file, verifies, and is unopenable after the shred", async () => {
      const db = backend.open();
      try {
        migrate(db);
        keepChain(db, seededKeeper(18));
        let n = 0;
        const deps: PlaneDeps = {
          db,
          adapter: createFakeAdapter(),
          policy: { ...testPolicy(), erasure: { mode: "shred" } } as Policy,
          newId: () => id(700_000 + ++n),
          keyProvider: fakeKeyProvider({ seed: "segment label" }),
        };
        const plane = createPlane(deps);
        const labelled = item(1, {
          schema_version: 2,
          scope: "person:dana",
          owner: DANA.id,
          content: "salary band note",
          sensitivity: "sensitive",
          category: "pay",
          provenance: {
            kind: "user",
            ref: "doc/1",
            hash: `sha256:${"ab".repeat(32)}`,
            actor: DANA.id,
          },
        } as Partial<MemoryItem>);
        const role = item(2, {
          schema_version: 2,
          scope: "role:lead",
          owner: DANA.id,
          content: "role note",
          sensitivity: "private",
          provenance: {
            kind: "user",
            ref: "doc/2",
            hash: `sha256:${"cd".repeat(32)}`,
            actor: DANA.id,
          },
        } as Partial<MemoryItem>);
        expect((await plane.write(DANA, labelled, AT)).event.decision).toBe("allow");
        expect((await plane.write(DANA, role, AT)).event.decision).toBe("allow");

        const files: CutFile[] = [];
        const r = sealSegment(db, {
          at: AT,
          signer,
          verify: ed25519Check,
          policy: deps.policy,
          write: (name, bytes) => files.push({ name, bytes }),
        });
        expect(r.n).toBe(1);
        const doc = JSON.parse(decompressCut((files[0] as CutFile).bytes).text) as SegmentFile;
        // Each entry's body is a JSON string inside the file: look in the bodies.
        const bodies = doc.entries.map((e) => e.body ?? "").join("\n");
        expect(bodies.includes('"private"'), "the control: a role label in plain").toBe(true);
        expect(bodies.includes('"pay"'), "the category is not in the file in plain").toBe(false);
        expect(bodies.includes('"sensitive"'), "the level is not in the file in plain").toBe(false);

        const entry = doc.entries.find((e) => {
          if (e.kind !== "event" || e.body === undefined) return false;
          return (JSON.parse(e.body) as MemoryEvent).item?.id === labelled.id;
        });
        // Card GV52: the label is one envelope, padded to one width, so its
        // length tells nothing of the level or the category.
        expect(entry?.sealed).toEqual(expect.arrayContaining([SEALED_LABEL]));
        expect(entry?.sealed).not.toContain("sensitivity");
        expect(entry?.sealed).not.toContain("category");
        const body = JSON.parse(entry?.body as string) as MemoryEvent;
        const held = body.item as unknown as Record<string, string>;
        const eventId = String(body.id);
        expect(held.sensitivity).toBeUndefined();
        expect(held.category).toBeUndefined();
        expect(isSealed(held[SEALED_LABEL]), "the label's envelope").toBe(true);
        const labelAad = segmentAad("person:dana", eventId, "label");
        const opened = openField(db, "person:dana", held[SEALED_LABEL] as string, labelAad);
        expect(opened === null ? null : JSON.parse(opened)).toEqual({
          sensitivity: "sensitive",
          category: "pay",
        });
        // A role scope's label is handed over, never erased: kept as stored.
        const roleEntry = doc.entries.find((e) => {
          if (e.kind !== "event" || e.body === undefined) return false;
          return (JSON.parse(e.body) as MemoryEvent).item?.id === role.id;
        });
        expect((JSON.parse(roleEntry?.body as string) as MemoryEvent).item?.sensitivity).toBe(
          "private",
        );

        const opts = { verify: ed25519Check, pin: signer.publicKey };
        expect(verifyCutFiles(files, { ...opts, walk: walkChain(db) }).ok).toBe(true);
        expect(verifyCutFiles(files, opts).ok).toBe(true);
        const checkpoint = writeCheckpoint(db, AT, signer, opts);
        expect(verifyWithCuts(db, files, { ...opts, held: [checkpoint] }).verdict).toBe("OK");

        await offboard(
          deps,
          DANA,
          { person: DANA.id, roles: [{ scope: "role:lead", successor: LEE.id }] },
          LATER,
        );
        expect(openField(db, "person:dana", held[SEALED_LABEL] as string, labelAad)).toBeNull();
        expect(verifyWithCuts(db, files, opts).first_break).toBeNull();
      } finally {
        db.close();
      }
    });

    /** A shred log, one person's items written with each label, sealed; the file and its plane. */
    async function sealedWith(
      labels: { sensitivity?: string; category?: string }[],
      roleItem = false,
    ) {
      const db = backend.open();
      migrate(db);
      keepChain(db, seededKeeper(51));
      let n = 0;
      const deps: PlaneDeps = {
        db,
        adapter: createFakeAdapter(),
        policy: { ...testPolicy(), erasure: { mode: "shred" } } as Policy,
        newId: () => id(710_000 + ++n),
        keyProvider: fakeKeyProvider({ seed: "segment label widths" }),
      };
      const plane = createPlane(deps);
      for (const [k, label] of labels.entries()) {
        const it = item(10 + k, {
          schema_version: 2,
          scope: "person:dana",
          owner: DANA.id,
          content: `note ${k}`,
          ...label,
        } as Partial<MemoryItem>);
        const { event } = await plane.write(DANA, it, AT);
        expect(event.decision, `${JSON.stringify(label)}: ${event.reason}`).toBe("allow");
      }
      if (roleItem) {
        const it = item(40, { schema_version: 2, scope: "role:lead", content: "the lead's rota" });
        const { event } = await plane.write(DANA, it, AT);
        expect(event.decision, event.reason).toBe("allow");
      }
      const files: CutFile[] = [];
      const r = sealSegment(db, {
        at: AT,
        signer,
        verify: ed25519Check,
        policy: deps.policy,
        write: (name, bytes) => files.push({ name, bytes }),
      });
      expect(r.n).toBe(1);
      const doc = JSON.parse(decompressCut((files[0] as CutFile).bytes).text) as SegmentFile;
      return { db, files, doc };
    }

    // Card GV52 (the post-merge check of card GV18's label sealing): two
    // envelopes, unpadded, told the level by their length (public 69, normal
    // 69, private 70, sensitive 73) and the category's length too.
    test("every level and every category, short or long, seals to one length", async () => {
      const long = `a${"-b".repeat(31)}c`.slice(0, 64);
      const labels = [
        { sensitivity: "public" },
        { sensitivity: "normal", category: "pay" },
        { sensitivity: "private", category: "healthcare" },
        { sensitivity: "sensitive", category: long },
        { sensitivity: "sensitive" },
      ];
      const { db, doc } = await sealedWith(labels);
      try {
        const lengths = doc.entries.flatMap((e) => {
          if (e.kind !== "event" || e.body === undefined) return [];
          const it = (JSON.parse(e.body) as MemoryEvent).item as unknown as
            | Record<string, unknown>
            | undefined;
          const sealed = it?.[SEALED_LABEL];
          return typeof sealed === "string" ? [sealed.length] : [];
        });
        expect(lengths).toHaveLength(labels.length);
        expect(new Set(lengths).size, JSON.stringify(lengths)).toBe(1);
      } finally {
        db.close();
      }
    });

    // Card GV52: the verifier requires a person scope's label and provenance
    // to be sealed and listed, so a sealer that wrote either in plain fails.
    test("a person scope's label or provenance in plain in a file fails --segment by name", async () => {
      const { db, files, doc } = await sealedWith([{ sensitivity: "sensitive", category: "pay" }]);
      try {
        const opts = { verify: ed25519Check, pin: signer.publicKey };
        const name = (files[0] as CutFile).name;
        const faulty = (
          change: (it: Record<string, unknown>, e: { sealed?: string[] }) => void,
        ) => {
          const d = JSON.parse(JSON.stringify(doc)) as SegmentFile;
          const e = d.entries.find(
            (x) =>
              x.kind === "event" &&
              x.body !== undefined &&
              (JSON.parse(x.body) as MemoryEvent).item?.scope === "person:dana",
          );
          if (e === undefined || e.body === undefined) throw new Error("no labelled entry");
          const body = JSON.parse(e.body) as MemoryEvent;
          change(body.item as unknown as Record<string, unknown>, e);
          e.body = JSON.stringify(body);
          return [{ name, bytes: encodeCutFile(d).bytes }];
        };
        const plainLabel = faulty((it, e) => {
          delete it[SEALED_LABEL];
          it.sensitivity = "sensitive";
          e.sealed = (e.sealed ?? []).filter((p) => p !== SEALED_LABEL);
        });
        const r1 = verifyCutFiles(plainLabel, opts);
        expect(r1.ok).toBe(false);
        expect(r1.first_break?.detail).toMatch(/label/);
        const plainRef = faulty((it, e) => {
          (it.provenance as Record<string, unknown>).ref = "doc/1";
          e.sealed = (e.sealed ?? []).filter((p) => p !== "provenance.ref");
        });
        const r2 = verifyCutFiles(plainRef, opts);
        expect(r2.ok).toBe(false);
        expect(r2.first_break?.detail).toMatch(/provenance\.ref/);
        // Card GV53 (card GV52's final review): a part sealed on its own, as card
        // GV18's layout sealed the level and the category apart, is named so, not
        // called plain.
        const apart = faulty((it, e) => {
          it.sensitivity = it[SEALED_LABEL];
          delete it[SEALED_LABEL];
          e.sealed = [...(e.sealed ?? []).filter((p) => p !== SEALED_LABEL), "sensitivity"];
        });
        const r3 = verifyCutFiles(apart, opts);
        expect(r3.ok).toBe(false);
        expect(r3.first_break?.detail).toMatch(
          /\(sensitivity\) .* is sealed on its own, in card GV18's layout/,
        );
        // The control: the file as sealed verifies.
        expect(verifyCutFiles(files, opts).ok).toBe(true);
      } finally {
        db.close();
      }
    });

    // Card GV52's fix round 2 (its review, a point of defence in depth): the
    // verifier takes the label's envelope out of a body only where its entry's
    // sealed list names it, so the key planted on any other body (here a role
    // scope's item, which is never sealed) moves the event's leaf, and the
    // checkpoint refuses it before the bodies' root is consulted.
    test("a sealed-label key on a body whose entry does not list it moves the leaf", async () => {
      const { db, files, doc } = await sealedWith([{ sensitivity: "private" }], true);
      try {
        const opts = { verify: ed25519Check, pin: signer.publicKey };
        const name = (files[0] as CutFile).name;
        const d = JSON.parse(JSON.stringify(doc)) as SegmentFile;
        const e = d.entries.find(
          (x) =>
            x.kind === "event" &&
            x.body !== undefined &&
            (JSON.parse(x.body) as MemoryEvent).item?.scope === "role:lead",
        );
        if (e === undefined || e.body === undefined) throw new Error("no role entry");
        expect(e.sealed ?? []).not.toContain(SEALED_LABEL);
        const body = JSON.parse(e.body) as MemoryEvent;
        (body.item as unknown as Record<string, unknown>)[SEALED_LABEL] = "forged text";
        e.body = JSON.stringify(body);
        const r = verifyCutFiles([{ name, bytes: encodeCutFile(d).bytes }], opts);
        expect(r.ok).toBe(false);
        expect(r.first_break?.check).toBe("checkpoint");
        expect(verifyCutFiles(files, opts).ok).toBe(true);
      } finally {
        db.close();
      }
    });
  });
});

// Card GV52's fix round 2 (its review, a non-blocking point): the label is
// padded to LABEL_SEAL_BYTES in UTF-8 bytes, the unit its length check
// counts, so every sealed label has one length whatever characters the
// schema may one day admit (today a category is ASCII, so the bytes and the
// UTF-16 units agree).
describe("a label's padding", () => {
  test("pads to LABEL_SEAL_BYTES bytes, ASCII or not", () => {
    const bytes = (s: string) => new TextEncoder().encode(s).length;
    for (const plain of [
      JSON.stringify({ sensitivity: "private" }),
      JSON.stringify({ sensitivity: "sensitive", category: "pay" }),
      JSON.stringify({ category: "café-paie" }),
      JSON.stringify({ category: "日本語" }),
    ]) {
      const padded = padLabel(plain);
      expect(bytes(padded), plain).toBe(LABEL_SEAL_BYTES);
      expect(padded.trimEnd(), plain).toBe(plain);
    }
  });
});
