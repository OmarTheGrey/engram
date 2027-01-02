// The console's log page a page at a time (card GV59d4): what is loaded of the
// viewer's events, and what asks the server for more. The server filters and
// orders (POST /events), so the page never holds the whole log to show the
// first of it; an order the server does not give, or a filter by whose act it
// was, loads the rest and is made here, as before. A timeline that fits in one
// page is all here at once, and nothing more is asked for it.
import {
  attestationsByEvent,
  type EventsCounts,
  NO_FILTER,
  type TimelineFilter,
} from "@engram/view";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Actor, EngramClient, EventAttestation, MemoryEvent } from "./api/index.ts";
import type { Loaded } from "./console/parts.tsx";
import type { Paged } from "./EventTable.tsx";
import { fetchAttestationsOf, fetchEventsPage, loaded } from "./govern-data.ts";

/** Events of one page: more than a tall screen shows, so the next is asked for before it is reached. */
export const PAGE = 200;
/** The most events one asking may name a limit of (the route's own). */
const MOST = 1000;

/** What is loaded of the timeline. */
export interface Pages {
  counts: EventsCounts;
  events: MemoryEvent[];
  /** Whose act each was; absent when that could not be asked, and then `unattested` says why. */
  attestations: ReadonlyMap<string, EventAttestation> | undefined;
  unattested?: string;
  /** Whether more follows of what was asked for. */
  more: boolean;
  /** Whether every event is here, in the log's order: the table then filters and sorts by itself. */
  complete: boolean;
  /** Whether the totals of an older log are still being made, so that this took longer than it will. */
  preparing?: true;
  /** What they are the answer to: a refresh may ask otherwise than the last act did (`Shown`). */
  of?: Asked;
}

/** How the table shows what is loaded, told whoever put it in that order. */
export interface Shown {
  /** By time, the newest first. */
  newest: boolean;
  /** By another column, or only one kind of whose act it was: only every event can be shown so. */
  rest: boolean;
}

/** What the pages loaded are the pages of. */
export interface Asked {
  filter: TimelineFilter;
  newest: boolean;
  /** Every event at once. */
  whole: boolean;
  /** How many at the first asking, so a refresh brings back what was loaded. */
  limit: number;
}

const unaskedWords = (why: Loaded<unknown>): string =>
  `Whose act each event was could not be loaded${"message" in why && why.message ? `: ${why.message}` : ""}. Refresh asks again.`;

/** The first page of `asked` with the counts of all, or the one after `last`, with whose act each event was. */
export async function fetchPage(
  client: EngramClient,
  viewer: Actor,
  { filter, newest, whole, limit }: Asked,
  last?: MemoryEvent,
): Promise<Omit<Pages, "counts"> & { counts?: EventsCounts }> {
  const kept = {
    ...(filter.scope === null ? {} : { scope: filter.scope }),
    ...(filter.op === null ? {} : { op: filter.op }),
    ...(filter.actor === null ? {} : { actor: filter.actor }),
    ...(filter.decision === null ? {} : { decisions: [filter.decision as "allow"] }),
  };
  const filtered = !whole && Object.keys(kept).length > 0;
  const got = await fetchEventsPage(client, viewer, {
    ...(whole ? {} : { limit: last === undefined ? limit : PAGE }),
    ...(newest && !whole ? { order: "newest" } : {}),
    ...(filtered ? { filter: kept } : {}),
    ...(last === undefined ? { counts: true } : { [newest ? "before_id" : "after_id"]: last.id }),
  });
  const complete = last === undefined && !filtered && !got.more;
  // The events are shown without whose act they were rather than not at all.
  const whose = await loaded(fetchAttestationsOf(client, viewer, whole ? "every" : got.events));
  return {
    ...got,
    events: complete && newest && !whole ? got.events.reverse() : got.events,
    ...(whose.state === "ready"
      ? { attestations: attestationsByEvent(whose.data) }
      : { attestations: undefined, unattested: unaskedWords(whose) }),
    complete,
  };
}

