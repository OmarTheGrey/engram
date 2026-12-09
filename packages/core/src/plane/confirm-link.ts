// The link a confirmation leaves in the log (card TW8, ADR 0067), pure: what
// a statement's provenance ref carries, what its reason says, and how one
// event is read back as a confirmation. plane/confirm.ts writes it;
// plane/origins.ts, the twin profile and the export read it. A ref alone is
// no confirmation (the review of card TW8, finding 2): any writer may set a
// ref, so a link needs the reason too, which only Plane.confirm writes.
import { z } from "zod";
import { Id, type MemoryEvent } from "../schema.ts";

/** What a confirmed statement's provenance ref carries: the id of the guess it states. */
export const CONFIRMS_MARK = "#confirms=";

/** The ids a provenance ref names after CONFIRMS_MARK; none when it names none. A claim, not a link. */
export function confirmsOf(ref: string): string[] {
  const at = ref.indexOf(CONFIRMS_MARK);
  if (at < 0) return [];
  const rest = ref.slice(at + CONFIRMS_MARK.length);
  const end = rest.indexOf("#");
  return (end < 0 ? rest : rest.slice(0, end)).split(",").filter((id) => Id.safeParse(id).success);
}

/** How a surface asked the person, as the surface states it: only for the record. */
export const ConfirmAsked = z.enum(["elicitation"]);
export type ConfirmAsked = z.infer<typeof ConfirmAsked>;

/** One confirmation, as its statement's event records it (confirmationIn). */
export const ConfirmLink = z
  .strictObject({
    item_id: z.string(),
    proposal_id: z.string(),
    person: z.string(),
    scope: z.string(),
    seq: z.int().nonnegative(),
    confirmed_at: z.string(),
    delegated: z.boolean(),
    asked: ConfirmAsked.nullable(),
  })
  .meta({
    description:
      "A confirmation (card TW8), read from the statement's own event, which the hash chain digests: the person's statement, the guess it states, who confirmed it and when (the event's seq and time), whether the act was delegated (counted apart) and whether the calling surface says it asked the person through the MCP client.",
  });
export type ConfirmLink = z.infer<typeof ConfirmLink>;

/** What a statement's event reason says, which confirmationIn reads the link by. */
export const statesWords = (proposal: string) =>
  `states the words of the guess ${proposal} as their own`;

/**
 * How a delegated confirmation's reason says so. Card TW62 opened delegated
 * confirmation unless the policy closes it, so the words changed; a log
 * written before it says DELEGATED_WORDS_TW8, which confirmationIn still reads.
 */
export const DELEGATED_WORDS =
  "a delegated act, which the policy's confirmation.delegated leaves open, attested as delegated and counted apart";
/** The words a delegated confirmation's reason carried before card TW62. */
export const DELEGATED_WORDS_TW8 =
  "a delegated act, allowed by the policy's confirmation.delegated: on, attested as delegated and counted apart";
/** How a reason says the calling surface asked the person through the MCP client. */
export const ASKED_WORDS =
  "the calling surface states the MCP client asked the person and the client answered accept";

/**
 * The link a confirmation's statement event records, or undefined when `e` is
 * no such event: an allowed write whose item's provenance ref names a guess
 * (CONFIRMS_MARK) and whose reason, which only Plane.confirm writes, says its
 * actor states that guess's words as their own.
 */
export function confirmationIn(e: MemoryEvent): ConfirmLink | undefined {
  if (e.decision !== "allow" || e.op !== "write" || !e.item) return undefined;
  const [proposal] = confirmsOf(e.item.provenance.ref);
  if (proposal === undefined || !e.reason.includes(`${e.actor} ${statesWords(proposal)}`))
    return undefined;
  return {
    item_id: e.item.id,
    proposal_id: proposal,
    person: e.actor,
    scope: e.item.scope,
    seq: e.seq,
    confirmed_at: e.ts,
    delegated: e.reason.includes(DELEGATED_WORDS) || e.reason.includes(DELEGATED_WORDS_TW8),
    asked: e.reason.includes(ASKED_WORDS) ? "elicitation" : null,
  };
}

/** The clause an export's reason ends with for a confirmed statement (portable.ts): from the link, never the ref alone. */
export const confirmedClause = (confirms: string | undefined): string =>
  confirms === undefined ? "" : `; confirmed by its person from the twin's guess ${confirms}`;
