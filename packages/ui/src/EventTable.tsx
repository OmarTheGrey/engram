// The event table (card E8.11, replacing the timeline of card E8.5): the
// events the viewer may see, filtered by type (op), decision, actor and
// scope in view.ts, sorted by any column through TanStack Table, and
// virtualised by TanStack Virtual, so only the rows in view and a margin
// around them are in the page: tens of thousands of events stay fast.
// A row is as high as its reason needs, which is read in full in its cell
// (card GV24's review), so each row is measured as it is drawn; headers sort
// by mouse or keyboard, and a row is selected by click, Enter or Space. The
// rows are one tab stop, walked by the arrow keys, Home and End, as
// console/DataTable.tsx's are (card GV24's recheck), so the Tab key passes a
// log of any length in one press.
//
// Whose act it was (card TW4): when the attestations are given, a column of
// badges (@engram/view's attestationBadge) tells a person's own act, an
// agent's delegated act, an agent's own key, a self-asserted actor and an
// act no served surface recorded apart at a glance, an unverified act as a
// person's or an agent's by the source its write states, each badge's
// sentence in its title; a row of chips above the table, each with the
// badge's own word and count, filters by it (review of card TW4, finding 4).
//
// A page at a time (card GV59d4): given `paged`, `events` are the first of what
// the filter keeps, in the log's order or the newest first, both of which the
// server cuts. The next page is asked for as its rows come into view; the
// filters' values and the counts are of all the viewer may see, by the
// server's own count. Any other column's sort, a chip of whose act, and the
// End key are over every event, so each asks for the rest first.
//
// The policy that decided it (card GV32b): beside the policy id, an event
// that names its policy's sha256 shows it shortened (in full in its title
// and the detail), and a policy or membership change is marked as one.

import {
  attestationBadge,
  attestationChips,
  type EventsCounts,
  filterEvents,
  filterOptions,
  policyShaText,
  scopeText,
  type TimelineFilter,
} from "@engram/view";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  type SortingState,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EventAttestation, MemoryEvent } from "./api/index.ts";
import { State, toneOf } from "./console/parts.tsx";
import { Time } from "./console/Time.tsx";
import { governanceMark } from "./governance-mark.ts";

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text },
});
const helper = createColumnHelper<typeof features, MemoryEvent>();
const before = [
  helper.accessor("seq", { id: "seq", header: "Seq" }),
  helper.accessor("ts", { id: "time", header: "Time (UTC)", sortFn: "text" }),
  helper.accessor("op", { id: "op", header: "Operation", sortFn: "text" }),
  helper.accessor("decision", { id: "decision", header: "Decision", sortFn: "text" }),
  helper.accessor("actor", { id: "actor", header: "Actor", sortFn: "text" }),
];
const after = [
  helper.accessor((e) => scopeText(e), { id: "scope", header: "Scope", sortFn: "text" }),
  // The rule and, under it, the reason in full: one column, which takes the width the others leave.
  helper.accessor("policy_id", {
    id: "policy",
    header: "Rule, then the reason",
    sortFn: "text",
  }),
];

/** The columns, with whose act each was when the attestations are given (card TW4). */
const columnsFor = (
  attestations: ReadonlyMap<string, EventAttestation> | undefined,
  viewer: string | undefined,
) =>
  helper.columns(
    attestations === undefined
      ? [...before, ...after]
      : [
          ...before,
          helper.accessor(
            (e) => attestationBadge(attestations.get(e.id), e.actor === viewer)?.label ?? "",
            {
              id: "whose",
              header: "Whose act",
              sortFn: "text",
            },
          ),
          ...after,
        ],
  );

/** A row's height in pixels before it is measured. */
const ROW_HEIGHT = 29;
/** Rows rendered beyond each edge of the view. */
const OVERSCAN = 30;

const FILTERS = [
  ["scope", "Scope"],
  ["op", "Operation"],
  ["decision", "Decision"],
  ["actor", "Actor"],
] as const satisfies readonly (readonly [keyof TimelineFilter, string])[];

const optionsOf = {
  scope: "scopes",
  op: "ops",
  decision: "decisions",
  actor: "actors",
} as const satisfies Record<keyof TimelineFilter, keyof ReturnType<typeof filterOptions>>;

