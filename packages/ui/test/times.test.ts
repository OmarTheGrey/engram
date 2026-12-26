// Card GV24's last recheck: what the console's shared time does to a sentence.
// An end is a time, never a day alone (a grant that ends as 31 December starts
// is not good for that day); a start may be a day, its exact value kept; and a
// reason the log recorded, quoted by a longer message, stays as recorded.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Timed, Window } from "../src/console/Time.tsx";
import { Answered } from "../src/frozen/QueueSections.tsx";
import { ActOutcome } from "../src/HeldAnswers.tsx";
import { Versions } from "../src/ItemPage.tsx";

const words = (html: string) => html.replace(/<[^>]*>/g, "").replaceAll("&#x27;", "'");
const FROM = "2026-11-03T08:30:00.000Z";
const END = "2026-12-31T00:00:00.000Z";
const REASON = `it expired at ${END}, before it was released`;

describe("the console's times", () => {
  it("a window's start is a day that keeps its exact value, its end the full time", () => {
    const open = renderToStaticMarkup(createElement(Window, { from: FROM, to: null }));
    expect(words(open)).toBe("since 3 Nov 2026");
    expect(open).toContain(`dateTime="${FROM}"`);
    expect(open).toContain('title="2026-11-03 08:30:00.000 UTC"');
    const closed = renderToStaticMarkup(createElement(Window, { from: FROM, to: END }));
    expect(words(closed)).toBe("3 Nov 2026 to 31 Dec 2026, 00:00 UTC");
    expect(closed).toContain(`dateTime="${END}"`);
  });

  it("a recorded reason inside a longer message is drawn as recorded, the rest is not", () => {
    const html = renderToStaticMarkup(
      createElement(Timed, { text: `at ${END}: ${REASON}`, recorded: REASON }),
    );
    expect(words(html)).toBe(`at 31 Dec 2026, 00:00 UTC: ${REASON}`);
    expect(html).toContain(`<span data-recorded="">${REASON}</span>`);
  });

  it("an id in a sentence the console composes is drawn short with the whole kept, a recorded one is not", () => {
    const id = "00000000-0000-4000-8000-000000000101";
    const html = renderToStaticMarkup(
      createElement(Timed, { text: `Retire ${id}, or not: ${id} said`, recorded: `${id} said` }),
    );
    expect(words(html)).toBe(`Retire ${id}, or not: ${id} said`);
    expect(html.split(`data-exact="${id}"`)).toHaveLength(2);
    expect(html).toContain(`<span data-recorded="">${id} said</span>`);
    // A longer name that ends in one is a name, not an id.
    const named = renderToStaticMarkup(createElement(Timed, { text: `agent-${id}` }));
    expect(named).toBe(`agent-${id}`);
  });

  it("the versions' line says what is shown: a pair, or that there is only one", () => {
    const version = (key: string) => ({
      key,
      itemId: "i",
      version: 1,
      text: key,
      event: null,
      label: `version ${key}`,
    });
    const said = (keys: string[]) =>
      words(renderToStaticMarkup(createElement(Versions, { versions: keys.map(version) })));
    expect(said(["1", "2"])).toContain("Two versions, side by side.");
    for (const one of [[], ["1"]]) {
      expect(said(one)).not.toContain("Two versions, side by side.");
      expect(said(one)).toContain("This viewer may see one version of this item");
    }
  });

  it("the held answers' outcome and the queue's answer leave the reason they quote alone", () => {
    const event = { id: "e", policy_id: "engram/hold/expired", reason: REASON };
    const message = `not released (engram/hold/expired): ${REASON}`;
    const acted = { itemId: "i", outcome: "denied", event, message };
    const held = renderToStaticMarkup(
      createElement(ActOutcome, { acted: acted as unknown as never }),
    );
    // Said once: the message carries the reason already.
    expect(words(held)).toBe(`denied on i: ${message} engram/hold/expired`);
    const answer = { decision: "deny", outcome: "denied", event, message };
    const asked = renderToStaticMarkup(
      createElement(Answered, { answer: answer as unknown as never }),
    );
    expect(words(asked)).toBe(`denied: ${message} engram/hold/expired`);
  });
});
