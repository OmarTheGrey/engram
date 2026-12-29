// The inspector v0 (cards E8.5 and E8.6; plan docs/tasks/gate-b-plan.md,
// decision 5): the workspace as one viewer. The viewer picker starts from the
// viewer `engram serve --as` named; the scope lanes are one Plane.read as the
// viewer; the timeline is the events visibleEvents gives the viewer, filtered
// here by scope, op and decision; selecting an event shows its detail, and a
// read the viewer made is explained (Plane.explain) with the filtered counts
// its event records. Another actor's read shows its event and the line that
// only its reader may explain it. Every call goes through the generated
// client (data.ts); the logic of each view is in @engram/view.
//
// The lanes (card E9.4) are grouped into the viewer's
// person scope, its role scopes, the team and org scopes it is a member of,
// and what it reached through a grant; each item lists its grants, and in a
// scope the viewer is a member of, the grants editor adds or removes one
// through Plane.changeGrants. The plane decides; the editor shows the
// decision and its event's rule and reason, and the lanes and timeline are
// read again, so the change's update event appears on the timeline.
//
// The item page (card E8.11): at `#/item/<id>`, opened from a lane's item or
// an event's detail, the item's provenance graph, its version diff and the
// events naming it, from the same read and events. It is loaded lazily, so
// the graph library is fetched only there. The timeline is the event table
// (EventTable.tsx): virtualised, sortable, filtered by type, decision, actor
// and scope.
//
// Who can read this memory (card E2.13): the item page asks the plane who
// can read the item as the viewer (Plane.whoCanReadItem through data.ts).
//
// The approval queue (card E8.8): at `#/queue` (Queue.tsx), the requests the
// viewer may see, each approved or rejected through the plane. On a server
// with credentials the page sends the key it was given (credential.ts), in
// memory only, and the viewer is the key's actor (GET /viewer); a call
// answered 401 shows the key field.
//
// The findings view (card E8.7): at `#/findings` (Findings.tsx), the open lint
// findings the viewer may see, grouped by lint and scope, each resolved
// through the plane by retiring, moving or adding provenance to its item.
// The diff screen (card E8.10): at `#/diff` (ScopeDiff.tsx), one of the
// viewer's scopes at two points of the log, its added, removed and changed
// items as core's scopeDiff gives them.
//
// Whose act it was (card TW4): the timeline carries a badge per event, from
// POST /events/attestations as the viewer, and an event's detail says how its
// actor was verified, so a person's act and an agent's delegated act differ
// at a glance.
//
// The Knowledge screens (card E9.3): at `#/knowledge` (Knowledge.tsx), the
// sources the viewer's items cite, a source's lineage to the items and the
// viewer's reads of them, and the open conflicts, each settled through the plane.
//
// Who was told what (card TW14): at `#/told` (Told.tsx), the viewer's own
// record of each read others made of its items through its grants, one lane
// per reader; an item's page asks who was told that item.
//
// The Govern console (card GV24, docs/design/govern-console.md): every page,
// these earlier ones among them, inside one shell (console/Shell.tsx): a
// sidebar of sections, a header with the workspace, the policy and the viewer,
// breadcrumbs and a command palette (Ctrl+K). Its own pages live under
// `#/govern`: the overview, guard latency, decisions, view as, withheld
// recall, and the event log and chain. They read no lanes, so arriving at one
// records no read; view as records the viewer's read it makes. No page mounts
// before the session is known, so none keeps a 401 from before its key; the
// pages are keyed by the whole viewer, so no figure of one stands under
// another; an address no page takes shows no page and reads nothing; and only
// the workspace and an item's page read the lanes (card GV24's review).
//
// The console is Engram Govern (the lead's words of 2026-12-26). The frozen
// products' pages and parts come only through `#frozen` (frozen/types.ts),
// which is null in the console that ships.

