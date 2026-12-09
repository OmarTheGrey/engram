// Card TW15's functions for a twin's answer, as the inspector injects them
// into @engram/view's twinAskView (card TW43): the label, the stamp and the
// trust words are @engram/tag's own, built from the route's answer, never
// composed on a screen. The view package imports only the generated client's
// types, so the inspector hands them in.
import { TRUST_WORDS, twinEvidenceAnswer, twinName } from "@engram/tag";
import type { TwinLabelling } from "@engram/view";

export const twinLabelling: TwinLabelling = {
  answer: (evidence) =>
    twinEvidenceAnswer(evidence as unknown as Parameters<typeof twinEvidenceAnswer>[0]),
  trustWords: TRUST_WORDS,
  name: (person) => twinName(person),
};
