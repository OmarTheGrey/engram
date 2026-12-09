// The voice tools of the Engram pi extension (card TW19, ADR 0070), behind
// the option `voice`, absent by default, so the extension's default tool list
// (and every registered condition's session) is unchanged. Three tools:
//
// - twin_voice_learn: the session's model composed a voice profile from
//   samples of the person's own mail that the person handed it in this
//   session; the tool checks each sample is a span of the person's own
//   messages on the session's branch (so a sample the model wrote itself is
//   refused before the plane is called), then writes the profile through the
//   voice path as the agent (source model): core checks it and holds it as a
//   candidate in the person scope, refused while the voice is locked. The
//   person makes it theirs through card TW8's confirmation.
// - twin_voice_draft: the drafting prompt in the person's voice, built by
//   core from the voice it checks again; the model drafts from it alone.
// - twin_voice_label: the draft labelled with card TW15's label and stamped,
//   with the stylometry's mark against the person's samples.
//
// The plane calls no model, and neither do these tools: the session's model
// learns and drafts (AGENTS.md rule 4). Every event the plane appends is
// mirrored as an engram.event entry, as the memory tools' are. A voice call
// is not one of the replayable calls of card PX2 (its write is a keyed write,
// not a Plane.write), so its events are mirrored and not replayed.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  type Actor,
  normaliseText,
  type Plane,
  type PlaneDeps,
  readVoice,
  voiceDraftPrompt,
  voiceStyleMark,
  writeVoice,
} from "@engram/core";
import { TwinAnswerError, twinDraftAnswer } from "@engram/tag";
import { Type } from "typebox";

export const TWIN_VOICE_LEARN = {
  name: "twin_voice_learn",
  label: "Twin voice learn",
  description:
    "Submit the voice profile you composed from samples of the user's own work mail that the user gave you in this conversation (5 to 40, each with an id; exemplars quote one sample verbatim and cite its id). Engram checks it and keeps it as your guess until the user confirms it.",
  parameters: Type.Object({
    voice: Type.Object({
      greetings: Type.Optional(
        Type.Object({
          team: Type.Optional(Type.String()),
          contact: Type.Optional(Type.String()),
          other: Type.Optional(Type.String()),
        }),
      ),
      sign_off: Type.Optional(Type.String()),
      length: Type.Optional(
        Type.Union([Type.Literal("short"), Type.Literal("medium"), Type.Literal("long")]),
      ),
      formality: Type.Optional(
        Type.Union([Type.Literal("casual"), Type.Literal("neutral"), Type.Literal("formal")]),
      ),
      habits: Type.Optional(Type.Array(Type.String())),
      avoid: Type.Optional(Type.Array(Type.String())),
      exemplars: Type.Optional(
        Type.Array(Type.Object({ text: Type.String(), sample: Type.String() })),
      ),
    }),
    samples: Type.Array(Type.Object({ id: Type.String(), text: Type.String() })),
  }),
} as const;

export const TWIN_VOICE_DRAFT = {
  name: "twin_voice_draft",
  label: "Twin voice draft",
  description:
    "The drafting prompt in the user's voice for one work email or message: instructions and the voice, thread and intent blocks. Write the draft from these alone, calling no tool, then label it with twin_voice_label.",
  parameters: Type.Object({
    intent: Type.String({ description: "what the draft is to say" }),
    thread: Type.Optional(Type.String({ description: "the thread it answers: data" })),
    audience: Type.Optional(
      Type.Union([Type.Literal("team"), Type.Literal("contact"), Type.Literal("other")]),
    ),
  }),
} as const;

export const TWIN_VOICE_LABEL = {
  name: "twin_voice_label",
  label: "Twin voice label",
  description:
    "Label a draft you wrote in the user's voice before showing it: the AI label first and a stamp, with a style mark against the user's samples. Show the user the labelled text; never an unlabelled draft.",
  parameters: Type.Object({
    draft: Type.String(),
    audience: Type.String({ description: "who it goes to: a principal id" }),
  }),
} as const;

/** The user's own words on the session's branch: the text of each user message. */
function userWords(entries: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const e of entries) {
    const entry = e as { type?: string; message?: { role?: string; content?: unknown } };
    if (entry.type !== "message" || entry.message?.role !== "user") continue;
    const c = entry.message.content;
    if (typeof c === "string") out.push(c);
    else if (Array.isArray(c))
      for (const part of c as { type?: string; text?: string }[])
        if (part.type === "text" && typeof part.text === "string") out.push(part.text);
  }
  return out;
}

