// Ask a twin, the colleague's side (card TW43; ADR 0063, decisions 6 to 9):
// `engram twin ask <person> <question> [--at]`, its own screen. Enter or
// ctrl+s runs the plain command, shown in the command line row before it
// runs; the answer is drawn from what POST /twin/ask returned to it, laid
// out by @engram/view's twinAskView with card TW15's label first (built by
// TW15's own functions, ../../twin-label.ts, from that same answer), then each
// cited item with how far it is to be trusted, the membership or grant and
// the rule that admitted it, then the stamp. The one refusal is drawn the
// same whatever its reason. Ask the person opens `engram twin ask-person`
// with the person and the question filled in (card TW16), asked about
// before it runs; Your questions opens `engram twin asks`. Prose is drawn
// only from a responder's answer the route carries for this read (card
// TW17's seam, twinProseOf), under its own label. Every string from the log
// passes `safe` (no control sequence, no bidirectional control) before it
// reaches the terminal. Nothing here decides.
import type { TwinAskRequest, TwinAskResponse } from "@engram/sdk";
import {
  type ProsePart,
  TWIN_ASK_NOTE,
  type TwinAskView,
  type TwinLabelling,
  twinAskView,
} from "@engram/view";
import { command } from "../../registry.ts";
import { twinLabelling } from "../../twin-label.ts";
import { cut, para } from "../layout.ts";
import type { Ctx } from "../screen.ts";
import type { Theme } from "../theme.ts";
import {
  answerOf,
  decisionHead,
  errorLines,
  oneLine,
  RichScreen,
  requestOf,
  type Stop,
} from "./rich.ts";

const ROUTE = /\/api\/v1\/twin\/ask$/;

/** Prose as the terminal draws it: each citation of an evidence row as `[n]`, its row's number (card TW43's fix pass, 6). */
const proseText = (parts: readonly ProsePart[]) =>
  parts.map((p) => ("cite" in p ? `[${p.rank}]` : oneLine(p.text))).join("");

/**
 * A twin's answer as the screen draws it: the label first, then a
 * responder's prose under its own label with its citations as `[n]` and the
 * key from each number to its item, the disclosure, each evidence row
 * numbered by its rank, or the one refusal and the offer to ask the person,
 * then the stamp. Every string from the log goes through oneLine (safe).
 */
export function twinAskLines(t: Theme, v: TwinAskView, width: number): string[] {
  const lines: string[] = [
    ...para(t.bold(oneLine(v.label)), width),
    cut(` ${oneLine(v.heading)}`, width),
  ];
  if (v.prose !== null) {
    const cited = v.prose.parts.flatMap((p) => ("cite" in p ? [p] : []));
    const keys = [...new Map(cited.map((c) => [c.cite, c.rank])).entries()];
    lines.push(
      "",
      ...para(t.bold(oneLine(v.prose.label)), width, "   "),
      ...para(proseText(v.prose.parts), width, "   "),
      ...keys.map(([id, rank]) => cut(`     [${rank}] ${oneLine(id)}`, width)),
    );
  }
  if (v.disclosure !== null) lines.push(...para(oneLine(v.disclosure), width, "   "));
  for (const r of v.rows)
    lines.push(
      "",
      ...para(
        `${r.rank}. ${r.fact === null ? "" : `${oneLine(r.fact)}: `}${oneLine(r.content)}`,
        width,
        "   ",
      ),
      cut(`      ${oneLine(r.trust)}, ${oneLine(r.trustWords)}`, width),
      cut(
        `      ${r.kind}, ${r.class}, in ${oneLine(r.scope)}, v${r.version}, ${oneLine(r.validity)}`,
        width,
      ),
      cut(`      ${oneLine(r.admitted)}, rule ${oneLine(r.policy_id)}`, width),
      cut(`      ${oneLine(r.itemId)}`, width),
    );
  if (v.refusal !== null)
    lines.push(
      "",
      ...para(oneLine(v.refusal), width, "   "),
      "",
      ...para(
        `[ Ask the person ] sends this question to ${oneLine(v.askPerson?.person ?? v.person)} themselves, to answer, grant or decline: tab to it, then enter.`,
        width,
        "   ",
      ),
    );
  lines.push("", ...para(t.dim(oneLine(v.stamp)), width));
  return lines;
}

export class TwinAskScreen extends RichScreen {
  readonly kind = "twin-ask" as const;
  protected top = 0;
  /** Card TW15's functions (../../twin-label.ts); a test may hand in others. */
  labelling: TwinLabelling = twinLabelling;

  override title(): string {
    return "Ask a twin";
  }

