// Card TW15's functions for a twin's answer, as the CLI uses them (card
// TW43): `engram twin ask` prints the label and the stamp, and the terminal
// interface's Ask a twin screen injects them into @engram/view's
// twinAskView. The label, the stamp and the trust words are @engram/tag's
// own, built from the route's answer, never composed on a screen. The view
// package imports only the generated client's types, so the screen hands
// them in (the inspector does the same, packages/ui/src/twin-label.ts). It
// sits outside src/tui since it hands the route's answer on whole, which
// the TUI's no-policy guard keeps out of drawing code.
import { TRUST_WORDS, twinEvidenceAnswer, twinName } from "@engram/tag";
import type { TwinLabelling } from "@engram/view";

export const twinLabelling: TwinLabelling = {
  answer: (evidence) =>
    twinEvidenceAnswer(evidence as unknown as Parameters<typeof twinEvidenceAnswer>[0]),
  trustWords: TRUST_WORDS,
  name: (person) => twinName(person),
};
