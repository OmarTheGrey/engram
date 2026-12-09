// Who was told what (card TW14; ADR 0063, decision 10): at `#/told`, the
// viewer's own record of what was told to whom, as core gives it (POST
// /twin/disclosures, data.ts): one lane per reader, the most recent first,
// each holding every item of the viewer's that reader was given, when, under
// which grant and whether that grant still holds, and how the reader was
// verified (card TW4's badge); then every read and ask in time order. On an
// item's page, the panel "Who was told this" asks for that item's record
// alone. Nothing here decides: the plane answers anyone but the owner
// nothing, and shows of a read only what its rule names (visible.ts,
// readShownToOwner), never the read's reason, counts, other items or the
// reader's question. The lanes and the words are @engram/view's
// (disclosures.ts), which `engram twin disclosures` prints too.

import {
  admittedText,
  DISCLOSURE_EMPTY,
  DISCLOSURE_NOTE,
  type DisclosureLane,
  disclosureBadge,
  disclosureLanes,
  entryHeadline,
  grantNowText,
  inferenceParts,
  itemHref,
  toldText,
} from "@engram/view";
import { useEffect, useMemo, useState } from "react";
import type { Actor, DisclosureRecord, EngramClient } from "./api/index.ts";
import { fetchDisclosures } from "./data.ts";

type Entry = DisclosureRecord["entries"][number];
type Told = Entry["items"][number];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** A time in the viewer's words: the date and the minute, UTC. */
const when = (at: string) => at.replace("T", " ").replace(/:\d\d(\.\d+)?Z$/, " UTC");

/** How a reader was verified, as card TW4's badge shows it on the timeline. */
function Verified({ entry }: { entry: Entry }) {
  const badge = disclosureBadge(entry);
  return (
    <span
      className={`whose whose-${badge.kind}`}
      title={badge.title}
      data-testid="told-verified"
      data-kind={badge.kind}
    >
      {badge.label}
    </span>
  );
}

/** Whether the grant that admitted an item holds now: a chip in its own colour. */
function GrantNow({ item }: { item: Told }) {
  if (item.grant_now === null) return null;
  return (
    <span
      className={`told-now told-now-${item.grant_now}`}
      data-testid="told-grant-now"
      data-now={item.grant_now}
    >
      {grantNowText(item)}
    </span>
  );
}

/** One item a reader was told: a link to its page, what it said, and how it reached the reader. */
function ToldItem({ item, at, times }: { item: Told; at?: string; times?: number }) {
  return (
    <li className="told-item" data-testid="told-item" data-id={item.item_id}>
      <a href={itemHref(item.item_id)} data-testid="told-item-open">
        <code>{item.item_id.slice(-12)}</code>
      </a>{" "}
      <span className="told-content">{toldText(item.content)}</span>
      <div className="muted told-how">
        v{item.version}, {admittedText(item)} <GrantNow item={item} />
        {times !== undefined && at !== undefined && (
          <> · {times === 1 ? `told ${when(at)}` : `told ${times} times, last ${when(at)}`}</>
        )}
      </div>
    </li>
  );
}

/** One reader's lane: who, how verified, how often, and every item of yours they were told. */
function ReaderLane({ lane }: { lane: DisclosureLane }) {
  const [latest] = lane.entries;
  return (
    <div className="lane told-lane" data-testid="told-lane" data-reader={lane.reader}>
      <h3>
        {lane.reader} {latest !== undefined && <Verified entry={latest} />}
      </h3>
      {lane.grants.length > 0 && (
        <p className="muted told-grants" data-testid="told-lane-grants">
          {lane.grants.map((to) => `grant to ${to}`).join(", ")}
        </p>
      )}
      <p className="muted" data-testid="told-lane-counts">
        {[
          lane.reads > 0 ? plural(lane.reads, "read") : null,
          lane.asks > 0
            ? `${plural(lane.asks, "ask")} of your twin${lane.refused > 0 ? `, ${lane.refused} refused` : ""}`
            : null,
          lane.answers > 0 ? `${plural(lane.answers, "answer")} your twin gave` : null,
        ]
          .filter((x) => x !== null)
          .join(" · ")}
        {lane.first === lane.last
          ? ` · ${when(lane.last)}`
          : ` · ${when(lane.first)} to ${when(lane.last)}`}
      </p>
      {lane.told.length === 0 ? (
        <p className="muted" data-testid="told-lane-nothing">
          Told nothing of yours.
        </p>
      ) : (
        <ul className="told-items">
          {lane.told.map((t) => (
            <ToldItem key={t.item.item_id} item={t.item} at={t.at} times={t.times} />
          ))}
        </ul>
      )}
      {lane.stillShared && (
        <p className="muted told-revoke">
          To stop this, remove the grant on the item's page; what was told stays told.
        </p>
      )}
    </div>
  );
}

/**
 * What a twin's answer said (card TW17): its text as plain text, label first.
 * A React text node, so the prose is escaped and never markup (the backlog's
 * row "Rendered twin prose is not HTML-escaped").
 */
