// The Engram pi package's extension (card PX3): opens the workspace the
// environment names (config.ts) through the opener the engram CLI and server
// use, and loads the Engram extension of packages/pi-extension over it. The
// tools and every gate are that extension's; this file only wires a
// workspace to it, and registers the person's own twin interview command
// (card TW9, ./interview.ts), which writes the person's typed answers as
// theirs through the workspace's plane. With ENGRAM_TWIN_ANSWER=on (card
// TW17), the extension also registers the twin responder's tools, which the
// prompt template /twin-answer (prompts/twin-answer.md) addresses.
// The person's own voice acts are card TW19's (./voice.ts). Under the
// Govern profile (profiles/session.json) or ENGRAM_GUARD, the recall before
// each prompt goes through the guard with a deadline (card GV35).
import { homedir, userInfo } from "node:os";
import { CONFIG_DIR_NAME, type ExtensionAPI, getAgentDir } from "@earendil-works/pi-coding-agent";
import { createEngramExtension, ENGRAM_EVENT, uuidv7 } from "@engram/pi-extension";
import { MEMORY_DB, openWorkspace } from "@engram/server";
import { loadSessionProfiles, packageConfig, protectedPaths, sessionGuard } from "./config.ts";
import { registerFullCheck } from "./full-check.ts";
import { registerInterview } from "./interview.ts";
import { registerVoice } from "./voice.ts";

export default async function engram(pi: ExtensionAPI): Promise<void> {
  const cwd = process.cwd();
  const config = packageConfig(process.env, cwd, userInfo().username);
  const workspace = openWorkspace({
    cwd,
    home: homedir(),
    env: process.env,
    newId: uuidv7,
    requireStore: true,
    // Card GV59d4: a session keeps the log open, so it fills the timeline's tables behind its answers.
    timeline: "behind",
    root: config.root,
    owner: config.owner,
    ...(config.store ? { store: config.store } : {}),
    ...(config.policy ? { policy: config.policy } : {}),
  });
  if (!workspace.store) throw new Error("engram: the workspace opened no store");
  const { target } = workspace;
  // The log and pi's settings are guarded like a store root (card RV5, RV-SRF-3).
  const protect = protectedPaths({
    logPath: target.backend === "sqlite" && target.path !== MEMORY_DB ? target.path : undefined,
    cwd,
    configDir: CONFIG_DIR_NAME,
    agentDir: getAgentDir(),
  });
  const { db } = workspace.open();
  // Card GV35: the guard before each prompt, as the profile and ENGRAM_GUARD say.
  const guard = sessionGuard(config.guard, workspace.policy.id, loadSessionProfiles());
  await createEngramExtension({
    db,
    // Card OKP: the operator key the opener loaded (ENGRAM_OPERATOR_KEY),
    // under shred or for a log holding a wrapped key; the same provider, so
    // the handle the opener sealed with accepts the extension's plane.
    ...(workspace.keyProvider() ? { keyProvider: workspace.keyProvider() } : {}),
    adapter: workspace.store.adapter,
    policy: workspace.policy,
    actor: config.actor,
    storeRoots: [config.root],
    protect,
    protectBelow: [cwd, homedir()],
    ...(config.twinAnswer ? { twinAnswer: true } : {}),
    // Card TW19: the voice tools, only under ENGRAM_VOICE=on.
    ...(config.voice === true ? { voice: true } : {}),
    ...(guard === undefined ? {} : { guard }),
  })(pi);
  // Card TW9: the person's own interview, a command the model cannot call.
  registerInterview(pi, {
    plane: workspace.plane,
    db,
    actor: config.actor,
    mirror: (event) => pi.appendEntry(ENGRAM_EVENT, event),
    now: () => new Date().toISOString(),
    newId: uuidv7,
  });
  // Card TW19: the person's own voice acts, a command the model cannot call.
  registerVoice(pi, {
    plane: workspace.plane,
    db,
    actor: config.actor,
    mirror: (event) => pi.appendEntry(ENGRAM_EVENT, event),
    now: () => new Date().toISOString(),
  });
  // Card GV59d3: every file of the store read again, when the person asks.
  registerFullCheck(pi, {
    workspace,
    actor: config.actor,
    mirror: (event) => pi.appendEntry(ENGRAM_EVENT, event),
    now: () => new Date().toISOString(),
  });
  // Registered after the Engram extension's own handlers, so the log closes last.
  pi.on("session_shutdown", () => workspace.close());
}
