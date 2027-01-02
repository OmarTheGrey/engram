// The HTTP server over core (card E8.1, ADR 0027): the route table, the app,
// its OpenAPI document, the listener, and the workspace every surface opens
// (the CLI and the MCP server import it). Verified actors (card E8.12, ADR
// 0042): credentials, API keys and the attestation side table.
// Card GV22: admission control on the served path and the wrong-key limits.
export {
  Admission,
  type AdmissionCounts,
  type AdmissionLimits,
  checkAdmission,
  clientOf,
  DEFAULT_ADMISSION,
  DEFAULT_KEY_LIMITS,
  type KeyLimitOptions,
  KeyLimits,
} from "./admission.ts";
export {
  type AppAuth,
  type AppOptions,
  allowedHosts,
  clientAddress,
  createApp,
  credentialGuard,
  DEFAULT_PORT,
  honoPath,
  LOOPBACK_NAMES,
  loopbackGuard,
  MAX_BODY_BYTES,
  type Principals,
  publicOriginOf,
  serveMetadata,
} from "./app.ts";
export {
  type Attestation,
  type AttestationRow,
  type AuthMethod,
  attestations,
  attested,
  attestingDb,
  backgroundAttestation,
  currentAttestation,
  DELEGATION_HEADER,
  outsideRequest,
  type Surface,
} from "./attest.ts";
export {
  type AudienceDirectory,
  type AuthOutcome,
  audienceDirectory,
  authenticate,
  bindActor,
  type CredentialFlags,
  type Credentials,
  hasCredentialFlags,
  JWT_ALGORITHMS,
  type JwtSetup,
  loadSubjects,
  metadataPath,
  openCredentials,
  openJwks,
  type Principal,
  protectedResourceMetadata,
  resolveAudience,
  SubjectsFile,
  UNRESOLVED_AUDIENCE,
  wwwAuthenticate,
} from "./auth.ts";
export * as contract from "./contract.ts";
// Card GV31: the declared list of noninterference, and what the option does.
export {
  covers,
  DISCLOSURE,
  DISCLOSURES,
  type DisclosedField,
  type Disclosure,
  disclosureCoverage,
  disclosureLines,
  NONINTERFERENCE_LIMITS,
  noninterferenceRefusal,
  noninterferent,
  requestKind,
  type Under,
  type When,
} from "./disclosure.ts";
export {
  afterErasure,
  type EraseOptions,
  type Erasure,
  eraseIngestCache,
  eraseWorkspace,
  ingestCacheOf,
  type OutsideLog,
  shownReport,
  storeIdentity,
} from "./erase.ts";
export {
  adoptionFailureReporter,
  adoptionFailureSpan,
  adoptionRefusedReporter,
  type DecisionExport,
  type DecisionSink,
  EXPORT_JSONL_ENV,
  type ExportConfig,
  exportConfig,
  exportsAnything,
  jsonlSink,
  OTLP_TIMEOUT_MS,
  OTLP_URL_ENV,
  openSinks,
  otlpSink,
  startExport,
} from "./export.ts";
// Card GV32b: the memberships the credential files configure, recorded.
export {
  configuredMemberships,
  GOVERNANCE_REREAD_MS,
  type MembershipWatch,
  REREAD_NOTE,
  type WatchOptions,
  watchMemberships,
} from "./governance.ts";
// Card GV23: the guard's statistics, the operator's surface.
export {
  BudgetFileError,
  GUARD_STATS_BUCKETS_MS,
  GuardStats,
  PERF_BUDGET_PATH,
  percentileBound,
  readGuardBudget,
  SLO_WHAT,
  STATS_NOTES,
  STATS_REFUSAL,
  STATS_STAGES,
  StatsRefusedError,
  sloReport,
  statsAllowed,
} from "./guard-stats.ts";
export {
  createKey,
  HeldActor,
  hashKey,
  isKeyExpired,
  KEY_PREFIX,
  KeyFileError,
  type KeyRecord,
  type KeyStore,
  keyStatus,
  listKeys,
  maskKey,
  openKeyStore,
  parseKey,
  readKeyFile,
  revokeKey,
  verifyKeyHash,
} from "./keys.ts";
export {
  appAuth,
  baseUrl,
  bindRefusal,
  isLoopbackAddress,
  isLoopbackHost,
  type Listening,
  type ListenOptions,
  LOOPBACK_HOSTS,
  listen,
  notLoopbackBound,
  type ServeAuth,
  unnamedProxyNotice,
} from "./listen.ts";
export { LONG_WORK_EVENTS, type LongWork, longWork, type Say } from "./long-work.ts";
export { openApiDocument } from "./openapi.ts";
export * from "./operator-key.ts";
export {
  API_PREFIX,
  CHANGES_NOTHING,
  type Method,
  ROUTE_ACTS,
  ROUTES,
  type Route,
  type RouteContext,
  UNVERIFIED,
  WITHHELD_NOTES,
} from "./routes.ts";
export { signatureCheck } from "./signature.ts";
export { builtUi, UI_CSP, UI_DIST, uiFile, uiResponse } from "./static.ts";
export * from "./workspace.ts";