  stops(): Stop[] {
    return [
      { kind: "field", id: "pos:person" },
      { kind: "field", id: "pos:question" },
      { kind: "field", id: "at" },
      { kind: "button", id: "button:ask", label: "Ask" },
      // Card TW16: the question sent to the person, and the questions you sent.
      { kind: "button", id: "button:ask-person", label: "Ask the person" },
      { kind: "button", id: "button:asks", label: "Your questions" },
      ...this.advancedStops(),
      ...(this.view() === undefined ? [] : [{ kind: "list", id: "result" } as Stop]),
    ];
  }

  /** The route's answer, when the last run returned one. */
  answer(): TwinAskResponse | undefined {
    return answerOf<TwinAskResponse>(this.result, ROUTE);
  }

  /** The answer laid out, or why it is not shown (its label is missing or not its own); undefined with no answer. */
  private laidOut(): { view: TwinAskView } | { why: string } | undefined {
    const a = this.answer();
    if (a === undefined) return undefined;
    const question = requestOf<TwinAskRequest>(this.result, ROUTE)?.question ?? "";
    try {
      return { view: twinAskView(a, this.labelling, question) };
    } catch (e) {
      return { why: e instanceof Error ? e.message : String(e) };
    }
  }

  /** The answer laid out, or undefined when there is none or it is not shown. */
  view(): TwinAskView | undefined {
    const l = this.laidOut();
    return l !== undefined && "view" in l ? l.view : undefined;
  }

  private async ask(ctx: Ctx, argv?: readonly string[]): Promise<void> {
    this.top = 0;
    if ((await this.run(ctx, argv)) !== undefined && this.view() !== undefined)
      this.focusOn("result");
  }

  /** The person and question Ask the person sends: the refused answer's, else the form's. */
  private askPersonArgs(): string[] {
    const offer = this.view()?.askPerson;
    if (offer !== undefined && offer !== null) return [offer.person, offer.question];
    const person = this.form.get("pos:person");
    const question = this.form.get("pos:question");
    return [person, question].filter((v): v is string => typeof v === "string" && v !== "");
  }

  protected async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    switch (name) {
      case "submit":
      case "accept":
        if (stop?.id === "button:ask-person") {
          const spec = command("twin ask-person");
          if (spec !== undefined) ctx.openCommand(spec, {}, this.askPersonArgs());
          return true;
        }
        if (stop?.id === "button:asks") {
          const spec = command("twin asks");
          if (spec !== undefined) ctx.openCommand(spec, {});
          return true;
        }
        if (stop?.id === "advanced") {
          this.advancedOpen = !this.advancedOpen;
          return true;
        }
        if (stop?.id === "result" && name === "accept") return true;
        await this.ask(ctx);
        return true;
      case "toggle":
        if (
          stop?.id === "button:ask" ||
          stop?.id === "button:ask-person" ||
          stop?.id === "button:asks"
        )
          return this.onKey("accept", ctx, stop);
        if (stop?.id === "advanced") this.advancedOpen = !this.advancedOpen;
        return stop?.id === "advanced";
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

  protected ownHints(): string {
    return "enter ask  tab person, question, time or a button  up down scroll  v plain  J json";
  }

  protected body(ctx: Ctx, width: number, height: number): string[] {
    const out = [
      ...this.errorHead(ctx, width),
      this.fieldRow(ctx, "pos:person", width, 14, "whose twin: person:<id>"),
      this.fieldRow(ctx, "pos:question", width, 14, "matched by its words; never recorded"),
      this.fieldRow(ctx, "at", width, 14, "validity at; empty for now"),
      cut(
        ` ${this.button(ctx, "button:ask", "Ask")}  question this twin, as you   ${this.button(ctx, "button:ask-person", "Ask the person")}  send the question to them   ${this.button(ctx, "button:asks", "Your questions")}  what you asked`,
        width,
      ),
      ...this.advancedLines(ctx, width),
    ];
    const r = this.result;
    if (r === undefined || this.edited) {
      if (r === undefined) out.push("", ...para(TWIN_ASK_NOTE, width));
      return out;
    }
    const l = this.laidOut();
    if (l === undefined) {
      out.push("", decisionHead(ctx.theme, this.command_, r), "", ...errorLines(r, width));
      return out;
    }
    if ("why" in l) {
      // Card TW43's fix pass, finding 4: why no answer is drawn, as the inspector says it.
      out.push(
        "",
        ...para(ctx.theme.status("fail", `not shown: ${oneLine(l.why)}`), width),
        ...para(
          "The answer is shown only under its own label; nothing of it is drawn.",
          width,
          "   ",
        ),
      );
      return out;
    }
    // Every string from the log is drawn through oneLine (safe) in twinAskLines.
    const lines = twinAskLines(ctx.theme, l.view, width);
    const room = Math.max(1, height - out.length - 1);
    this.top = Math.min(this.top, Math.max(0, lines.length - room));
    out.push("", ...lines.slice(this.top, this.top + room));
    return out;
  }
}
