// @engram/gateway (card GV36; ADR XXXX): the OpenAI-shaped endpoint that
// guards each question as its caller before a model is asked. A process of
// its own over the server's opener and app; packages/server neither imports
// nor mounts it, and no pi package is in its dependency closure.
export * from "./app.ts";
export * from "./errors.ts";
export * from "./guard.ts";
export * from "./main.ts";
export * from "./meta.ts";
export * from "./probe.ts";
export {
  audienceOf,
  type ChatRequest,
  forwarded,
  HEADERS,
  MAX_REQUEST_BYTES,
  MODES,
  type Mode,
  readRequest,
} from "./route.ts";
export * from "./stream.ts";
export {
  evidenceOf,
  type FilterReport,
  MAX_SENTENCE,
  type ReplyFilter,
  sentenceEnd,
  strictFilter,
} from "./strict.ts";
export * from "./upstream.ts";
