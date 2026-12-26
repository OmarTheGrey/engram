// Who was told what (card TW14), at `#/told`: the viewer's own record of
// every read someone else made of their items through a grant they gave, as
// core gives it (data.ts): one lane per reader, the most recent first, each
// holding every item that reader was given, when, under which grant and
// whether that grant still holds, and how the reader was verified; then every
// read in time order. On an item's page, the panel "Who was told this" asks
// for that item's record alone. Nothing here decides: the plane answers
// anyone but the owner nothing, and shows of a read only what its rule names,
// never the read's reason, counts, other items or the reader's question. An
// entry that is no read belongs to a frozen product and is only counted here.
import {
  admittedText,
  type DisclosureLane,
  disclosureBadge,
  disclosureLanes,
  grantNowText,
  itemHref,
  readerText,
  toldText,
} from "@engram/view";
import { useEffect, useMemo, useState } from "react";
import type { Actor, DisclosureRecord, EngramClient } from "./api/index.ts";
import { Id } from "./console/Id.tsx";
import { useClearOnRefresh, useRefresh } from "./console/live.ts";
import { Page, Panel, State, Waiting } from "./console/parts.tsx";
import { Time, Timed } from "./console/Time.tsx";
import { fetchDisclosures } from "./data.ts";

type Entry = DisclosureRecord["entries"][number];
type ToldOne = Entry["items"][number];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const headline = (e: Entry) => `${readerText(e)} read ${e.items.length} of your items`;

/** What an entry that is no read says of itself: how many there are, and where they are listed. */
const others = (n: number) =>
  `${plural(n, "more entry", "more entries")} of this record ${n === 1 ? "is" : "are"} not a read; the command line lists ${n === 1 ? "it" : "them"}.`;