import {
  DIFF_HASH,
  DISCLOSURES_HASH,
  EMPTY_DRAFT,
  type ExplainView,
  FINDINGS_HASH,
  formatMemberships,
  GRANT_CLASSES,
  GRANT_MODES,
  type GrantDraft,
  type GrantOutcome,
  grantFrom,
  grantLabel,
  grantOutcome,
  itemHref,
  KNOWLEDGE_HASH,
  keepSelection,
  type Lane,
  type LaneItem,
  LEVELS,
  laneGroups,
  NO_FILTER,
  parseItemRoute,
  reachText,
  score,
  type TimelineFilter,
  viewerFrom,
} from "@engram/view";
import { lazy, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { FROZEN } from "#frozen";
import type { Actor, EngramClient, Grant, MemoryEvent } from "./api/index.ts";
import { Boundary } from "./console/Boundary.tsx";
import { Id } from "./console/Id.tsx";
import { type Answered, createAnswered, RefreshContext, useAnswered } from "./console/live.ts";
import { pageOfHash } from "./console/pages.ts";
import { Load, type Missing, Panel, State, toneOf, Waiting } from "./console/parts.tsx";
import { Shell } from "./console/Shell.tsx";
import { Timed } from "./console/Time.tsx";
import { type KeyHolder, takeKey } from "./credential.ts";
import { Decisions } from "./Decisions.tsx";
import {
  ApiError,
  changeGrants,
  checkedWords,
  fetchDisclosures,
  fetchExplain,
  fetchSession,
  fetchWhoCanRead,
  type Inspection,
  inspect,
} from "./data.ts";
import { EventTable } from "./EventTable.tsx";
import { Findings } from "./Findings.tsx";
import { failureOf, fetchPolicy } from "./govern-data.ts";
import { Knowledge } from "./Knowledge.tsx";
import { Latency } from "./Latency.tsx";
import { Log } from "./Log.tsx";
import { reasonAndNext } from "./next-step.ts";
import { Overview } from "./Overview.tsx";
import { EventDetail } from "./parts.tsx";
import { Queue } from "./Queue.tsx";
import { ScopeDiffScreen } from "./ScopeDiff.tsx";
import { Told } from "./Told.tsx";
import { ViewAs } from "./ViewAs.tsx";
import { Withheld } from "./Withheld.tsx";

/** Who was told: this build's page. */
const ToldPage = FROZEN?.Told ?? Told;

const ItemPage = lazy(() => import("./ItemPage.tsx"));

type GrantChangeRequest = { add?: Grant[]; remove?: Grant[] };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The queue's page, which @engram/view's routes do not name. */
const QUEUE_HASH = "#/queue";
/** What the grants editor says of an expiry; the plane decides, and a refusal is shown as it answers. */
const EXPIRY_NOTE =
  "A policy may cap an expiry at 365 days after the change; a later one is refused, never shortened.";

/** Why a call of the app's own gave nothing. */
type Failure = { state: Missing; message: string };

export function App({
  client,
  credential,
  answered: given,
}: {
  client: EngramClient;
  credential?: KeyHolder;
  /** When the server last answered, which the page's fetch marks (main.tsx). */
  answered?: Answered;
}) {
  const [answered] = useState(() => given ?? createAnswered());
  const asOf = useAnswered(answered);
  const [viewer, setViewer] = useState<Actor | null>(null);
  // A 401 from the server: it needs the key the page was not given (card E8.8).
  const [needsKey, setNeedsKey] = useState(false);
  const [keyTry, setKeyTry] = useState(0);
  const [hash, setHash] = useState(() => window.location.hash);
  const shown = useRef(hash);
  const [ready, setReady] = useState(false);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Why the session is not known; and why the Workspace's read gave nothing,
  // which is said on the Workspace alone (card GV24's recheck).
  const [failure, setFailure] = useState<Failure | null>(null);
  const [unread, setUnread] = useState<Failure | null>(null);
  // The shell's Refresh: every page's loads depend on it.
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState<TimelineFilter>(NO_FILTER);
  // On a change of viewer the selection stays only if it is a read (another
  // actor's read then shows its event and who may explain it, decision 5) or
  // the new viewer may see it (keepSelection); the filters reset.
  const [selected, setSelected] = useState<MemoryEvent | null>(null);
  const [explain, setExplain] = useState<ExplainView | null>(null);
  // A grant change reads the lanes and the timeline again (card E9.4); its
  // decision stays on screen until the viewer changes.
  const [reload, setReload] = useState(0);
  // Card GV59d3: the next read of the lanes has every file of the store read
  // first, and what that found, until the viewer or the page changes.
  const fullCheck = useRef(false);
  const [checked, setChecked] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<GrantOutcome | null>(null);
  // Card GV24: the shell's header shows the policy and whether the server answers under the option.
  const [policyLabel, setPolicyLabel] = useState<string | null>(null);
  const [noninterference, setNoninterference] = useState(false);
  // Whether the viewer is the key's actor, whom the page cannot change.
  const [byKey, setByKey] = useState(false);
  const page = pageOfHash(hash);
  // An item's page, by the id its address names.
  const itemId = parseItemRoute(hash);
  // The whole viewer: the same id with other scopes is another viewer.
  const viewerKey = JSON.stringify(viewer);

  useEffect(() => {
    const follow = () => {
      // A key pasted into the address of the open page (review finding E8.8-5): taken, and gone from it.
      if (credential !== undefined && takeKey(credential, window)) setKeyTry((n) => n + 1);
      const next = window.location.hash;
      // Another page's figures are of another time. An item's page is the
      // workspace's own, drawn from the same read, so its time stands.
      if (pageOfHash(next)?.id !== pageOfHash(shown.current)?.id) answered.clear();
      shown.current = next;
      setHash(next);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [credential, answered]);

  // The session is asked again with each key, and on Refresh only while it is
  // not known: a server that was down may be up.
  const known = useRef<number | null>(null);
  useEffect(() => {
    void refresh;
    if (known.current === keyTry) return;
    let live = true;
    setReady(false);
    fetchSession(client)
      .then((s) => {
        if (!live) return;
        known.current = keyTry;
        setNeedsKey(false);
        setFailure(null);
        setViewer(s.viewer);
        setByKey(s.credential);
        setNoninterference(s.noninterference);
        setReady(true);
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401 && credential !== undefined)
          setNeedsKey(true);
        else setFailure(failureOf(e));
      });
    return () => {
      live = false;
    };
  }, [client, credential, keyTry, refresh]);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    void refresh;
    fetchPolicy(client)
      .then((p) => live && setPolicyLabel(p.label))
      .catch(() => live && setPolicyLabel("not shown"));
    return () => {
      live = false;
    };
  }, [client, ready, refresh]);

  // A new viewer resets the timeline's filters and clears a grant decision.
  const chooseViewer = (next: Actor) => {
    setOutcome(null);
    setFilter(NO_FILTER);
    // Nothing of the last viewer's stands while the next one's is read.
    setInspection(null);
    setExplain(null);
    setUnread(null);
    setError(null);
    answered.clear();
    setViewer(next);
  };

  // Only the workspace and an item's page show the lanes; no other page reads
  // them, so arriving at one, or at an address no page takes, records no read
  // (cards E8.10, TW10, TW14, TW43 and GV24).
  const lanes = page?.id === "workspace";

  useEffect(() => {
    setUnread(null);
    setError(null);
    if (viewer === null || !lanes) return setInspection(null);
    let live = true;
    // The read is again on every change of viewer, after every grant change and on Refresh.
    void reload;
    void refresh;
    const full = fullCheck.current;
    fullCheck.current = false;
    setChecked(null);
    inspect(client, viewer, full)
      .then((i) => {
        if (!live) return;
        if (full) setChecked(checkedWords(i.read));
        setSelected((s) => keepSelection(s, i.events));
        setInspection(i);
      })
      .catch((e) => {
        if (!live) return;
        setInspection(null);
        setUnread(failureOf(e));
      });
    return () => {
      live = false;
    };
  }, [client, viewer, reload, refresh, lanes]);

  useEffect(() => {
    setExplain(null);
    if (viewer === null || selected === null || selected.op !== "read") return;
    let live = true;
    fetchExplain(client, viewer, selected, inspection?.contents)
      .then((v) => live && setExplain(v))
      .catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, selected, inspection]);

  const pageOf = () => (
    <>
      {lanes && (
        <div className="page">
          {itemId !== null ? (
            <div className="page-head">
              <h1>
                Item <code>{itemId}</code>
              </h1>
              <a href="#/" data-testid="item-back">
                Back to the workspace
              </a>
            </div>
          ) : (
            <div>
              <h1>Workspace</h1>
              <p className="page-summary">
                What you may read now, scope by scope, who else each item is shared with, and what
                happened to it.
              </p>
              <p>
                <button
                  type="button"
                  data-testid="full-check"
                  title="Reads every file of the memory store again, whatever it says of itself. Only for a file changed in a way that does not show; it can take a while on a large store."
                  disabled={viewer === null || inspection === null}
                  onClick={() => {
                    fullCheck.current = true;
                    setInspection(null);
                    setReload((n) => n + 1);
                  }}
                >
                  Check every file
                </button>{" "}
                <span role="status" data-testid="full-check-found">
                  {checked}
                </span>
              </p>
            </div>
          )}
          {error !== null && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {unread !== null && <Load value={unread} what="what you may read" ready={() => null} />}
          {viewer !== null && inspection === null && (
            <Waiting what="what you may read" failed={unread !== null} />
          )}
          {inspection !== null && itemId === null && (
            <>
              <Lanes
                client={client}
                viewer={inspection.viewer}
                lanes={inspection.lanes}
                outcome={outcome}
                onGrant={(itemId, change) => {
                  if (viewer === null) return;
                  changeGrants(client, viewer, itemId, change)
                    .then((r) => {
                      setOutcome(grantOutcome(itemId, r));
                      // The lanes are drawn afresh after a grant change, their forms closed.
                      setInspection(null);
                      setReload((n) => n + 1);
                    })
                    .catch((e) => setError(message(e)));
                }}
              />
              <Panel
                title="Timeline"
                note="The events you may see. Choose one to read it whole; a read of yours is explained."
                wide
              >
                <div className="timeline">
                  <EventTable
                    events={inspection.events}
                    attestations={inspection.attestations}
                    viewer={inspection.viewer.id}
                    filter={filter}
                    onFilter={setFilter}
                    selected={selected}
                    onSelect={setSelected}
                  />
                </div>
                {selected !== null && (
                  <>
                    <EventDetail
                      event={selected}
                      attestation={inspection.attestations.get(selected.id)}
                      attested
                      viewer={inspection.viewer.id}
                    />
                    {explain !== null && <Explain view={explain} />}
                  </>
                )}
              </Panel>
              <details className="page-about">
                <summary>Where these figures come from</summary>
                <p>
                  What you may read now, scope by scope, from one read through the plane (read{" "}
                  <span data-testid="lanes-read">
                    <Id id={inspection.read.event.id} />
                  </span>
                  ) under policy <code data-testid="lanes-policy">{inspection.read.policy}</code>. A
                  read is recorded as yours each time this page loads.
                </p>
              </details>
            </>
          )}
          {inspection !== null && itemId !== null && (
            <Suspense fallback={<p className="empty">Loading the item's page.</p>}>
              <ItemPage
                key={`${inspection.viewer.id} ${itemId}`}
                itemId={itemId}
                inspection={inspection}
                onAsk={(id) => fetchWhoCanRead(client, inspection.viewer, id)}
                onTold={(id) => fetchDisclosures(client, inspection.viewer, id)}
              />
            </Suspense>
          )}
        </div>
      )}
      {/* Card GV24: the Govern console's own pages. */}
      {viewer !== null && page?.id === "overview" && <Overview client={client} viewer={viewer} />}
      {page?.id === "latency" && <Latency client={client} />}
      {viewer !== null && page?.id === "decisions" && <Decisions client={client} viewer={viewer} />}
      {viewer !== null && page?.id === "view-as" && <ViewAs client={client} viewer={viewer} />}
      {page?.id === "withheld" && <Withheld client={client} />}
      {viewer !== null && page?.id === "log" && (
        <Log client={client} viewer={viewer} now={() => new Date().toISOString()} />
      )}
      {viewer !== null && hash === QUEUE_HASH && <Queue client={client} viewer={viewer} />}
      {viewer !== null && hash === DISCLOSURES_HASH && (
        <ToldPage key={viewer.id} client={client} viewer={viewer} />
      )}
      {viewer !== null && FROZEN !== null && (
        <FROZEN.Page client={client} viewer={viewer} hash={hash} />
      )}
      {viewer !== null && hash === FINDINGS_HASH && (
        <Findings key={viewer.id} client={client} viewer={viewer} />
      )}
      {viewer !== null && hash === DIFF_HASH && (
        <ScopeDiffScreen key={viewer.id} client={client} viewer={viewer} />
      )}
      {viewer !== null && hash === KNOWLEDGE_HASH && (
        <Knowledge key={viewer.id} client={client} viewer={viewer} />
      )}
    </>
  );

  return (
    <RefreshContext.Provider value={refresh}>
      <Shell
        hash={hash}
        workspace={window.location.host}
        policy={policyLabel}
        noninterference={noninterference}
        asOf={asOf}
        onRefresh={
          needsKey || page === null
            ? undefined
            : () => {
                answered.clear();
                setRefresh((n) => n + 1);
              }
        }
        viewerSlot={
          ready && (
            <ViewerPicker
              key={viewer?.id ?? ""}
              viewer={viewer}
              byKey={byKey}
              onChange={chooseViewer}
            />
          )
        }
      >
        {needsKey && credential !== undefined && (
          <KeyForm
            onKey={(key) => {
              credential.key = key;
              setKeyTry((n) => n + 1);
            }}
          />
        )}
        {failure !== null && !needsKey && (
          <Load value={failure} what="the session" ready={() => null} />
        )}
        {ready && page === null && (
          <div className="page" data-testid="no-page">
            <h1>No page here</h1>
            <p>
              No page lives at this address, and nothing was read for it. Go to the{" "}
              <a href="#/govern" data-testid="no-page-overview">
                Overview
              </a>
              , pick a page, or open the palette (Ctrl+K).
            </p>
          </div>
        )}
        {ready && page !== null && viewer === null && (
          <p className="panel-state" data-testid="no-viewer">
            Name a viewer in the header to see what it may read and the events it may see.
          </p>
        )}
        {ready && page !== null && (
          <Boundary key={`${page.id} ${viewerKey}`} reset={refresh}>
            {pageOf()}
          </Boundary>
        )}
      </Shell>
    </RefreshContext.Provider>
  );
}

/**
 * The key field (card E8.8): shown when the server answered 401. The key
 * typed goes to the page's memory only, never to storage or the address.
 */
function KeyForm({ onKey }: { onKey: (key: string) => void }) {
  const [key, setKey] = useState("");
  return (
    <form
      className="key"
      data-testid="key-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (key.trim() !== "") onKey(key.trim());
      }}
    >
      <p>
        This server needs a credential: an API key or a token for the actor you view as. The page
        keeps it in memory only, until it is closed or reloaded. Type it here rather than in the
        address: a browser keeps every address it opened in its history.
      </p>
      <label>
        Key
        <input
          type="password"
          autoComplete="off"
          data-testid="key-input"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <button type="submit" className="primary" data-testid="key-apply">
        Use this key
      </button>
    </form>
  );
}

