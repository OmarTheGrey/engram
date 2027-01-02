// The registry's own copies of other packages' words (card GV59c, src/choices.ts).
import * as core from "@engram/core";
import { GATEWAY_PORT, MODES } from "@engram/gateway";
import { MIN_CHARS, READER_NAMES } from "@engram/ingest";
import { expect, it } from "vitest";
import * as choices from "../src/choices.ts";

it("holds each list the registry offers to its owner's, in its owner's order", () => {
  expect(choices.SCOPE_LEVELS).toEqual(core.ScopeLevel.options);
  expect(choices.PROVENANCE_KINDS).toEqual(core.ProvenanceKind.options);
  expect(choices.FACETS).toEqual(core.FACETS);
  expect(choices.READER_NAMES).toEqual(READER_NAMES);
  expect(choices.INTERVIEW_QUESTIONS).toEqual(core.INTERVIEW.questions.map((q) => q.id));
  expect(choices.GUARD_CANDIDATES_MAX).toBe(core.GUARD_CANDIDATES_MAX);
  expect(choices.GUARD_AUDIENCE_MAX).toBe(core.GUARD_AUDIENCE_MAX);
  expect(choices.MIN_CHARS).toBe(MIN_CHARS);
  expect(choices.GATEWAY_MODES).toEqual(MODES);
  expect(choices.GATEWAY_PORT).toBe(GATEWAY_PORT);
});
