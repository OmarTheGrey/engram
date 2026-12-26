// The pages of the frozen products, Twin and Distill (ADR 0072), which the
// console does not carry: only the build their own browser tests run on adds
// them (packages/ui/src/frozen/on.tsx). Kept here, with the words the
// terminal interface's own screens use, so nothing of them is in govern.ts.
import type { ConsolePage } from "./govern.ts";

export const FROZEN_PAGES: readonly ConsolePage[] = [
  {
    id: "procedures",
    hash: "#/procedures",
    title: "Procedures",
    section: "Review",
    summary: "Procedural candidates and their replay records",
    testid: "nav-procedures",
    parameter: true,
  },
  {
    id: "twin",
    hash: "#/twin",
    title: "Twin profile",
    section: "People",
    summary: "Your twin by facet, confirmed apart from guessed",
    testid: "nav-twin",
    parameter: true,
  },
  {
    id: "consent",
    hash: "#/consent",
    title: "Not recorded",
    section: "People",
    summary: "Consent opt-outs of your own person scope",
    testid: "nav-consent",
    keywords: ["consent", "opt-out"],
  },
  {
    id: "ask",
    hash: "#/ask",
    title: "Ask a twin",
    section: "People",
    summary: "A question to a colleague's twin, read as you",
    testid: "nav-ask",
    parameter: true,
  },
];
