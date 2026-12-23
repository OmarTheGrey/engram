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
  type SegmentFile,
  verifyCutFiles,
  verifyWithCuts,
} from "../../../src/log/cut.ts";
import { sealSegment, segmentAad } from "../../../src/log/segment.ts";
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
        expect(entry?.sealed).toEqual(expect.arrayContaining(["sensitivity", "category"]));
        const body = JSON.parse(entry?.body as string) as MemoryEvent;
        const held = body.item as unknown as Record<string, string>;
        const eventId = String(body.id);
        for (const part of ["sensitivity", "category"] as const) {
          expect(isSealed(held[part]), part).toBe(true);
          const opened = openField(
            db,
            "person:dana",
            held[part] as string,
            segmentAad("person:dana", eventId, part),
          );
          expect(opened === null ? null : JSON.parse(opened)).toBe(
            part === "sensitivity" ? "sensitive" : "pay",
          );
        }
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
        for (const part of ["sensitivity", "category"] as const)
          expect(
            openField(
              db,
              "person:dana",
              held[part] as string,
              segmentAad("person:dana", eventId, part),
            ),
            part,
          ).toBeNull();
        expect(verifyWithCuts(db, files, opts).first_break).toBeNull();
      } finally {
        db.close();
      }
    });
  });
});
