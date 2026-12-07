// Card TW11 against card TW13's ask (ADR XXXX, ADR 0068): a withheld item is
// never a twin's evidence to an asker, and a paused twin answers every asker
// with the refusal a person the log never held gets, word for word and event
// for event; the person's own ask is unchanged.
import { describe, expect, test } from "vitest";
import { currentItems } from "../../../src/events.ts";
import { accessTime } from "../../../src/plane/read.ts";
import { type TwinAsk, twinEvidence, twinRefusal } from "../../../src/plane/twin.ts";
import type { Actor } from "../../../src/plane.ts";
import { visibleEvents } from "../../../src/visible.ts";
import { id } from "./helpers.ts";
import { dana, sam, seeded, T2, TWIN } from "./withhold-workload.ts";

type World = Awaited<ReturnType<typeof seeded>>;
const EVENT = /01920000-0000-7000-8000-0000009\d{5}/g;

/** The asker's answer and the events it may see, ids and seqs made neutral and `who` named `<person>`. */
function seen({ db, plane }: World, asker: Actor, ask: TwinAsk, who: string) {
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const events = visibleEvents(asker, plane.events(), {
    policy: TWIN,
    at: accessTime(db, T2),
    current: (i) => items.get(i),
  });
  const ids = new Map<string, string>();
  return JSON.parse(
    `{"ask":${JSON.stringify(ask).replaceAll(who, "<person>")},"events":${JSON.stringify(events)}}`
      .replace(/"seq":\d+/g, '"seq":0')
      .replace(EVENT, (x) => {
        if (!ids.has(x)) ids.set(x, `<event ${ids.size}>`);
        return ids.get(x) as string;
      }),
  );
}

describe("card TW11 and the twin's ask (card TW13)", () => {
  test("a withheld item is not evidence to a grantee; the rest of what was shared still is; its owner's own ask keeps it", async () => {
    const made = await seeded();
    const before = await twinEvidence(made.plane, sam, dana.id, "Lisbon summit", T2);
    expect(before.evidence.items.map((i) => i.item_id).sort()).toEqual([id(1), id(4)]);
    await made.plane.withhold(dana, { item_id: id(1) }, T2);
    const after = await twinEvidence(made.plane, sam, dana.id, "Lisbon summit", T2);
    expect(after.evidence.outcome).toBe("evidence");
    expect(after.evidence.items.map((i) => i.item_id)).toEqual([id(4)]);
    const own = await twinEvidence(made.plane, dana, dana.id, "Lisbon summit", T2);
    expect(own.evidence.items.map((i) => i.item_id).sort()).toEqual([id(1), id(4)]);
  });

  test("a paused twin refuses a grantee exactly as a person the log never held, answer and events", async () => {
    const paused = await seeded();
    await paused.plane.pause(dana, T2);
    const asked = await twinEvidence(paused.plane, sam, dana.id, "Lisbon summit", T2);
    expect(asked.evidence.outcome).toBe("refused");
    expect(asked.evidence.items).toEqual([]);
    expect(asked.evidence.refusal).toBe(twinRefusal(dana.id, sam.id));
    // A world never paused, asked about a person the log never held: the
    // same answer and the same events Sam may see, the pause being Dana's
    // alone to see.
    const plain = await seeded();
    const nobody = await twinEvidence(plain.plane, sam, "person:nobody", "Lisbon summit", T2);
    expect(seen(paused, sam, asked, dana.id)).toEqual(seen(plain, sam, nobody, "person:nobody"));
    // Resumed, the twin answers again.
    await paused.plane.resume(dana, T2);
    const back = await twinEvidence(paused.plane, sam, dana.id, "Lisbon summit", T2);
    expect(back.evidence.outcome).toBe("evidence");
  });
});
