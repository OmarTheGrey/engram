// The console's table (card GV24): dense, sortable by any column (a header
// button, aria-sort on the header cell), filtered by one text box over every
// column's text, and walked by the keyboard: the rows take focus in turn
// (roving tabindex), the arrow keys, Home and End move between them, and
// Enter runs a row's action when it has one.
//
// A long table is virtualised, as the event table is (card E8.11, TanStack
// Virtual): only the rows in view and a margin round them are in the page,
// each measured, since a reason wraps; aria-rowcount and aria-rowindex tell a
// screen reader of the rest, and a key that goes to a row out of view brings
// it into the page and then gives it the focus.
import { useVirtualizer } from "@tanstack/react-virtual";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

export interface Column<R> {
  key: string;
  header: string;
  /** The cell. */
  cell: (row: R) => ReactNode;
  /** What the column sorts and filters by. */
  value: (row: R) => string | number;
  align?: "left" | "right";
  /** Monospace (ids, times, numbers). */
  mono?: boolean;
  /** Prose that wraps: the column takes the width the others leave. */
  prose?: boolean;
}

/** A table of this many rows or fewer is read whole: it has no filter box. */
const FEW = 8;
/** A table of more rows than this draws those in view alone. */
const MANY = 100;
/** A row's height before it is measured, and the rows drawn beyond each edge of the view. */
const ROW_HEIGHT = 30;
const OVERSCAN = 12;

const words = new Intl.Collator("en", { numeric: true });

export function DataTable<R>({
  rows,
  columns,
  rowKey,
  label,
  testid,
  initialSort,
  onOpen,
  empty = "Nothing to show.",
  filterable = true,
  rest = null,
}: {
  rows: readonly R[];
  columns: readonly Column<R>[];
  rowKey: (row: R) => string;
  label: string;
  testid?: string;
  initialSort?: { key: string; dir: "asc" | "desc" };
  onOpen?: (row: R) => void;
  empty?: string;
  filterable?: boolean;
  /**
   * Card GV59d4: the rows are the first of `total`, and `load` asks for the rest.
   * A sort or a filter over the first alone would mislead, so either asks for
   * them, as the button under the table does.
   */
  rest?: { total: number; load: () => void } | null;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  // The row a key asked for, focused once it is in the page.
  const wanted = useRef<number | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered =
      q === ""
        ? [...rows]
        : rows.filter((r) => columns.some((c) => String(c.value(r)).toLowerCase().includes(q)));
    if (sort === null) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    if (col === undefined) return filtered;
    const sign = sort.dir === "asc" ? 1 : -1;
    return filtered.sort((a, b) => {
      const x = col.value(a);
      const y = col.value(b);
      const order =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : words.compare(String(x), String(y));
      return sign * order;
    });
  }, [rows, columns, sort, query]);
  const many = shown.length > MANY;
  const virtualizer = useVirtualizer({
    count: many ? shown.length : 0,
    getScrollElement: () => scroll.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    getItemKey: (i) => {
      const r = shown[i];
      return r === undefined ? i : rowKey(r);
    },
  });
  const items = virtualizer.getVirtualItems();
  const visible = many ? items.map((v) => v.index) : shown.map((_, i) => i);
  const padTop = many ? (items[0]?.start ?? 0) : 0;
  const padBottom = many ? Math.max(0, virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0)) : 0;
  // The one row the Tab key reaches: the active one, or the first in view when it is out of the page.
  const stop = visible.includes(active) ? active : (visible[0] ?? 0);
  const rowAt = (i: number) =>
    body.current?.querySelector<HTMLTableRowElement>(`tr[data-index="${i}"]`);
  const focusRow = (i: number) => {
    const next = Math.max(0, Math.min(shown.length - 1, i));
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
  return (
    <div className="datatable" data-testid={testid}>
      {filterable && rows.length > FEW && (
        <div className="datatable-tools">
          <label className="filter">
            <span className="sr-only">Filter {label}</span>
            <input
              type="search"
              placeholder={`Filter ${label}`}
              value={query}
              onChange={(e) => {
                rest?.load();
                setQuery(e.target.value);
                setActive(0);
              }}
              data-testid={testid === undefined ? undefined : `${testid}-filter`}
            />
          </label>
          <span className="muted num" aria-live="polite">
            {rest !== null
              ? `the first ${rows.length} of ${rest.total} rows`
              : shown.length === rows.length
                ? `${rows.length} rows`
                : `${shown.length} of ${rows.length} rows`}
          </span>
        </div>
      )}
      <div className="datatable-scroll" ref={scroll}>
        <table aria-label={label} aria-rowcount={(rest?.total ?? shown.length) + 1}>
          <thead>
            <tr>
              {columns.map((c) => {
                const dir = sort?.key === c.key ? sort.dir : null;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    className={classes({ ...c, mono: false })}
                    aria-sort={dir === null ? "none" : dir === "asc" ? "ascending" : "descending"}
                  >
                    <button
                      type="button"
                      className="sort"
                      onClick={() => {
                        rest?.load();
                        setSort((s) =>
                          s?.key === c.key
                            ? { key: c.key, dir: s.dir === "asc" ? "desc" : "asc" }
                            : { key: c.key, dir: "asc" },
                        );
                      }}
                    >
                      {c.header}
                      <span className="sort-mark" aria-hidden="true">
                        {dir === "asc" ? " \u2191" : dir === "desc" ? " \u2193" : ""}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody ref={body}>
            {padTop > 0 && (
              <tr className="spacer" style={{ height: padTop }}>
                <td colSpan={columns.length} />
              </tr>
            )}
            {shown.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="muted">
                  {rows.length === 0 ? empty : "No row matches the filter."}
                </td>
              </tr>
            ) : (
              visible.map((i) => {
                const r = shown[i];
                if (r === undefined) return null;
                return (
                  <tr
                    key={rowKey(r)}
                    ref={many ? virtualizer.measureElement : undefined}
                    data-index={i}
                    data-key={rowKey(r)}
                    aria-rowindex={i + 2}
                    tabIndex={i === stop ? 0 : -1}
                    className={onOpen === undefined ? undefined : "openable"}
                    onFocus={() => setActive(i)}
                    onClick={onOpen === undefined ? undefined : () => onOpen(r)}
                    onKeyDown={(e) => {
                      const to =
                        e.key === "ArrowDown"
                          ? i + 1
                          : e.key === "ArrowUp"
                            ? i - 1
                            : e.key === "Home"
                              ? 0
                              : e.key === "End"
                                ? shown.length - 1
                                : null;
                      if (to !== null) {
                        e.preventDefault();
                        focusRow(to);
                      } else if (e.key === "Enter" && onOpen !== undefined) {
                        e.preventDefault();
                        onOpen(r);
                      }
                    }}
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={classes(c)}>
                        {c.cell(r)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
            {padBottom > 0 && (
              <tr className="spacer" style={{ height: padBottom }}>
                <td colSpan={columns.length} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {rest !== null && (
        <button
          type="button"
          className="quiet"
          onClick={rest.load}
          data-testid={testid === undefined ? undefined : `${testid}-rest`}
        >
          Show all {rest.total}
        </button>
      )}
    </div>
  );
}

const classes = <R,>(c: Column<R>): string | undefined =>
  [
    c.align === "right" ? "right" : "",
    c.mono === true ? "num" : "",
    c.prose === true ? "prose" : "",
  ]
    .filter(Boolean)
    .join(" ") || undefined;
