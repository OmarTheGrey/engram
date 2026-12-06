# OKP An operator key provider and key rotation, so shredding works on every surface

Status: done, merged in #214 (`e6dd9a15`, 2026-12-02); built on branch a3-okp. Paths: `packages/core/src/crypto/rotate.ts`, `packages/core/src/crypto/keys.ts`, `packages/core/src/crypto/digest-key.ts`, `packages/core/test/unit/crypto/rotate.test.ts`, `packages/server/src/operator-key.ts`, `packages/server/src/workspace.ts`, `packages/server/test/operator-key.test.ts`, `packages/pi-extension/src/extension.ts`, `packages/pi-extension/test/operator-key.test.ts`, `packages/pi-package/src/extension.ts`, `packages/cli/src/operator-key.ts`, `packages/cli/src/registry.ts`, `packages/cli/src/doctor.ts`, `packages/cli/src/tui/screens/machine.ts`, `packages/cli/test/operator-key.test.ts`, ADR 0051's amendment for card OKP.

From the closing round of 2026-12-01: card E9.13's findings `docs/log/2026-12-01-e9-13-finding-surfaces.md` and the backlog row "An operator key provider on the surfaces". Lane: core and surfaces. Effort: M. Read AGENTS.md, ADR 0051 with its amendment of 2026-12-01, ADR 0038 (the checkpoint key's custody), card E9.13's code (`packages/core/src/crypto/`, the offboarding path) and card E2.16's digest key (`packages/core/src/crypto/digest-key.ts`) before starting.

Goal: Every surface opened through the shared opener (`openWorkspace`: the CLI, `engram serve`, `engram mcp`, the Claude Code hook) and the pi package can be given the operator key, so a policy with `erasure.mode: shred` runs there; and the operator can rotate that key, so a copy of the key tables taken before a shred stops opening once the old key is destroyed.

Why: Card E9.13 built sealing and shredding in core, the files adapter and the bench, and no surface supplies ADR 0051's `KeyProvider`: a shred policy fails closed at `createPlane` on every surface. ADR 0051's decision 9 makes rotation (`rewrapDataKeys`, then destroying the old operator key) the step that reaches backups, free pages, write-ahead logs and dead tuples, and no command runs it. Card E2.16's digest key is held wrapped under the same provider when one is set, so a rotation must rewrap it too.

Sources: ADR 0051 (decisions 3, 5, 9, and the amendment's item 8); ADR 0038 (decision 7: the operator holds the signing key, core holds none); `docs/log/2026-12-01-e9-13-finding-surfaces.md`; `docs/log/2026-12-01-e9-13-finding-mode-per-plane.md`; backlog rows "An operator key provider on the surfaces" and "The erasure mode per log".

What already exists (checked on main at `fb53c1ca`): `KeyProvider`, `ensureDataKey`, `shredDataKeys` and `rewrapDataKeys` (`packages/core/src/crypto/keys.ts`, table `data_keys`, migration 7); the digest keyring with optional wrapping under a provider (`digest-key.ts`, table `digest_keys`, migration 8; nothing rewraps it); `prepareSealing` and `useSealing` (`sealed.ts`); the opener (`packages/server/src/workspace.ts`) passes no provider; the pi extension (`packages/pi-extension/src/extension.ts`) builds its plane with none; test and bench providers only (`packages/core/test/fakes/key-provider.ts`, `packages/bench/src/residue/keys.ts`).

Steps:

1. Tests first, on temporary folders and in-memory or temporary logs (no test touches a real key file or the real home), each mutation-checked: the key file's format, creation and loading, and the places it is refused (inside the log's folder, inside a repository, readable by others on POSIX, edited); the provider's wraps (two wraps of one key differ; another key id does not open); the opener loading the key only under shred or when the log holds a wrapped key, and failing closed with a reason without it; the pi extension given the same provider; one rotation rewrapping every data key and the digest key in one transaction with an event, after which the old key opens nothing and a rotation under a stale key is refused; doctor naming the provider and its key id, never the key.
2. The provider (`packages/server/src/operator-key.ts`): a key file the operator holds outside the log and the repository, named by `ENGRAM_OPERATOR_KEY` on every surface or a flag of the new commands; AES-256-GCM wraps with a fresh random nonce each.
3. The opener and the pi package pass it to the plane and the digest keyring; the pi extension takes it as an option.
4. The rotation in core (`packages/core/src/crypto/rotate.ts`): every live data key and every wrapped digest key rewrapped under the new key in one transaction, refused when a live key is wrapped under a third key, recorded as an event; a new key is never wrapped under any other key than the one the live keys use.
5. The commands, in the registry with `home: false`, reachable from the palette and the doctor screen: one creates an operator key file, one rotates. AGENTS.md and CLAUDE.md, identically.
6. `engram doctor` reports whether a provider is configured, its key's id and whether the log's keys are wrapped under it.
7. A `change` entry per deliverable, a `decision` per choice below, a `failure` per failure met, and a `finding` for what is left.

Files: packages/core/src/crypto/rotate.ts (new), packages/core/src/crypto/keys.ts, packages/core/src/crypto/digest-key.ts, packages/core/src/dogfood.ts (the rule list), packages/core/src/index.ts, packages/core/test/unit/crypto/, packages/server/src/operator-key.ts (new), packages/server/src/workspace.ts, packages/server/src/index.ts, packages/server/test/, packages/pi-extension/src/extension.ts, packages/pi-extension/test/, packages/pi-package/src/extension.ts, packages/cli/src/operator-key.ts (new), packages/cli/src/registry.ts, packages/cli/src/doctor.ts, packages/cli/src/tui/screens/machine.ts, packages/cli/test/, docs/decisions/0051-crypto-shredded-erasure.md (an amendment), docs/architecture.md, docs/tasks/backlog.md, AGENTS.md, CLAUDE.md, docs/log/

Depends on: card E9.13 merged (#203, #204).

Decision: the key file's format and where it may not live; how the surfaces name it (a variable, a flag, or both); when the opener loads it; the commands' names; what the rotation records and who records it; whether the rotation wraps a digest key held unwrapped; whether a new key may be wrapped under a key other than the live keys' one; what the rotation does to the old key file.

Acceptance: `ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/core --project @engram/server --project @engram/cli --project @engram/pi-extension` (each project run alone), `make test-invariants`, `make lint`, `make lint-docs`

Risks: an operator who loses the key file loses every sealed scope (ADR 0051's consequences), and one who keeps a copy of the old key after a rotation keeps every pre-rotation backup openable; the command prints both. A surface still running with the old key after a rotation fails closed on every key it has not cached.

Must not move: no registered preset, condition, config, cassette, fixture expected output or MANIFEST row; redaction stays the default, and a surface with no key named and no wrapped key in its log opens exactly as before.

Out of scope: refusing a log whose `data_keys` holds a row when the policy is not shred (backlog row "The erasure mode per log"); a passphrase-derived key and a cloud key service (ADR 0051's alternatives); wrapping a digest key that is held unwrapped; signed receipts (card E9.14).