function SaidText({ entry }: { entry: Entry }) {
  if (entry.answer === undefined) return null;
  return (
    <figure className="told-said" data-testid="told-said" data-path={entry.answer.path}>
      <figcaption className="muted">
        {entry.answer.path === "answer"
          ? `prose by ${entry.answer.model ?? "a model"}, recorded as ${entry.answer.item_id}`
          : `the one refusal, recorded as ${entry.answer.item_id}`}
      </figcaption>
      <pre>
        {inferenceParts(entry.answer.text).map((p, i) =>
          p.inference ? (
            // A sentence no evidence item supports, highlighted (card TW17's review).
            // biome-ignore lint/suspicious/noArrayIndexKey: the runs of one fixed text, in order
            <mark key={i} className="told-inference" title="no item of the evidence supports this">
              {p.text}
            </mark>
          ) : (
            p.text
          ),
        )}
      </pre>
    </figure>
  );
}

/** Every read, ask and answer in time order, the latest first (exported for its test). */
export function ToldTimeline({ entries }: { entries: readonly Entry[] }) {
  const latest = [...entries].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return (
    <table className="told-table" data-testid="told-timeline">
      <thead>
        <tr>
          <th>When</th>
          <th>Who</th>
          <th>How verified</th>
          <th>What</th>
          <th>Items and grants</th>
        </tr>
      </thead>
      <tbody>
        {latest.map((e) => (
          <tr
            key={`${e.kind}:${e.read_id}:${e.answer?.item_id ?? ""}`}
            data-testid="told-row"
            data-kind={e.kind}
            data-outcome={e.outcome}
          >
            <td>{when(e.at)}</td>
            <td>{e.reader}</td>
            <td>
              <Verified entry={e} />
            </td>
            <td>
              {entryHeadline(e)}
              <SaidText entry={e} />
            </td>
            <td>
              {e.items.length === 0 ? (
                <span className="muted">nothing</span>
              ) : (
                <ul className="told-items">
                  {e.items.map((i) => (
                    <ToldItem key={i.item_id} item={i} />
                  ))}
                </ul>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The page: the record's line, its note, the readers' lanes and the time line. */
export function Disclosures({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [record, setRecord] = useState<DisclosureRecord | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetchDisclosures(client, viewer)
      .then((r) => live && setRecord(r))
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer]);
  const lanes = useMemo(() => (record === null ? [] : disclosureLanes(record)), [record]);
  const told = useMemo(
    () => new Set(record?.entries.flatMap((e) => e.items.map((i) => i.item_id)) ?? []).size,
    [record],
  );
  return (
    <main className="told" data-testid="told">
      <section>
        <h2>Who was told what</h2>
        <p className="muted">{DISCLOSURE_NOTE}</p>
        {problem !== null && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        {record !== null && (
          <p data-testid="told-reason" data-answered={String(record.answered)}>
            {record.reason}
          </p>
        )}
        {record?.answered === true && (
          <p className="told-summary" data-testid="told-summary">
            <strong>{plural(lanes.length, "reader")}</strong> ·{" "}
            <strong>{plural(told, "item")}</strong> of yours told · still shared with{" "}
            {plural(lanes.filter((l) => l.stillShared).length, "reader")}
          </p>
        )}
      </section>
      {record?.answered === true && record.entries.length === 0 && (
        <p className="empty" data-testid="told-empty">
          {DISCLOSURE_EMPTY}
        </p>
      )}
      {lanes.length > 0 && (
        <section className="told-lanes">
          <h3>By reader</h3>
          <div className="lane-row">
            {lanes.map((lane) => (
              <ReaderLane key={lane.reader} lane={lane} />
            ))}
          </div>
        </section>
      )}
      {record !== null && record.entries.length > 0 && (
        <section>
          <h3>Every read, ask and answer</h3>
          <ToldTimeline entries={record.entries} />
        </section>
      )}
    </main>
  );
}

/** The item page's panel (card TW14): who was told this item, asked of the plane for its owner. */
export function ToldPanel({
  itemId,
  onTold,
}: {
  itemId: string;
  onTold: (itemId: string) => Promise<DisclosureRecord>;
}) {
  const [record, setRecord] = useState<DisclosureRecord | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <section className="who-can-read told-panel" data-testid="told-panel">
      <h3>Who was told this</h3>
      <button
        type="button"
        data-testid="told-panel-ask"
        onClick={() =>
          onTold(itemId)
            .then((r) => {
              setProblem(null);
              setRecord(r);
            })
            .catch((e) => setProblem(message(e)))
        }
      >
        Show who was told
      </button>
      {problem !== null && <span className="error">{problem}</span>}
      {record !== null && (
        <div data-testid="told-panel-answer" data-answered={String(record.answered)}>
          {!record.answered || record.entries.length === 0 ? (
            <p className="muted" data-testid="told-panel-nothing">
              {record.answered
                ? "No one read this item through a grant or was given it by your twin. Reads by members of a shared scope are not listed."
                : record.reason}
            </p>
          ) : (
            <ul>
              {record.entries.map((e) => (
                <li
                  key={`${e.kind}:${e.read_id}:${e.answer?.item_id ?? ""}`}
                  data-testid="told-panel-row"
                  data-reader={e.reader}
                >
                  {when(e.at)}: {entryHeadline(e)} <Verified entry={e} />
                  {e.items.map((i) => (
                    <div key={i.item_id} className="muted">
                      {admittedText(i)} <GrantNow item={i} />
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