export function useTimeline(
  client: EngramClient,
  viewer: Actor,
  refresh: unknown,
  /** Told once the first page is here, or will not be. */
  onFirst: () => void,
): {
  pages: Loaded<Pages>;
  filter: TimelineFilter;
  setFilter: (f: TimelineFilter) => void;
  paged: Paged | undefined;
  onShown: (shown: Shown) => void;
} {
  const [filter, setFilterNow] = useState<TimelineFilter>(NO_FILTER);
  const [asked, setAsked] = useState<Asked>({
    filter: NO_FILTER,
    newest: false,
    whole: false,
    limit: PAGE,
  });
  const [pages, setPages] = useState<Loaded<Pages>>({ state: "loading" });
  // The newest asking: an answer to an earlier one is dropped.
  const turn = useRef(0);
  const busy = useRef(false);
  /** What a refresh asks: the filter as it stands, and as many as are loaded. */
  const now = useRef({ filter, loaded: 0 });
  now.current = {
    filter,
    loaded: pages.state === "ready" && !pages.data.complete ? pages.data.events.length : 0,
  };
  /** How the table stands: one that holds every event orders them itself, and a refresh may bring more than a page. */
  const shown = useRef<Shown>({ newest: false, rest: false });
  const onShown = useCallback((s: Shown) => {
    shown.current = s;
  }, []);
  const first = useRef(onFirst);
  first.current = onFirst;
  const before = useRef(asked);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a refresh asks again
  useEffect(() => {
    const mine = ++turn.current;
    busy.current = true;
    // The same asking again is a refresh: it brings back what was loaded.
    const again = before.current === asked;
    before.current = asked;
    const ask: Asked = !again
      ? asked
      : {
          ...asked,
          filter: now.current.filter,
          newest: shown.current.newest,
          whole: asked.whole || shown.current.rest || now.current.loaded > MOST,
          limit: Math.max(PAGE, now.current.loaded),
        };
    void loaded(fetchPage(client, viewer, ask)).then((v) => {
      if (turn.current !== mine) return;
      busy.current = false;
      setPages(
        v.state === "ready" ? { state: "ready", data: { ...(v.data as Pages), of: ask } } : v,
      );
      first.current();
    });
    return () => {
      turn.current++;
    };
  }, [client, viewer, refresh, asked]);
  const complete = pages.state === "ready" && pages.data.complete;
  const setFilter = useCallback(
    (f: TimelineFilter) => {
      setFilterNow(f);
      if (!complete) setAsked((a) => ({ ...a, filter: f, limit: PAGE }));
    },
    [complete],
  );
  const onMore = useCallback(() => {
    if (busy.current || pages.state !== "ready" || !pages.data.more) return;
    const mine = turn.current;
    busy.current = true;
    const held = pages.data;
    void loaded(
      fetchPage(client, viewer, { ...asked, ...held.of, filter }, held.events.at(-1)),
    ).then((next) => {
      if (turn.current !== mine) return;
      busy.current = false;
      if (next.state !== "ready") return setPages(next);
      setPages({
        state: "ready",
        data: {
          ...held,
          events: [...held.events, ...next.data.events],
          ...(held.attestations === undefined || next.data.attestations === undefined
            ? {
                attestations: undefined,
                unattested: held.unattested ?? next.data.unattested ?? "",
              }
            : { attestations: new Map([...held.attestations, ...next.data.attestations]) }),
          more: next.data.more,
        },
      });
    });
  }, [client, viewer, asked, filter, pages]);
  const paged = useMemo(
    (): Paged | undefined =>
      complete || pages.state !== "ready"
        ? undefined
        : {
            counts: pages.data.counts,
            more: pages.data.more,
            newest: pages.data.of?.newest === true,
            onOrder: (newest) => {
              if (newest !== (pages.data.of?.newest === true))
                setAsked((a) => ({ ...a, filter, newest, limit: PAGE }));
            },
            onMore,
            onWhole: () => setAsked((a) => (a.whole ? a : { ...a, whole: true })),
          },
    [complete, pages, filter, onMore],
  );
  return { pages, filter, setFilter, paged, onShown };
}
