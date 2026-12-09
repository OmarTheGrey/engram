// The memory and audit screens by registry entry (card E8.15c): the router
// opens one of these for its command, else the generated form (./form.ts).
// Each is the same registry entry, the same argument vector and the same
// `run`; only the layout and the result's drawing are the screen's own.
import type { CommandSpec, Values } from "../../registry.ts";
import type { Ctx, Screen } from "../screen.ts";
import { ConsentScreen } from "./consent.ts";
import { EventsScreen, PolicyScreen } from "./events.ts";
import { GrantsScreen } from "./grants.ts";
import { InterviewScreen } from "./interview.ts";
import { ItemScreen } from "./item.ts";
import { ExplainScreen, ReadScreen } from "./read.ts";
import { ReviewScreen } from "./review.ts";
import { TwinAnswerScreen } from "./twin-answer.ts";
import { TwinAskScreen } from "./twin-ask.ts";
import { VoiceScreen } from "./voice.ts";
import { SupersedeScreen, WhoScreen } from "./who.ts";
import { WhyNotScreen } from "./why-not.ts";
import { WithholdScreen } from "./withhold.ts";
import { PromoteScreen, WriteScreen } from "./write.ts";

type Make = (spec: CommandSpec, ctx: Ctx, values: Values, positionals: readonly string[]) => Screen;

const SCREENS: Readonly<Record<string, Make>> = {
  read: (s, c, v, p) => new ReadScreen(s, c, v, p),
  "read --item": (s, c, v, p) => new ItemScreen(s, c, v, p),
  explain: (s, c, v, p) => new ExplainScreen(s, c, v, p),
  write: (s, c, v, p) => new WriteScreen(s, c, v, p),
  promote: (s, c, v, p) => new PromoteScreen(s, c, v, p),
  grants: (s, c, v, p) => new GrantsScreen(s, c, v, p),
  events: (s, c, v, p) => new EventsScreen(s, c, v, p),
  policy: (s, c, v, p) => new PolicyScreen(s, c, v, p),
  "who-can-read": (s, c, v, p) => new WhoScreen(s, c, v, p),
  supersede: (s, c, v, p) => new SupersedeScreen(s, c, v, p),
  "explain --absent": (s, c, v, p) => new WhyNotScreen(s, c, v, p),
  // Card E8.8: the approval queue; approve and reject also have their generated forms.
  "review list": (s, c, v, p) => new ReviewScreen(s, c, v, p),
  // Card TW6's twin profile is card TW10's profile screen now, in ./surfaces.ts.
  // Card TW9: the twin interview, one question at a time.
  "twin interview": (s, c, v, p) => new InterviewScreen(s, c, v, p),
  // Card TW40: what is not recorded; declare and withdraw also have their generated forms.
  "consent list": (s, c, v, p) => new ConsentScreen(s, c, v, p),
  // Card TW11: what is held back; withhold, release, pause and resume also have their generated forms.
  "withhold list": (s, c, v, p) => new WithholdScreen(s, c, v, p),
  // Card TW19's review: your voice, its lock, notices and a draft's style gaps.
  "twin voice": (s, c, v, p) => new VoiceScreen(s, c, v, p),
  // Card TW43: ask a twin, the colleague's side; ask-person and asks keep their generated forms.
  "twin ask": (s, c, v, p) => new TwinAskScreen(s, c, v, p),
  // Card TW17's review: answer an ask as your twin, with a picker of the asks waiting.
  "twin answer": (s, c, v, p) => new TwinAnswerScreen(s, c, v, p),
};

/** The commands with a screen of their own here. */
export const MEMORY_SCREENS: readonly string[] = Object.keys(SCREENS);

/** The screen for a registry command, if this part has one. */
export function memoryScreen(
  spec: CommandSpec,
  ctx: Ctx,
  values: Values = {},
  positionals: readonly string[] = [],
): Screen | undefined {
  return SCREENS[spec.name]?.(spec, ctx, values, positionals);
}
