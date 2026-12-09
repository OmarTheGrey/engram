// The twin profile (card TW6): `engram twin profile [--person] [--budget]
// [--at]`, read only. What a person's twin holds about them, as the actor
// may see it: the facts by facet, confirmed apart from guessed, each with its
// kind, validity and the rule that admitted it, then the items of the scope
// that are no fact, by class, and, to the person alone, what the budget left
// out. Opened from the Who can read screen (Home at 120x40 is full) and the
// palette; enter reads, as the actor (a read with a store folder asks first,
// as every read does). Its Interview button opens the twin interview (card
// TW9), which builds the profile from the person's own answers; its Confirm
// a guess button opens `engram twin confirm` (card TW8) on the first of the
// twin's guesses the person's own profile lists, which the form lets them
// change, so a guess becomes their statement by their own act; its Ask
// button (card TW13) opens `engram twin ask` for the person in its field: a
// question to that twin, read as you; its Who was told button (card TW14)
// opens `engram twin disclosures`, your own record of what was told to whom;
// its Ask the person button (card TW16) opens `engram twin ask-person` for
// the same person, to send a question the twin refused to the person
// themselves, and Your questions opens `engram twin asks`, what you asked
// and how each was answered; its Answer an ask button (card TW17) opens
// `engram twin answer`, your twin's prose answer to a colleague's ask, under
// the citation check, labelled and recorded; its Voice button (card TW19)
// opens `engram twin voice`, the person's voice profile, its lock and
// drafting in their voice; card TW18's row opens `engram twin held`, `twin
// delivered`, `twin hold` and its mark and clearing, each in its own form.
// Card TW10's full profile screen (./twin.ts,
// TwinScreen), with its acts, extends it: the router opens that one for
// `twin profile`. Every word about the profile is the
// plane's, grouped by @engram/view's profileView. Card TW40's review (F6): an
// agent's unseen opt-out of every write is a notice at its top. Card TW62:
// so are the acts the person's agent made for them, not yet seen; its
// Notices button opens `engram notices`, and Mark a notice seen opens
// `engram notices seen`.
import type { TwinProfileResponse } from "@engram/sdk";
import {
  consentNotice,
  profileCounts,
  profileGuesses,
  profileView,
  type Standing,
} from "@engram/view";
import { command } from "../../registry.ts";
import { cut, para } from "../layout.ts";
import type { Ctx } from "../screen.ts";
import { answerOf, decisionHead, errorLines, oneLine, RichScreen, type Stop } from "./rich.ts";

const ROUTE = /\/api\/v1\/twin\/profile$/;

/**
 * Card TW18's buttons, each opening its command's own form: the answers held
 * for you, what a person released to you, your review-first marks, a mark,
 * and its clearing. The approval queue releases, edits and declines them.
 */
const HOLD_BUTTONS = [
  ["button:held", "Held answers"],
  ["button:delivered", "Released to you"],
  ["button:hold", "Review-first"],
  ["button:hold-mark", "Mark"],
  ["button:hold-unmark", "Clear a mark"],
] as const;
const HOLD_OPENS: Readonly<Record<string, string>> = {
  "button:held": "twin held list",
  "button:delivered": "twin delivered",
  "button:hold": "twin hold list",
  "button:hold-mark": "twin hold mark",
  "button:hold-unmark": "twin hold unmark",
};

export class ProfileScreen extends RichScreen {
  readonly kind = "profile" as const;
  protected top = 0;

  override title(): string {
    return "Twin profile";
  }

  stops(): Stop[] {
    return [
      { kind: "field", id: "person" },
      { kind: "field", id: "budget" },
      { kind: "field", id: "at" },
      // Card TW9: the interview that builds the profile from your own answers.
      { kind: "button", id: "button:interview", label: "Interview" },
      // Card TW8: a guess of the twin's becomes your statement by your own act.
      { kind: "button", id: "button:confirm", label: "Confirm a guess" },
      // Card TW13: a question to this person's twin, read as you.
      { kind: "button", id: "button:ask", label: "Ask" },
      // Card TW14: your own record of who read your items through a grant or asked your twin.
      { kind: "button", id: "button:told", label: "Who was told" },
      // Card TW16: the question sent to the person, and the questions you sent.
      { kind: "button", id: "button:ask-person", label: "Ask the person" },
      { kind: "button", id: "button:asks", label: "Your questions" },
      // Card TW17: your twin's prose answer to a colleague's ask.
      { kind: "button", id: "button:answer", label: "Answer an ask" },
      // Card TW19: your voice profile, for drafts in your voice.
      { kind: "button", id: "button:voice", label: "Voice" },
      // Card TW62: the acts your agent made for you, and the mark that you saw one.
      { kind: "button", id: "button:notices", label: "Notices" },
      { kind: "button", id: "button:notice-seen", label: "Mark a notice seen" },
      // Card TW18: your twin's answers held for you, your marks, and what was released to you.
      ...HOLD_BUTTONS.map(([id, label]) => ({ kind: "button", id, label }) as Stop),
      ...this.advancedStops(),
      ...(this.result === undefined ? [] : [{ kind: "list", id: "result" } as Stop]),
    ];
  }

