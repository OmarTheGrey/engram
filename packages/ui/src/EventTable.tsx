// The event table (card E8.11, replacing the timeline of card E8.5): the
// events the viewer may see, filtered by type (op), decision, actor and
// scope in view.ts, sorted by any column through TanStack Table, and
// virtualised by TanStack Virtual, so only the rows in view and a margin
// around them are in the page: tens of thousands of events stay fast.
// Rows are one line high (a long reason is cut, its full text in the event's
// detail and the row's title); headers sort by mouse or keyboard, and a row
// is selected by click, Enter or Space.
//
// Whose act it was (card TW4): when the attestations are given, a column of
// badges (@engram/view's attestationBadge) tells a person's own act, an
// agent's delegated act, an agent's own key, a self-asserted actor and an
// act no served surface recorded apart at a glance, an unverified act as a
// person's or an agent's by the source its write states, each badge's
// sentence in its title; a row of chips above the table, each with the
// badge's own word and count, filters by it (review of card TW4, finding 4).
//
// The policy that decided it (card GV32b): beside the policy id, an event
// that names its policy's sha256 shows it shortened (in full in its title
// and the detail), and a policy or membership change is marked as one.

import {
  attestationBadge,
  attestationChips,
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
import { useMemo, useRef, useState } from "react";
import type { EventAttestation, MemoryEvent } from "./api/index.ts";
import { governanceMark } from "./governance-mark.ts";

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text },
});
const helper = createColumnHelper<typeof features, MemoryEvent>();
const before = [
  helper.accessor("seq", { id: "seq", header: "seq" }),
  helper.accessor("ts", { id: "time", header: "time", sortFn: "text" }),
  helper.accessor("op", { id: "op", header: "op", sortFn: "text" }),
  helper.accessor("decision", { id: "decision", header: "decision", sortFn: "text" }),
  helper.accessor("actor", { id: "actor", header: "actor", sortFn: "text" }),
];
const after = [
  helper.accessor((e) => scopeText(e), { id: "scope", header: "scope", sortFn: "text" }),
  helper.accessor("policy_id", { id: "policy", header: "policy id", sortFn: "text" }),
  helper.accessor("reason", { id: "reason", header: "reason", enableSorting: false }),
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
              header: "whose act",
              sortFn: "text",
            },
          ),
          ...after,
        ],
  );

/** A row's height in pixels; the stylesheet holds every row to it. */
const ROW_HEIGHT = 29;
/** Rows rendered beyond each edge of the view. */
const OVERSCAN = 30;

const FILTERS = [
  ["scope", "scope"],
  ["op", "type"],
  ["decision", "decision"],
  ["actor", "actor"],
] as const satisfies readonly (readonly [keyof TimelineFilter, string])[];

const optionsOf = {
  scope: "scopes",
  op: "ops",
  decision: "decisions",
  actor: "actors",
} as const satisfies Record<keyof TimelineFilter, keyof ReturnType<typeof filterOptions>>;

export function EventTable({
  events,
  filter,
  onFilter,
  selected,
  onSelect,
  prefix = "",
  attestations,
  viewer,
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
}) {
  const options = useMemo(() => filterOptions(events), [events]);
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
  const table = useTable({
    features,
    columns,
    data: shown,
    getRowId: (e) => e.id,
    state: { sorting },
    onSortingChange: setSorting,
  });
  const rows = table.getRowModel().rows;
  const scroll = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    getItemKey: (i) => rows[i]?.id ?? i,
  });
  const visible = virtualizer.getVirtualItems();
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
          {shown.length} of {events.length} events
        </span>
      </div>
      {attestations !== undefined && (
        <fieldset className="whose-legend" data-testid={`${prefix}whose-legend`}>
          <legend>Whose act</legend>
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className={`whose whose-${chip.kind}`}
              aria-pressed={whose === chip.label}
              data-testid={`${prefix}whose-chip`}
              data-kind={chip.kind}
              data-label={chip.label}
              onClick={() => setWhose(whose === chip.label ? null : chip.label)}
            >
              {chip.label} <span className="whose-count">{chip.count}</span>
            </button>
          ))}
        </fieldset>
      )}
      <div className="table-scroll" ref={scroll} data-testid={`${prefix}timeline-scroll`}>
        <table className="event-table">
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
          <tbody>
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
                  data-testid={`${prefix}timeline-row`}
                  data-id={e.id}
                  data-op={e.op}
                  tabIndex={0}
                  aria-selected={selected?.id === e.id}
                  className={selected?.id === e.id ? "selected" : undefined}
                  onClick={choose}
                  onKeyDown={(k) => {
                    if (k.key === "Enter" || k.key === " ") {
                      k.preventDefault();
                      choose();
                    }
                  }}
                >
                  <td>{typeof e.seq === "number" ? e.seq : "-"}</td>
                  <td>{e.ts}</td>
                  <td>{e.op}</td>
                  <td className={`decision ${e.decision}`}>{e.decision}</td>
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
                        className="governance-mark"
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
                  </td>
                  <td className="reason" title={e.reason}>
                    {e.reason}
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
