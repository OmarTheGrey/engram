// A time as a person writes it, in UTC to the minute, with the exact UTC on
// hover, in its `datetime` and its title (card GV24's review). Every page
// draws its times here. Its zone is in the words, unless it stands in a table
// whose column head says UTC and is shown at every width (`zoned`). It is a tab stop, showing the exact
// form on focus, where a page has few; in a table, a list or a control it is
// none, and shows it when the row or the control around it has the focus.
import { exactTime, humanDay, humanTime, timedParts } from "@engram/view";
import { Fragment, type ReactNode } from "react";
import { Id } from "./Id.tsx";

export function Time({
  iso,
  zoned = false,
  stop = false,
}: {
  iso: string;
  /** The column's head says UTC, so the time does not. */
  zoned?: boolean;
  /** A tab stop of its own, for a time that stands alone. */
  stop?: boolean;
}) {
  const exact = exactTime(iso);
  return (
    <time
      className="time"
      dateTime={iso}
      title={exact}
      data-exact={exact}
      tabIndex={stop ? 0 : undefined}
    >
      {humanTime(iso)}
      {zoned ? "" : " UTC"}
    </time>
  );
}

/**
 * A validity window: "since 3 Nov 2026", or "3 Nov 2026 to 31 Dec 2026, 00:00
 * UTC". Its start is a day, with its exact value kept; its end is the full
 * time, since a day alone would read as good through that day.
 */
export function Window({ from, to }: { from: string; to: string | null }) {
  const exact = exactTime(from);
  const start = (
    <time className="time" dateTime={from} title={exact} data-exact={exact}>
      {humanDay(from)}
    </time>
  );
  return to === null ? (
    <>since {start}</>
  ) : (
    <>
      {start} to <Time iso={to} />
    </>
  );
}

/** An id inside a sentence, and no part of a longer name. */
const ID = /(?<![\w/:-])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![\w-])/gi;

/** Words with each id in them drawn as an `Id`: short, whole on hover, in the text and to a screen reader. */
function WithIds({ text }: { text: string }) {
  // split keeps the ids it splits at, at the odd places.
  return text.split(ID).map((part, i) =>
    i % 2 === 1 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence, in order
      <Id key={i} id={part} copy={false} />
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence, in order
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/**
 * One of @engram/view's sentences, or a server's message, with every time in it
 * drawn as a `Time` and every id as an `Id`: the terminal interface and the CLI print the same sentence
 * as it is. A reason the log recorded that the message quotes (`recorded`) is
 * left as recorded. Never for an item's content or a command.
 */
export function Timed({
  text,
  zoned = false,
  recorded,
}: {
  text: string;
  zoned?: boolean;
  recorded?: string | undefined;
}): ReactNode {
  const at = recorded === undefined || recorded === "" ? -1 : text.indexOf(recorded);
  if (recorded !== undefined && at >= 0)
    return (
      <>
        <Timed text={text.slice(0, at)} zoned={zoned} />
        <span data-recorded="">{recorded}</span>
        <Timed text={text.slice(at + recorded.length)} zoned={zoned} />
      </>
    );
  return timedParts(text).map((p, i) => {
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence, in order
    if ("time" in p) return <Time key={i} iso={p.time} zoned={zoned} />;
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence, in order
    return <WithIds key={i} text={p.text} />;
  });
}