  protected async ask(ctx: Ctx, argv?: readonly string[]): Promise<void> {
    this.top = 0;
    if ((await this.run(ctx, argv)) !== undefined) this.focusOn("result");
  }

  /** Which of the guesses Confirm a guess opens on: g picks the next (card TW8's review, finding 9). */
  private guessAt = 0;

  /** The twin's guesses the reader's own profile lists, with their words (@engram/view's profileGuesses). */
  private guesses(): ReturnType<typeof profileGuesses> {
    const a = this.answer();
    return a === undefined ? [] : profileGuesses(profileView(a.profile));
  }

  /** The guess Confirm a guess opens on, or undefined when the profile lists none. */
  private chosenGuess(): ReturnType<typeof profileGuesses>[number] | undefined {
    const all = this.guesses();
    return all.length === 0 ? undefined : all[this.guessAt % all.length];
  }

  /** The route's answer, when the last run returned one. */
  answer(): TwinProfileResponse | undefined {
    return answerOf<TwinProfileResponse>(this.result, ROUTE);
  }

  protected async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    switch (name) {
      case "submit":
      case "accept":
        if (stop?.id === "button:interview") {
          const spec = command("twin interview");
          if (spec !== undefined) ctx.openCommand(spec, {});
          return true;
        }
        if (stop?.id === "button:confirm") {
          const spec = command("twin confirm");
          const guess = this.chosenGuess();
          if (spec !== undefined)
            ctx.openCommand(spec, {}, guess === undefined ? [] : [guess.itemId]);
          return true;
        }
        if (stop?.id === "button:ask-person") {
          const spec = command("twin ask-person");
          const person = this.form.get("person");
          if (spec !== undefined)
            ctx.openCommand(spec, {}, typeof person === "string" && person !== "" ? [person] : []);
          return true;
        }
        if (stop?.id === "button:asks") {
          const spec = command("twin asks");
          if (spec !== undefined) ctx.openCommand(spec, {});
          return true;
        }
        if (stop?.id === "button:ask") {
          const spec = command("twin ask");
          const person = this.form.get("person");
          if (spec !== undefined)
            ctx.openCommand(spec, {}, typeof person === "string" && person !== "" ? [person] : []);
          return true;
        }
        if (stop?.id === "button:voice") {
          const spec = command("twin voice");
          if (spec !== undefined) ctx.openCommand(spec, {});
          return true;
        }
        if (stop?.id === "button:told") {
          const spec = command("twin disclosures");
          if (spec !== undefined) ctx.openCommand(spec, {});
          return true;
        }
        if (stop?.id === "button:answer") {
          const spec = command("twin answer");
          if (spec !== undefined) ctx.openCommand(spec, {});
          return true;
        }
        if (stop?.id === "button:notices" || stop?.id === "button:notice-seen") {
          const spec = command(stop.id === "button:notices" ? "notices list" : "notices seen");
          if (spec !== undefined) ctx.openCommand(spec, {});
          return true;
        }
        if (stop !== undefined && HOLD_OPENS[stop.id] !== undefined) {
          const spec = command(HOLD_OPENS[stop.id] as string);
          if (spec !== undefined) ctx.openCommand(spec, {});
          return true;
        }
        if (stop?.id === "advanced") {
          this.advancedOpen = !this.advancedOpen;
          return true;
        }
        if (stop?.id === "result" && name === "accept") return true;
        if (this.result !== undefined && !this.edited && this.staleAs(ctx) === undefined) {
          ctx.say("read already: change the person, the budget or the time, or r reads again");
          return true;
        }
        await this.ask(ctx);
        return true;
      case "toggle":
        if (
          stop?.id === "button:interview" ||
          stop?.id === "button:confirm" ||
          stop?.id === "button:ask" ||
          stop?.id === "button:told" ||
          stop?.id === "button:ask-person" ||
          stop?.id === "button:asks" ||
          stop?.id === "button:answer" ||
          stop?.id === "button:notices" ||
          stop?.id === "button:notice-seen" ||
          (stop !== undefined && HOLD_OPENS[stop.id] !== undefined)
        )
          return this.onKey("accept", ctx, stop);
        if (stop?.id === "advanced") this.advancedOpen = !this.advancedOpen;
        return stop?.id === "advanced";
      case "next-guess":
        if (this.guesses().length > 0) this.guessAt = (this.guessAt + 1) % this.guesses().length;
        else ctx.say("no guess of the twin's on this profile: read your own profile first");
        return true;
      case "rerun":
        if (this.result !== undefined) await this.ask(ctx, this.rerunLine(ctx));
        return true;
      case "up":
      case "down":
        if (stop?.id === "result") this.top = Math.max(0, this.top + (name === "up" ? -1 : 1));
        else this.focus = Math.max(0, this.focus + (name === "up" ? -1 : 1));
        return true;
      case "page-up":
      case "page-down":
        if (stop?.id === "result")
          this.top = Math.max(
            0,
            this.top + (name === "page-up" ? -1 : 1) * Math.max(1, ctx.rows - 10),
          );
        return true;
    }
    return false;
  }

  /** The guess Confirm a guess opens on, its words beside its id, and how to pick another. */
  private guessLine(width: number): string[] {
    const g = this.chosenGuess();
    if (g === undefined) return [];
    const n = this.guesses().length;
    return [
      cut(
        `   guess ${(this.guessAt % n) + 1} of ${n}: ${oneLine(g.label)}: ${oneLine(g.words)} (${g.itemId})${n > 1 ? "; g picks the next" : ""}`,
        width,
      ),
    ];
  }

  protected ownHints(): string {
    return "J json  enter read  tab person, budget or time  up down scroll";
  }

  /** The fields and the buttons above the answer (card TW10's screen draws its own answer below them). */
  protected headLines(ctx: Ctx, width: number): string[] {
    return [
      ...this.errorHead(ctx, width),
      this.fieldRow(ctx, "person", width, 12, "empty for you"),
      this.fieldRow(ctx, "budget", width, 12, "characters; empty for 8000"),
      this.fieldRow(ctx, "at", width, 12, "validity at; empty for now"),
      // One row for both buttons (card TW13's review): the result keeps every line it had.
      cut(
        ` ${this.button(ctx, "button:interview", "Interview")}  build it from your answers   ${this.button(ctx, "button:ask", "Ask")}  question this twin, as you`,
        width,
      ),
      // Card TW14 shares this row; card TW16 adds the row below.
      cut(
        ` ${this.button(ctx, "button:confirm", "Confirm a guess")}  state a guess as your own   ${this.button(ctx, "button:told", "Who was told")}  your record of who was told what`,
        width,
      ),
      // Card TW16: the question sent to the person, and the questions you sent.
      cut(
        ` ${this.button(ctx, "button:ask-person", "Ask the person")}  send what the twin refused to the person   ${this.button(ctx, "button:asks", "Your questions")}  what you asked, and the answers`,
        width,
      ),
      // Card TW17: your twin's prose answer to a colleague's ask.
      cut(
        ` ${this.button(ctx, "button:answer", "Answer an ask")}  your twin answers a colleague's ask in prose, checked, labelled and recorded`,
        width,
      ),
      // Card TW19: the voice profile, its lock, and drafting in your voice.
      cut(
        ` ${this.button(ctx, "button:voice", "Voice")}  how you write: drafts in your voice, labelled, and its lock`,
        width,
      ),
      // Card TW62: the acts your agent made for you under your delegated authority.
      cut(
        ` ${this.button(ctx, "button:notices", "Notices")}  what your agent did for you   ${this.button(ctx, "button:notice-seen", "Mark a notice seen")}  you saw it`,
        width,
      ),
      // Card TW18: hold your twin's answers for you before they leave.
      cut(
        ` ${HOLD_BUTTONS.map(([id, label]) => this.button(ctx, id, label)).join(" ")}  held for you first`,
        width,
      ),
      ...this.guessLine(width),
      ...this.advancedLines(ctx, width),
    ];
  }

  protected body(ctx: Ctx, width: number, height: number): string[] {
    const t = ctx.theme;
    const out = this.headLines(ctx, width);
    const r = this.result;
    if (r === undefined || this.edited) {
      if (r === undefined)
        out.push(
          "",
          ...para(
            "Enter reads what a person's twin holds about them, as you: the facts by facet, confirmed apart from the twin's guesses, and the rest of the scope by class. A colleague's profile shows only what was granted to you.",
            width,
          ),
        );
      return out;
    }
    const a = this.answer();
    if (a === undefined) {
      out.push("", decisionHead(t, this.command_, r), "", ...errorLines(r, width));
      return out;
    }
    const v = profileView(a.profile);
    // Card TW40's review, F6: an agent's unseen opt-out of every write heads
    // the person's own profile; the consent screen marks it seen.
    const notice = consentNotice({ notices: a.consent_notices ?? 0 });
    if (notice !== null)
      out.push("", ...para(t.status("warn", `${notice} (engram consent)`), width));
    // Card TW62: the acts the person's agent made for them, not yet seen.
    const acts = a.notices ?? 0;
    if (acts > 0)
      out.push(
        "",
        ...para(
          t.status(
            "warn",
            `Your agent made ${acts === 1 ? "an act" : `${acts} acts`} for you under your delegated authority that you have not seen${(a.notices_seen_by_agent ?? 0) > 0 ? ` (${a.notices_seen_by_agent} seen by your agent)` : ""} (engram notices).`,
          ),
          width,
        ),
      );
    const lines: string[] = [
      cut(` ${oneLine(v.heading)}, read ${oneLine(a.profile.read_id)}`, width),
      cut(` ${profileCounts(v)}`, width),
      cut(` ${oneLine(v.budget)}`, width),
    ];
    const mark = (st: Standing) =>
      st === "confirmed"
        ? t.status("ok", st)
        : st === "external"
          ? t.status("deny", st)
          : t.status("ask", st);
    for (const s of v.sections) {
      lines.push("", cut(` ${t.bold(s.facet)}`, width));
      for (const row of s.rows)
        lines.push(
          cut(
            `   ${row.standing === null ? "" : mark(row.standing)}  ${oneLine(row.label)}: ${oneLine(row.value)}`,
            width,
          ),
          cut(
            `     ${row.kind}${row.scope === null ? "" : `, in ${row.scope}`}, ${row.validity}, ${oneLine(row.policy_id ?? "")}, ${row.itemId}`,
            width,
          ),
          // Card TW7's review fix pass: the twin's guesses a correction ended.
          ...(row.corrects === undefined ? [] : [cut(`     ${oneLine(row.corrects)}`, width)]),
          // Card TW8: the guess a confirmation states as the person's own.
          ...(row.confirms === undefined ? [] : [cut(`     ${oneLine(row.confirms)}`, width)]),
        );
    }
    if (v.empty.length > 0)
      lines.push("", ...para(`nothing under ${v.empty.join(", ")}`, width, " "));
    const group = (
      title: string,
      rows: typeof v.notes,
      extra: (r: (typeof v.notes)[number]) => string,
    ) => {
      if (rows.length === 0) return;
      lines.push("", cut(` ${t.bold(title)}`, width));
      for (const row of rows)
        lines.push(
          cut(`   ${row.label}  ${oneLine(row.value)}`, width),
          cut(`     ${row.kind}, ${row.validity}, ${extra(row)}${row.itemId}`, width),
          // Card TW7: what accepting a waiting fact would do to its slot.
          ...(row.proposal === undefined ? [] : [cut(`     ${oneLine(row.proposal)}`, width)]),
        );
    };
    group("notes, no facet", v.notes, (r) => `${oneLine(r.problem ?? "")}, `);
    group("waiting for you: your own candidates, not yet accepted", v.waiting, () => "");
    const listed = (title: string, rows: typeof v.leftOut) => {
      if (rows.length === 0) return;
      lines.push("", cut(` ${t.bold(title)}`, width));
      for (const l of rows) lines.push(cut(`   ${l.itemId}: ${oneLine(l.reason)}`, width));
    };
    listed("left out by the budget, shown to you only", v.leftOut);
    listed("owned by someone else, shown to you only", v.notOwned);
    const room = Math.max(1, height - out.length - 1);
    this.top = Math.min(this.top, Math.max(0, lines.length - room));
    out.push("", ...lines.slice(this.top, this.top + room));
    return out;
  }
}