/** What the voice tools need of the extension. */
export interface VoiceToolsContext {
  deps: PlaneDeps;
  plane: Plane;
  /** The person the session acts for. */
  actor: Actor;
  /** The agent: the same principal, source model. */
  agent: Actor;
  now: () => string;
  /** Runs a plane call and mirrors the events it appended. */
  planeCall<T>(run: () => Promise<T>): Promise<T>;
  /** The model's provider/id, for the stamp. */
  modelOf(ctx: { model?: { provider: string; id: string } | undefined }): string | undefined;
  /** Registers a tool as the extension's own (its schema copied). */
  own<T extends { name: string; parameters: object }>(tool: T): T;
}

const done = (text: string, details: Record<string, unknown>, isError = false) => ({
  content: [{ type: "text" as const, text }],
  details,
  isError,
});

/** Registers the three voice tools on `pi`. */
export function registerVoiceTools(pi: ExtensionAPI, v: VoiceToolsContext): void {
  pi.registerTool({
    ...v.own(TWIN_VOICE_LEARN),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const said = userWords(ctx.sessionManager.getBranch()).map(normaliseText);
      const unsaid = params.samples
        .filter((s) => !said.some((w) => w.includes(normaliseText(s.text))))
        .map((s) => s.id);
      if (unsaid.length > 0)
        return done(
          `engram: twin_voice_learn: samples ${unsaid.join(", ")} are not the user's own words in this conversation; use only mail the user gave you, copied exactly, and nothing was written`,
          { refused: "samples_not_given", samples: unsaid },
          true,
        );
      const at = v.now();
      const w = await v.planeCall(() =>
        writeVoice(v.deps, v.agent, { voice: params.voice, samples: params.samples }, at),
      );
      const details = {
        outcome: w.outcome,
        item_id: w.item?.id ?? null,
        status: w.item?.status ?? null,
        event_id: w.event?.id ?? null,
        policy_id: w.event?.policy_id ?? null,
        problems: w.problems,
        left_out: w.left_out,
        masked: w.masked,
      };
      if (w.event?.decision === "deny")
        return done(
          `engram: ${w.event.reason} (${w.event.policy_id})${w.problems.length === 0 ? "" : `; fix: ${w.problems.map((p) => p.why).join("; ")}`}`,
          details,
          true,
        );
      return done(
        `engram: ${w.message}. It is your guess about the user's voice, a candidate, until the user confirms it or writes their own.`,
        details,
      );
    },
  });

  pi.registerTool({
    ...v.own(TWIN_VOICE_DRAFT),
    async execute(_toolCallId, params) {
      const at = v.now();
      const read = await v.planeCall(() => readVoice(v.plane, v.agent, at));
      if (read.voice === null)
        return done(
          "engram: no voice of the user's passes its check: learn one first from samples the user gives you",
          { read_id: read.read_id, voice_item_id: null },
          true,
        );
      const prompt = voiceDraftPrompt({
        person: v.actor.id,
        voice: read.voice.item,
        thread: params.thread ?? "",
        intent: params.intent,
        ...(params.audience === undefined ? {} : { audience: params.audience }),
      });
      return done(
        `<engram:draft-instructions>\n${prompt.system}\n</engram:draft-instructions>\n${prompt.user}`,
        { read_id: read.read_id, voice_item_id: read.voice.item_id, standing: read.voice.standing },
      );
    },
  });

  pi.registerTool({
    ...v.own(TWIN_VOICE_LABEL),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const at = v.now();
      const read = await v.planeCall(() => readVoice(v.plane, v.agent, at));
      const voice = read.voice;
      try {
        const answer = twinDraftAnswer({
          person: v.actor.id,
          audience: params.audience,
          body: params.draft,
          read_id: read.read_id,
          cited_item_ids: voice === null ? [] : [voice.item_id],
          model: v.modelOf(ctx) ?? "unknown/unknown",
        });
        const style = voiceStyleMark(voice?.voice ?? null, answer.body);
        return done(answer.text, {
          stamp: { ...answer.stamp, style },
          voice_item_id: voice?.item_id ?? null,
        });
      } catch (e) {
        if (e instanceof TwinAnswerError) return done(`engram: ${e.message}`, {}, true);
        throw e;
      }
    },
  });
}
