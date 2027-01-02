// Card GV59d4: what the event log's page asks for, and keeps showing when a part
// of it does not come. The server here is a fake that holds a long timeline and
// refuses what the real one refuses: a list of more than 10,000 ids
// (packages/server/src/contract.ts) and a body of more than 1 MiB (app.ts).
import { NO_FILTER } from "@engram/view";
import { describe, expect, test } from "vitest";
import { type Actor, createEngramClient, type MemoryEvent } from "../src/api/index.ts";
import { fetchEventsById } from "../src/govern-data.ts";
import { type Asked, fetchPage } from "../src/timeline-pages.ts";

const IDS_MOST = 10_000;
const BODY_MOST = 2 ** 20;
const viewer = { id: "person:dana", level: "person", memberships: ["person:dana"] } as Actor;
const idOf = (n: number) => `01940000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const event = (n: number) =>
  ({ id: idOf(n), seq: n, ts: "2026-12-29T00:00:00Z", actor: "person:dana" }) as MemoryEvent;

interface Body {
  limit?: number;
  order?: string;
  event_ids?: string[];
  counts?: boolean;
}

/** A server that holds `n` events; `broken` names a route that fails. */
function serverOf(n: number, broken?: string) {
  const all = Array.from({ length: n }, (_, k) => event(k));
  const asked: { path: string; body: Body }[] = [];
  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  const refuse = (status: number, message: string) =>
    answer(status, { error: { code: "bad_request", message } });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:1",
    fetch: async (request) => {
      const text = await request.text();
      const path = new URL(request.url).pathname.replace("/api/v1", "");
      const body = JSON.parse(text) as Body;
      asked.push({ path, body });
      if (path === broken) return refuse(500, "internal error");
      if (text.length > BODY_MOST) return refuse(413, "the body is too large");
      if ((body.event_ids?.length ?? 0) > IDS_MOST) return refuse(400, "too many event ids");
      const wanted = body.event_ids === undefined ? undefined : new Set(body.event_ids);
      const kept = all.filter((e) => wanted === undefined || wanted.has(e.id));
      if (path === "/events/attestations")
        return answer(200, { attestations: kept.map((e) => ({ seq: e.seq, event_id: e.id })) });
      if (body.order === "newest") kept.reverse();
      const page = body.limit === undefined ? kept : kept.slice(0, body.limit);
      return answer(200, {
        events: page,
        more: page.length < kept.length,
        ...(body.counts === true ? { counts: { total: n, rows: [], days: [] } } : {}),
      });
    },
  });
  return { client, asked };
}
const ask = (over: Partial<Asked> = {}): Asked => ({
  ...{ filter: NO_FILTER, newest: false, whole: false, limit: 200 },
  ...over,
});
const LONG = IDS_MOST + 1;

describe("a page of the event log", () => {
  test("asks whose act each of its own events was, and no other", async () => {
    const { client, asked } = serverOf(LONG);
    const page = await fetchPage(client, viewer, ask());
    expect(page.events).toHaveLength(200);
    expect(page.attestations?.size).toBe(200);
    expect(page.more).toBe(true);
    expect(asked[1]?.body.event_ids).toHaveLength(200);
  });

  test("loaded whole on a log of more events than a list may name, has every one and whose act it was", async () => {
    const { client, asked } = serverOf(LONG);
    const page = await fetchPage(client, viewer, ask({ whole: true }));
    expect(page.events).toHaveLength(LONG);
    expect(page.attestations?.size).toBe(LONG);
    expect(page).toMatchObject({ more: false, complete: true });
    expect(page.unattested).toBeUndefined();
    // No list of ids: every event the viewer may see is what is asked about.
    expect(asked.map((a) => a.body.event_ids)).toEqual([undefined, undefined]);
  });

  test("shows its events when whose act they were could not be asked, and says so", async () => {
    for (const whole of [false, true]) {
      const { client } = serverOf(300, "/events/attestations");
      const page = await fetchPage(client, viewer, ask({ whole }));
      expect(page.events).toHaveLength(whole ? 300 : 200);
      expect(page.attestations).toBeUndefined();
      expect(page.unattested).toContain("internal error");
    }
    // The events themselves failing is the page's failure.
    const { client } = serverOf(300, "/events");
    await expect(fetchPage(client, viewer, ask())).rejects.toThrow("internal error");
  });
});

test("events are asked for by any number of ids, newest first and each once", async () => {
  const { client, asked } = serverOf(LONG + 500);
  const ids = Array.from({ length: LONG }, (_, n) => idOf((n * 7919) % LONG));
  const got = await fetchEventsById(client, viewer, ids);
  expect(got.map((e) => e.seq)).toEqual(Array.from({ length: LONG }, (_, n) => LONG - 1 - n));
  expect(asked.length).toBeGreaterThan(1);
  expect(await fetchEventsById(client, viewer, [])).toEqual([]);
});
