// Small views the workspace page and the item page share (cards E8.5 and
// E8.11): a labelled pair, and an event's detail with a link to the page of
// the item it names; since card TW4, whose act the event was.

import { actLegend, attestationBadge, attestationFields, itemHref } from "@engram/view";
import type { ReactNode } from "react";
import type { EventAttestation, MemoryEvent } from "./api/index.ts";
import { Id } from "./console/Id.tsx";
import { State, toneOf } from "./console/parts.tsx";
import { Time } from "./console/Time.tsx";
import { eventDetail } from "./detail.ts";

export function Pair({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </>
  );
}

/**
 * Every field of an event. An event naming an item links to that item's
 * page, which shows only what the viewer may see of it.
 */
export function EventDetail({
  event,
  attestation,
  attested = false,
  viewer,
}: {
  event: MemoryEvent;
  /** Whose act it was (card TW4), when the timeline was given attestations. */
  attestation?: EventAttestation;
  /** Whether the timeline was given attestations, so a missing one reads "not loaded". */
  attested?: boolean;
  /** The viewer's id, so an unverified act of its own reads as its own. */
  viewer?: string;
}) {
  return (
    <section className="chosen" data-testid="event-detail">
      <div>
        <h3>Event</h3>
        <dl>
          {eventDetail(event).map(([term, value]) => (
            <Pair key={term} term={term}>
              {term === "time" ? (
                <Time iso={value} stop />
              ) : term === "decision" ? (
                <State tone={toneOf(value)}>{value}</State>
              ) : term === "id" || (term === "item" && event.item_id !== null) ? (
                <Id id={value} />
              ) : term === "policy id" ? (
                <code>{value}</code>
              ) : term === "reason" ? (
                <span data-recorded="">{value}</span>
              ) : (
                value
              )}
            </Pair>
          ))}
        </dl>
        {event.item_id !== null && (
          <p>
            <a href={itemHref(event.item_id)} data-testid="event-item-open">
              The item's page
            </a>
          </p>
        )}
      </div>
      {attested && <WhoseAct attestation={attestation} mine={event.actor === viewer} />}
    </section>
  );
}

/**
 * Whose act an event was (card TW4): the badge, the sentence that explains
 * it, and the attestation's fields as the route gave them to the viewer.
 */
export function WhoseAct({
  attestation,
  mine = false,
}: {
  attestation: EventAttestation | undefined;
  mine?: boolean;
}) {
  const badge = attestationBadge(attestation, mine);
  return (
    <section
      className={`whose-act whose-act-${badge?.kind ?? "none"}`}
      data-testid="whose-act"
      data-kind={badge?.kind ?? "none"}
    >
      <h3>
        Whose act{" "}
        {badge !== null && <span className={`whose whose-${badge.kind}`}>{badge.label}</span>}
      </h3>
      {badge !== null && <p data-testid="whose-act-sentence">{badge.title}</p>}
      <dl>
        {attestationFields(attestation, mine)
          .filter(([term]) => term !== "whose act")
          .map(([term, value]) => (
            <Pair key={term} term={term}>
              {term === "credential" ? <code>{value}</code> : value}
            </Pair>
          ))}
      </dl>
      {actLegend(attestation) !== null && (
        <p className="muted" data-testid="whose-act-legend">
          {actLegend(attestation)}
        </p>
      )}
    </section>
  );
}