function ViewerPicker({
  viewer,
  byKey,
  onChange,
}: {
  viewer: Actor | null;
  byKey: boolean;
  onChange: (viewer: Actor) => void;
}) {
  const [id, setId] = useState(viewer?.id ?? "");
  const [level, setLevel] = useState<string>(viewer?.level ?? "person");
  const [memberships, setMemberships] = useState(formatMemberships(viewer?.memberships ?? []));
  const [problem, setProblem] = useState<string | null>(null);
  // The server stamps every call with the key's actor, so there is no one else to view as.
  if (byKey && viewer !== null)
    return (
      <span
        className="fact"
        title={`Level ${viewer.level}; member of ${formatMemberships(viewer.memberships)}. The viewer is your key's actor.`}
      >
        <span className="fact-key">viewer</span>{" "}
        <span data-testid="viewer-current">{viewer.id}</span>
      </span>
    );
  return (
    <form
      className="viewer"
      onSubmit={(e) => {
        e.preventDefault();
        const next = viewerFrom(id, level, memberships);
        if (typeof next === "string") return setProblem(next);
        setProblem(null);
        onChange(next);
      }}
    >
      <label>
        Viewer
        <input data-testid="viewer-id" value={id} onChange={(e) => setId(e.target.value)} />
      </label>
      <label>
        Level
        <select data-testid="viewer-level" value={level} onChange={(e) => setLevel(e.target.value)}>
          {LEVELS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <label>
        Member scopes
        <input
          data-testid="viewer-memberships"
          value={memberships}
          onChange={(e) => setMemberships(e.target.value)}
        />
      </label>
      <button type="submit" data-testid="viewer-apply">
        Switch
      </button>
      {viewer !== null && (
        <span className="sr-only" role="status" data-testid="viewer-current">
          viewing as {viewer.id}
        </span>
      )}
      {problem !== null && <span className="error">{problem}</span>}
    </form>
  );
}

function Lanes({
  client,
  viewer,
  lanes,
  outcome,
  onGrant,
}: {
  client: EngramClient;
  viewer: Actor;
  lanes: Lane[];
  outcome: GrantOutcome | null;
  onGrant: (itemId: string, change: GrantChangeRequest) => void;
}) {
  const groups = useMemo(() => laneGroups(lanes), [lanes]);
  return (
    <>
      {groups.map((group) => (
        <section
          className="panel"
          key={group.key}
          data-testid="lane-group"
          data-group={group.key}
          aria-label={group.title}
        >
          <header className="panel-head">
            <h2>{group.title}</h2>
            <p className="panel-note">{group.note}</p>
          </header>
          <div className="panel-body">
            {group.lanes.length === 0 ? (
              <p className="empty" data-testid="lane-group-empty">
                The viewer is a member of no {group.key === "role" ? "role" : "person"} scope.
              </p>
            ) : (
              <div>
                {group.lanes.map((lane) => (
                  <LaneView
                    key={lane.scope}
                    lane={lane}
                    outcome={outcome}
                    onGrant={onGrant}
                    tools={
                      lane.kind === "person" && FROZEN !== null ? (
                        <FROZEN.LaneTools client={client} viewer={viewer} person={lane.scope} />
                      ) : null
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ))}
    </>
  );
}

function LaneView({
  lane,
  outcome,
  onGrant,
  tools,
}: {
  lane: Lane;
  outcome: GrantOutcome | null;
  onGrant: (itemId: string, change: GrantChangeRequest) => void;
  tools: ReactNode;
}) {
  return (
    <div className="lane" data-testid="lane" data-scope={lane.scope} data-kind={lane.kind}>
      <h3>
        {lane.scope} <span className="muted">{lane.member ? "member" : "through a grant"}</span>
        {lane.kind === "person" && !lane.member && FROZEN !== null && (
          <>
            {" "}
            <FROZEN.LaneLink person={lane.scope} />
          </>
        )}
      </h3>
      {tools}
      {lane.items.length === 0 ? (
        <p className="empty">Nothing to read in this scope.</p>
      ) : (
        <div className="datatable">
          <div className="datatable-scroll">
            <table className="lane-table" aria-label={`Items in ${lane.scope}`}>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Class</th>
                  <th scope="col">Status</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Source</th>
                  <th scope="col">Valid</th>
                  <th scope="col" className="right">
                    Rank
                  </th>
                </tr>
              </thead>
              {/* Each item is two rows of one body: its facts, then who else may read it. */}
              {lane.items.map((item) => (
                <tbody key={item.id} data-testid="lane-item" data-id={item.id}>
                  <tr>
                    <td className="prose">
                      {item.content}{" "}
                      <a href={itemHref(item.id)} data-testid="lane-item-open">
                        Open
                      </a>
                    </td>
                    <td>{item.class}</td>
                    <td>
                      <State tone={toneOf(item.status)}>{item.status}</State>
                    </td>
                    <td>{item.owner}</td>
                    <td data-label="source">{item.provenance}</td>
                    <td>
                      <Timed text={item.validity} />
                    </td>
                    <td className="right num" data-label="rank">
                      {item.rank ?? "-"}
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={7}>
                      <Grants
                        item={item}
                        editable={lane.member}
                        outcome={outcome?.itemId === item.id ? outcome : null}
                        onGrant={onGrant}
                      />
                    </td>
                  </tr>
                </tbody>
              ))}
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * An item's grants, and in a scope the viewer is a member of the editor that
 * adds or removes one. Which change is allowed is the plane's decision.
 */
function Grants({
  item,
  editable,
  outcome,
  onGrant,
}: {
  item: LaneItem;
  editable: boolean;
  outcome: GrantOutcome | null;
  onGrant: (itemId: string, change: GrantChangeRequest) => void;
}) {
  return (
    <div className="grants" data-testid="grants">
      <p className="muted">
        Grants
        {item.grantsShown === "yours" && (
          <span data-testid="grants-yours">
            {" "}
            naming you only; its owner {item.owner} sees all of them
          </span>
        )}
      </p>
      {item.grants.length === 0 ? (
        <p className="muted" data-testid="grants-none">
          none: only members of its scope read it
        </p>
      ) : (
        <ul>
          {item.grants.map((g) => (
            <li key={grantLabel(g)} data-testid="grant" data-to={g.to}>
              <Timed text={grantLabel(g)} />{" "}
              {editable && (
                <button
                  type="button"
                  className="quiet small"
                  data-testid="grant-remove"
                  onClick={() => onGrant(item.id, { remove: [g] })}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && <GrantForm onAdd={(g) => onGrant(item.id, { add: [g] })} />}
      {outcome !== null && (
        <p
          data-testid="grant-outcome"
          data-decision={outcome.decision}
          data-event={outcome.eventId}
        >
          <State tone={toneOf(outcome.decision)}>{outcome.decision}</State>{" "}
          <code data-testid="grant-outcome-policy">{outcome.policyId}</code>:{" "}
          <span data-recorded="">{reasonAndNext(outcome.reason).reason}</span>
          {reasonAndNext(outcome.reason).next !== null && (
            <>
              <br />
              <strong data-testid="grant-outcome-next">
                Next step: {reasonAndNext(outcome.reason).next}
              </strong>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function GrantForm({ onAdd }: { onAdd: (grant: Grant) => void }) {
  const [draft, setDraft] = useState<GrantDraft>(EMPTY_DRAFT);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: keyof GrantDraft) => (value: string) => setDraft({ ...draft, [key]: value });
  return (
    <details data-testid="grant-add">
      <summary>Add a grant</summary>
      <form
        className="grant-form"
        onSubmit={(e) => {
          e.preventDefault();
          const grant = grantFrom(draft);
          if (typeof grant === "string") return setProblem(grant);
          setProblem(null);
          onAdd(grant);
        }}
      >
        <label>
          To
          <input
            data-testid="grant-to"
            placeholder="person:sam"
            value={draft.to}
            onChange={(e) => set("to")(e.target.value)}
          />
        </label>
        <label>
          Class
          <select
            data-testid="grant-class"
            value={draft.class}
            onChange={(e) => set("class")(e.target.value)}
          >
            <option value="">none</option>
            {GRANT_CLASSES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Mode
          <select
            data-testid="grant-mode"
            value={draft.mode}
            onChange={(e) => set("mode")(e.target.value)}
          >
            {GRANT_MODES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Expires (UTC)
          <input
            data-testid="grant-expires"
            placeholder="2026-12-01"
            value={draft.expires}
            onChange={(e) => set("expires")(e.target.value)}
          />
        </label>
        <span className="muted" data-testid="grant-cap-note">
          {EXPIRY_NOTE}
        </span>
        <button type="submit" className="primary" data-testid="grant-submit">
          Grant
        </button>
        {problem !== null && (
          <span className="error" data-testid="grant-problem">
            {problem}
          </span>
        )}
      </form>
    </details>
  );
}

function Explain({ view }: { view: ExplainView }) {
  if (view.kind === "not-read") return null;
  if (view.kind === "other")
    return (
      <section className="answer" data-testid="explain">
        <h3>This read, explained</h3>
        <p data-testid="explain-other">{view.line}</p>
      </section>
    );
  const { counts } = view;
  return (
    <section className="answer" data-testid="explain">
      <h3>This read, explained</h3>
      {counts === null ? (
        <p className="muted" data-testid="explain-counts-note">
          {view.countsNote}
        </p>
      ) : (
        <>
          <p>
            Returned {counts.returned} of {counts.candidates} candidates;{" "}
            <strong data-testid="explain-filtered">{counts.filtered}</strong> filtered.
          </p>
          <ul>
            {view.categories.map((c) => (
              <li key={c.key} data-testid="explain-category" data-key={c.key}>
                {c.count} {c.label}
              </li>
            ))}
          </ul>
          <p className="muted" data-testid="explain-reach">
            {reachText(counts.out_of_reach)}
          </p>
        </>
      )}
      <p className="muted" data-testid="explain-content-note">
        An item's text is what the lanes show now, not its text when the read was made; an item not
        in the lanes shows its id only.
      </p>
      <table>
        <thead>
          <tr>
            <th className="right">Rank</th>
            <th>Item (content now)</th>
            <th>Score</th>
            <th>Admitted by</th>
            <th>Grants used</th>
            <th>Validity (UTC)</th>
          </tr>
        </thead>
        <tbody>
          {view.rows.map((r) => (
            <tr key={r.itemId} data-testid="explain-row" data-id={r.itemId}>
              <td className="right num">{r.rank}</td>
              <td>
                {r.content ?? <Id id={r.itemId} />}
                {r.content !== null && (
                  <div className="muted">
                    <Id id={r.itemId} />
                  </div>
                )}
              </td>
              <td>
                {score(r.total)}
                <div className="muted">
                  {r.components.map(([name, value]) => `${name} ${score(value)}`).join(", ")}
                </div>
              </td>
              <td>
                <code>{r.admittedBy}</code>
              </td>
              <td>{r.grantsUsed.length === 0 ? "-" : r.grantsUsed.join(", ")}</td>
              <td>
                <Timed text={r.validity} zoned />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