/** What a table that holds the first of the viewer's events is told of the rest. */
export interface Paged {
  /** Of every event the viewer may see. */
  counts: EventsCounts;
  /** Whether more of what the filter keeps follows the last row. */
  more: boolean;
  newest: boolean;
  onOrder: (newest: boolean) => void;
  /** Asks for the next page; nothing while one is on its way. */
  onMore: () => void;
  /** Asks for every event, after which the table is given no `paged`. */
  onWhole: () => void;
}

/** The columns whose order is the log's own. */
const LOG_ORDER = new Set(["seq", "time"]);

export function EventTable({
  events,
  filter,
  onFilter,
  selected,
  onSelect,
  prefix = "",
  attestations,
  viewer,
  paged,
  onShown,
}: {
  events: readonly MemoryEvent[];
  filter: TimelineFilter;
  onFilter: (f: TimelineFilter) => void;
  selected: MemoryEvent | null;
  onSelect: (e: MemoryEvent) => void;
  /** Before every test id, so two tables can be told apart: "" on the workspace, "item-" on an item's page. */
  prefix?: string;
  /** Whose act each event was, by seq (card TW4); without it the table has no such column. */
  attestations?: ReadonlyMap<string, EventAttestation>;
  /** The viewer's id, so an unverified act of its own reads as its own. */
  viewer?: string;
  /** Given when `events` are the first of more (see the module comment). */
  paged?: Paged | undefined;
  /** Told how the table shows its events, whether it orders them itself or the server does. */
  onShown?: ((shown: { newest: boolean; rest: boolean }) => void) | undefined;
}) {
  const options = useMemo(
    () => filterOptions(paged?.counts.rows ?? events),
    [events, paged?.counts],
  );
  const total = paged?.counts.total ?? events.length;
  // The legend's chip chosen, by the badge's own word.
  const [whose, setWhose] = useState<string | null>(null);
  const badgeOf = (e: MemoryEvent) => attestationBadge(attestations?.get(e.id), e.actor === viewer);
  const shown = useMemo(
    () =>
      filterEvents(events, filter).filter(
        (e) =>
          whose === null ||
          attestationBadge(attestations?.get(e.id), e.actor === viewer)?.label === whose,
      ),
    [events, filter, whose, attestations, viewer],
  );
  const chips = useMemo(
    () => (attestations === undefined ? [] : attestationChips(events, attestations, viewer)),
    [events, attestations, viewer],
  );
  const columns = useMemo(() => columnsFor(attestations, viewer), [attestations, viewer]);
  const [sorting, setSorting] = useState<SortingState>([]);
  const scroll = useRef<HTMLDivElement>(null);
  // The rows of a page are in the order asked of the server already.
  const byServer = paged !== undefined && sorting.every((s) => LOG_ORDER.has(s.id));
  const table = useTable({
    features,
    columns,
    data: shown,
    getRowId: (e) => e.id,
    state: { sorting },
    manualSorting: byServer,
    onSortingChange: (change) => {
      const next = typeof change === "function" ? change(sorting) : change;
      setSorting(next);
      if (paged === undefined) return;
      const [by] = next;
      // Another order begins at its first row, wherever the last was read to.
      scroll.current?.scrollTo({ top: 0 });
      if (by === undefined || LOG_ORDER.has(by.id)) paged.onOrder(by?.desc === true);
      else paged.onWhole();
    },
  });
  const [by] = sorting;
  const newest = by !== undefined && LOG_ORDER.has(by.id) && by.desc;
  const rest = (by !== undefined && !LOG_ORDER.has(by.id)) || whose !== null;
  useEffect(() => onShown?.({ newest, rest }), [onShown, newest, rest]);
  const rows = table.getRowModel().rows;
  /** The events the filter keeps, here or not yet; undefined while the rest is on its way to be told apart by whose act each was, which no count of the server's says. */
  const kept =
    paged === undefined
      ? shown.length
      : whose !== null
        ? undefined
        : filterEvents(paged.counts.rows, filter).reduce((n, r) => n + r.n, 0);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    getItemKey: (i) => rows[i]?.id ?? i,
  });
  const visible = virtualizer.getVirtualItems();
  const nearEnd = (visible.at(-1)?.index ?? 0) >= rows.length - 1;
  // And so does another filter of the server's.
  const pages = paged !== undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new filter is what it answers
  useEffect(() => {
    if (pages) scroll.current?.scrollTo({ top: 0 });
  }, [filter]);
  const more = paged?.more === true ? paged.onMore : undefined;
  // Runs again with each page, so a view the last one did not fill asks for another.
  // biome-ignore lint/correctness/useExhaustiveDependencies: rows.length is what a page changes
  useEffect(() => {
    if (nearEnd) more?.();
  }, [nearEnd, more, rows.length]);
  const body = useRef<HTMLTableSectionElement>(null);
  const [active, setActive] = useState(0);
  // The row a key asked for, focused once it is in the page.
  const wanted = useRef<number | null>(null);
  // The one row the Tab key reaches: the active one, or the first in view when it is out of the page.
  const stop = visible.some((v) => v.index === active) ? active : (visible[0]?.index ?? 0);
  const rowAt = (i: number) =>
    body.current?.querySelector<HTMLTableRowElement>(`tr[data-index="${i}"]`);
  const focusRow = (i: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, i));
    setActive(next);
    const here = rowAt(next);
    if (here) return here.focus();
    wanted.current = next;
    virtualizer.scrollToIndex(next, { align: next === 0 ? "start" : "auto" });
  };
  useEffect(() => {
    if (wanted.current === null) return;
    const row = rowAt(wanted.current);
    if (!row) return;
    wanted.current = null;
    row.focus();
  });
  // The End key on a page: the last row is gone to once every event is here.
  const toEnd = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the rest arrives
  useEffect(() => {
    if (paged !== undefined || !toEnd.current) return;
    toEnd.current = false;
    focusRow(rows.length - 1);
  }, [paged, rows.length]);
  const padTop = visible[0]?.start ?? 0;
  const padBottom = Math.max(0, virtualizer.getTotalSize() - (visible.at(-1)?.end ?? 0));
  const width = columns.length;

  return (
    <>
      <div className="filters">
        {FILTERS.map(([key, label]) => (
          <label key={key}>
            {label}
            <select
              data-testid={`${prefix}filter-${key}`}
              value={filter[key] ?? ""}
              onChange={(e) =>
                onFilter({ ...filter, [key]: e.target.value === "" ? null : e.target.value })
              }
            >
              <option value="">any</option>
              {options[optionsOf[key]].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
        <span className="muted" data-testid={`${prefix}timeline-count`}>
          {kept === undefined
            ? `loading the rest of ${total} events to count them`
            : `${kept} of ${total} events`}
        </span>
      </div>
      {attestations !== undefined && (
        <fieldset className="whose-legend" data-testid={`${prefix}whose-legend`}>
          <legend>
            Whose act
            {paged === undefined
              ? ""
              : whose === null
                ? `, of the ${events.length} loaded so far`
                : `, of the ${events.length} loaded so far; the rest is loading`}
          </legend>
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className={`whose whose-${chip.kind}`}
              aria-pressed={whose === chip.label}
              data-testid={`${prefix}whose-chip`}
              data-kind={chip.kind}
              data-label={chip.label}
              onClick={() => {
                paged?.onWhole();
                setWhose(whose === chip.label ? null : chip.label);
              }}
            >
              {chip.label} <span className="whose-count">{chip.count}</span>
            </button>
          ))}
        </fieldset>
      )}
      <div className="table-scroll" ref={scroll} data-testid={`${prefix}timeline-scroll`}>
        <table
          className="event-table"
          aria-rowcount={kept === undefined ? -1 : Math.max(kept, rows.length) + 1}
        >
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      className={`col-${header.column.id}`}
                      aria-sort={
                        sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"
                      }
                    >
                      {header.column.getCanSort() ? (
                        <button
                          type="button"
                          className="sort"
                          data-testid={`${prefix}sort-${header.column.id}`}
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          <table.FlexRender header={header} />
                          <span aria-hidden="true">
                            {sorted === "asc" ? " ▲" : sorted === "desc" ? " ▼" : ""}
                          </span>
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody ref={body}>
            {padTop > 0 && (
              <tr className="spacer" style={{ height: padTop }}>
                <td colSpan={width} />
              </tr>
            )}
            {visible.map((v) => {
              const row = rows[v.index];
              if (row === undefined) return null;
              const e = row.original;
              const choose = () => onSelect(e);
              return (
                <tr
                  key={row.id}
                  ref={virtualizer.measureElement}
                  data-index={v.index}
                  data-testid={`${prefix}timeline-row`}
                  data-id={e.id}
                  data-op={e.op}
                  aria-rowindex={v.index + 2}
                  tabIndex={v.index === stop ? 0 : -1}
                  onFocus={() => setActive(v.index)}
                  aria-selected={selected?.id === e.id}
                  className={selected?.id === e.id ? "selected" : undefined}
                  onClick={choose}
                  onKeyDown={(k) => {
                    const to =
                      k.key === "ArrowDown"
                        ? v.index + 1
                        : k.key === "ArrowUp"
                          ? v.index - 1
                          : k.key === "Home"
                            ? 0
                            : k.key === "End"
                              ? rows.length - 1
                              : null;
                    if (to !== null) {
                      k.preventDefault();
                      if (k.key === "End" && paged !== undefined) {
                        toEnd.current = true;
                        paged.onWhole();
                      } else focusRow(to);
                    } else if (k.key === "Enter" || k.key === " ") {
                      k.preventDefault();
                      choose();
                    }
                  }}
                >
                  <td>{typeof e.seq === "number" ? e.seq : "-"}</td>
                  <td>
                    <Time iso={e.ts} zoned />
                  </td>
                  <td>{e.op}</td>
                  <td>
                    <State tone={toneOf(e.decision)}>{e.decision}</State>
                  </td>
                  <td>{e.actor}</td>
                  {attestations !== undefined && (
                    <td data-testid={`${prefix}whose-cell`} data-kind={badgeOf(e)?.kind ?? "none"}>
                      <WhoseBadge attestation={attestations.get(e.id)} mine={e.actor === viewer} />
                    </td>
                  )}
                  <td>{scopeText(e)}</td>
                  <td>
                    <code>{e.policy_id}</code>
                    {governanceMark(e) !== null && (
                      <span
                        className="governance-mark label label-none"
                        data-testid={`${prefix}governance-mark`}
                        data-mark={governanceMark(e) ?? undefined}
                      >
                        {" "}
                        {governanceMark(e)}
                      </span>
                    )}
                    {policyShaText(e) !== null && (
                      <code
                        className="policy-sha"
                        data-testid={`${prefix}policy-sha`}
                        title={`policy sha256 ${e.policy_sha256}`}
                      >
                        {" "}
                        {policyShaText(e)}
                      </code>
                    )}
                    <Reason
                      text={e.reason}
                      folds={e.op === "read" && e.decision === "allow"}
                      stop={v.index === stop}
                    />
                  </td>
                </tr>
              );
            })}
            {padBottom > 0 && (
              <tr className="spacer" style={{ height: padBottom }}>
                <td colSpan={width} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** An allowed read's reason longer than this is shown by its first line until it is opened. */
const LONG = 160;

/**
 * An event's reason, exactly as the log keeps it. An allowed read's (`folds`)
 * says the same four lines each time, so a long one shows its first line and a
 * button for the rest; the whole text is in the page either way. A refusal's
 * is what someone came to read, and is never folded. The button is a stop of the
 * Tab key only on the row that is one.
 */
function Reason({ text, folds, stop }: { text: string; folds: boolean; stop: boolean }) {
  const [open, setOpen] = useState(false);
  const long = folds && text.length > LONG;
  return (
    <>
      <div className={`reason reason-text${long && !open ? " short" : ""}`} data-recorded="">
        {text}
      </div>
      {long && (
        <button
          type="button"
          className="quiet small more"
          aria-expanded={open}
          tabIndex={stop ? 0 : -1}
          data-testid="reason-more"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(!open);
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {open ? "First line only" : "Whole reason"}
        </button>
      )}
    </>
  );
}

/**
 * One event's attestation as a badge (card TW4): its kind's style, its short
 * label, and the sentence that explains it as its title.
 */
export function WhoseBadge({
  attestation,
  mine = false,
}: {
  attestation: EventAttestation | undefined;
  /** Whether the event's actor is the viewer. */
  mine?: boolean;
}) {
  const badge = attestationBadge(attestation, mine);
  if (badge === null) return <span className="muted">-</span>;
  return (
    <span className={`whose whose-${badge.kind}`} title={badge.title} data-testid="whose-badge">
      {badge.label}
    </span>
  );
}
