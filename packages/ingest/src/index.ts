// @engram/ingest (card TW21): readers of a person's own agent sessions and
// chat exports, the source cache, and the counts and plan of `engram ingest`;
// card TW22 adds mail, calendars and chat exports, and the redactor of
// third parties' identifiers.
// No policy (core's packages/core/src/ingest.ts decides whose a record is),
// no model, and no pi in its dependency closure (biome.json's override and
// scripts/test/pi-import-rule.test.ts police it).
export * from "./cache.ts";
export * from "./jsonl.ts";
export { mailRecord, ownText } from "./mail.ts";
export * from "./reader.ts";
export { chatgptExport } from "./readers/chatgpt-export.ts";
export { claudeCode, claudeUserText } from "./readers/claude-code.ts";
export { claudeExport } from "./readers/claude-export.ts";
export { codex, codexFragment, drivenByPerson } from "./readers/codex.ts";
export { eml } from "./readers/eml.ts";
export { MAX_REVIEWS_BYTES, readReviews } from "./readers/gh-reviews.ts";
export {
  type GitRead,
  GitSourceError,
  gitRepositoryRefusal,
  gitToolRows,
  isGitRepository,
  readGit,
  repoEmail,
} from "./readers/git.ts";
export { ics } from "./readers/ics.ts";
export { line } from "./readers/line.ts";
export { mbox, mboxMessages } from "./readers/mbox.ts";
export { PI_SESSION_VERSION, pi } from "./readers/pi.ts";
export { signal } from "./readers/signal.ts";
export { slack, slackText } from "./readers/slack.ts";
export { telegram } from "./readers/telegram.ts";
export { whatsapp } from "./readers/whatsapp.ts";
export * from "./redact.ts";
export * from "./sources.ts";
export * from "./stage.ts";
export * from "./zip.ts";
