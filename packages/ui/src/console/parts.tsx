// The console's page frame and states (card GV24): every page has a header
// that says what it shows, and its routes in a details block at its foot, so
// a figure can be traced without a route's name standing over it. Each panel
// is loading, here, or not, and says why not: the server needs a key, the
// viewer may not see it, this server does not answer it, the request was
// wrong, the server is down, or it failed. Each says what to do next, never a
// blank and never a zero.
import type { ReactNode } from "react";

/** A page: its title, what it shows, its body, and where its numbers come from. */
export function Page({
  title,
  summary,
  about,
  aboutTitle = "Where these figures come from",
  routes = [],
  actions,
  testid,
  children,
}: {
  title: string;
  /** At most two short lines, in the reader's words. */
  summary: ReactNode;
  /** What a reader should know of how the page is made, behind a disclosure at its foot. */
  about?: ReactNode;
  aboutTitle?: string;
  /** The routes the page calls. */
  routes?: readonly string[];
  actions?: ReactNode;
  testid: string;
  children: ReactNode;
}) {
  return (
    <section className="page" data-testid={testid} aria-labelledby={`${testid}-title`}>
      <div className="page-head">
        <div>
          <h1 id={`${testid}-title`}>{title}</h1>
          <p className="page-summary">{summary}</p>
        </div>
        {actions !== undefined && <div className="page-actions">{actions}</div>}
      </div>
      {children}
      {about !== undefined && (
        <details className="page-about">
          <summary>{aboutTitle}</summary>
          <p>{about}</p>
          {routes.length > 0 && (
            <ul className="notes">
              {routes.map((r) => (
                <li key={r}>
                  <code>{r}</code>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </section>
  );
}

/** A panel of a page. */
export function Panel({
  title,
  note,
  wide,
  testid,
  children,
}: {
  title: string;
  note?: ReactNode;
  wide?: boolean;
  testid?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`panel${wide === true ? " wide" : ""}`}
      data-testid={testid}
      aria-label={title}
    >
      <header className="panel-head">
        <h2>{title}</h2>
        {note !== undefined && <p className="panel-note">{note}</p>}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

/** Why a panel has no data: the six are told apart everywhere (card GV24's review, finding 5). */
export type Missing = "key" | "refused" | "unanswered" | "invalid" | "down" | "error";

/** What a panel's data is: loading, here, or a stated reason it is not. */
export type Loaded<T> =
  | { state: "loading" }
  | { state: "ready"; data: T }
  | { state: Missing; message: string; code?: string };

/** Each reason's words: over a panel, and under a figure that is not shown. */
export const MISSING: Record<Missing, { title: string; short: string; next: string }> = {
  key: {
    title: "The server needs a key",
    short: "the server needs a key",
    next: "the key was not accepted, or has ended: reload the page and give a key that is live",
  },
  refused: {
    title: "Not shown to this viewer",
    short: "not shown to this viewer",
    next: "ask the operator of this server",
  },
  unanswered: {
    title: "Not answered on this server",
    short: "not answered on this server",
    next: "ask the operator of this server, who reads it on the machine",
  },
  invalid: {
    title: "The request is not one the server takes",
    short: "the request was refused as written",
    next: "correct what the message names, then ask again",
  },
  down: {
    title: "The server is not answering",
    short: "the server is not answering",
    next: "check that engram serve is running at this address, then press Refresh",
  },
  error: {
    title: "Could not load",
    short: "could not load",
    next: "press Refresh; if it fails again, the server's own output says why",
  },
};

/** The reason a value is not shown, for the line under a figure; "loading" while it is on its way. */
export const missingText = (l: Loaded<unknown>): string =>
  l.state === "ready" ? "" : l.state === "loading" ? "loading" : MISSING[l.state].short;

/** What a page shows while its first answer is on its way; nothing once that failed, since the failure is said. */
export function Waiting({ what, failed = false }: { what: string; failed?: boolean }) {
  if (failed) return null;
  return (
    <p className="panel-state panel-state-loading" role="status" data-testid="state-loading">
      Loading {what}.
    </p>
  );
}

/** A panel's body for each state; `ready` renders the data, `next` words a state's next step for this panel. */
/** Said where a page's figures were counted from the log itself, until the totals of an older log are made. */
export function Preparing({ when }: { when: boolean }) {
  if (!when) return null;
  return (
    <p className="panel-state" role="status" data-testid="totals-preparing">
      An earlier version of Engram wrote this log, and the totals this page is read by are still
      being made. What you see is complete and right; until they are made the page is slower.
    </p>
  );
}

export function Load<T>({
  value,
  what,
  next = {},
  ready,
}: {
  value: Loaded<T>;
  what: string;
  next?: Partial<Record<Missing, string>>;
  ready: (data: T) => ReactNode;
}) {
  if (value.state === "ready") return <>{ready(value.data)}</>;
  if (value.state === "loading") return <Waiting what={what} />;
  const words = MISSING[value.state];
  const fault = value.state === "error" || value.state === "down";
  return (
    <div
      className={`panel-state panel-state-${fault ? "error" : "quiet"}`}
      role={fault ? "alert" : "status"}
      data-testid={`state-${value.state}`}
    >
      <p className="panel-state-title">
        {words.title}: {what}
      </p>
      {/* A server that is down said nothing: the title says it all. */}
      {value.state !== "down" && <p className="panel-state-message">{value.message}</p>}
      <p className="panel-state-next">Next: {next[value.state] ?? words.next}</p>
    </div>
  );
}

/** What a state's label is drawn as: one tint per meaning, the word beside it always. */
export type Tone = "allow" | "deny" | "held" | "ask" | "none";

const TONES: Record<string, Tone> = {
  allow: "allow",
  approved: "allow",
  deny: "deny",
  denied: "deny",
  error: "deny",
  held: "held",
  pending: "held",
  ask: "ask",
  warn: "ask",
};
/** The tone of a decision, a request's state or a severity; anything else is plain. */
export const toneOf = (word: string): Tone => TONES[word] ?? "none";

/** A state as one small label: its word, in its colour. */
export function State({
  tone,
  children,
  testid,
}: {
  tone: Tone;
  children: ReactNode;
  testid?: string;
}) {
  return (
    <span className={`label label-${tone}`} data-testid={testid}>
      {children}
    </span>
  );
}

const VERDICTS: Record<string, { tone: Tone; text: string }> = {
  within: { tone: "allow", text: "within" },
  over: { tone: "deny", text: "over" },
  spans: { tone: "held", text: "cannot say" },
  too_few: { tone: "none", text: "too few guards" },
};

/** A verdict against the service level, its word in its colour; null for a percentile with no limit of its own. */
export function VerdictWord({ verdict }: { verdict: string | null }) {
  const v = verdict === null ? undefined : VERDICTS[verdict];
  if (v === undefined) return <span className="muted">no limit</span>;
  return (
    <span data-verdict={verdict}>
      <State tone={v.tone}>{v.text}</State>
    </span>
  );
}