/** How a reader was verified, as card TW4's badge shows it on the timeline. */
export function Verified({ entry }: { entry: Entry }) {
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
export function GrantNow({ item }: { item: ToldOne }) {
  if (item.grant_now === null) return null;
  return (
    <span data-testid="told-grant-now" data-now={item.grant_now}>
      <State tone={item.grant_now === "held" ? "held" : "none"}>{grantNowText(item)}</State>
    </span>
  );
}

/** One item a reader was told: a link to its page, what it said, and how it reached the reader. */
export function ToldItem({ item, at, times }: { item: ToldOne; at?: string; times?: number }) {
  return (
    <li className="told-item" data-testid="told-item" data-id={item.item_id}>
      <Id id={item.item_id} href={itemHref(item.item_id)} linkTestid="told-item-open" />{" "}
      <span className="told-content">{toldText(item.content)}</span>
      <div className="muted told-how">
        v{item.version}, <Timed text={admittedText(item)} /> <GrantNow item={item} />
        {times !== undefined && at !== undefined && (
          <>
            {" "}
            · {times === 1 ? "told " : `told ${times} times, last `}
            <Time iso={at} />
          </>
        )}
      </div>
    </li>
  );
}

/** One reader's lane: who, how verified, how often, and every item of yours they were told. */
function ReaderLane({ lane }: { lane: DisclosureLane }) {
  const [latest] = lane.entries;
  return (
    <div className="told-lane" data-testid="told-lane" data-reader={lane.reader}>
      <h3>
        {lane.reader} {latest !== undefined && <Verified entry={latest} />}
      </h3>
      {lane.grants.length > 0 && (
        <p className="muted told-grants" data-testid="told-lane-grants">
          {lane.grants.map((to) => `grant to ${to}`).join(", ")}
        </p>
      )}
      <p className="muted" data-testid="told-lane-counts">
        {plural(lane.reads, "read")},{" "}
        {lane.first !== lane.last && (
          <>
            <Time iso={lane.first} /> to{" "}
          </>
        )}
        <Time iso={lane.last} />
      </p>
      <ul className="told-items">
        {lane.told.map((t) => (
          <ToldItem key={t.item.item_id} item={t.item} at={t.at} times={t.times} />
        ))}
      </ul>
      {lane.stillShared && (
        <p className="muted told-revoke">
          To stop this, remove the grant on the item's page; what was told stays told.
        </p>
      )}
    </div>
  );
}

/** Every read in time order, the latest first. */
function ToldTimeline({ entries }: { entries: readonly Entry[] }) {
  const latest = [...entries].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return (
    <div className="datatable-scroll">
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
            <tr key={e.read_id} data-testid="told-row" data-kind={e.kind}>
              <td>
                <Time iso={e.at} />
              </td>
              <td>{e.reader}</td>
              <td>
                <Verified entry={e} />
              </td>
              <td>{headline(e)}</td>
              <td>
                <ul className="told-items">
                  {e.items.map((i) => (
                    <ToldItem key={i.item_id} item={i} />
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The page: the readers' lanes, then the time line. */
export function Told({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [record, setRecord] = useState<DisclosureRecord | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = useRefresh();
  useClearOnRefresh(setProblem);
  useEffect(() => {
    let live = true;
    void refresh;
    fetchDisclosures(client, viewer)
      .then((r) => live && setRecord(r))
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, refresh]);
  const reads = useMemo(() => record?.entries.filter((e) => e.kind === "read") ?? [], [record]);
  const lanes = useMemo(() => disclosureLanes({ entries: reads }), [reads]);
  const told = useMemo(
    () => new Set(reads.flatMap((e) => e.items.map((i) => i.item_id))).size,
    [reads],
  );
  const rest = (record?.entries.length ?? 0) - reads.length;
  return (
    <Page
      title="Who was told"
      summary="Every read someone else made of your memories through a grant you gave them."
      about="Each read with who, how they were verified, when, what they were told and under which grant. Reads by members of a scope you share are not shown, and no reader's question is ever recorded."
      aboutTitle="What is listed, and what is not"
      testid="told"
    >
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {record === null && <Waiting what="the record" failed={problem !== null} />}
      {record?.answered === false && (
        <p className="empty" data-testid="told-refused">
          This record is shown to its owner alone, a person in their own scope.
        </p>
      )}
      {record?.answered === true && reads.length > 0 && (
        <p data-testid="told-summary">
          {plural(reads.length, "read")} by {plural(lanes.length, "reader")}, {plural(told, "item")}{" "}
          of yours told, still shared with{" "}
          {plural(lanes.filter((l) => l.stillShared).length, "reader")}.
        </p>
      )}
      {record?.answered === true && reads.length === 0 && (
        <p className="empty" data-testid="told-empty">
          No one read your items through a grant. Reads by members of a shared scope are not listed.
        </p>
      )}
      {rest > 0 && (
        <p className="muted" data-testid="told-others">
          {others(rest)}
        </p>
      )}
      {lanes.length > 0 && (
        <Panel title="By reader" note="The most recent first.">
          <div className="sides">
            {lanes.map((lane) => (
              <ReaderLane key={lane.reader} lane={lane} />
            ))}
          </div>
        </Panel>
      )}
      {reads.length > 0 && (
        <Panel title="Every read" note="The latest first.">
          <ToldTimeline entries={reads} />
        </Panel>
      )}
    </Page>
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
  const reads = record?.entries.filter((e) => e.kind === "read") ?? [];
  const rest = (record?.entries.length ?? 0) - reads.length;
  return (
    <Panel title="Who was told this" note="Through a grant you gave." testid="told-panel">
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
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {record !== null && (
        <div
          className="answer"
          data-testid="told-panel-answer"
          data-answered={String(record.answered)}
        >
          {reads.length === 0 ? (
            <p className="muted" data-testid="told-panel-nothing">
              {record.answered
                ? "No one read this item through a grant. Reads by members of a shared scope are not listed."
                : "Shown to the item's owner alone."}
            </p>
          ) : (
            <ul>
              {reads.map((e) => (
                <li key={e.read_id} data-testid="told-panel-row" data-reader={e.reader}>
                  <Time iso={e.at} />: {headline(e)} <Verified entry={e} />
                  {e.items.map((i) => (
                    <div key={i.item_id} className="muted">
                      <Timed text={admittedText(i)} /> <GrantNow item={i} />
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {rest > 0 && (
            <p className="muted" data-testid="told-panel-others">
              {others(rest)}
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}
