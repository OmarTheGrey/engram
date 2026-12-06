// What is held back (card TW11, ADR XXXX): `engram withhold list`, the
// withholds and the pause of the acting person's scope as core gives them,
// each with its id, what it holds back, its level, its end, whether it is in
// force and whose act it was. `w` withholds an item or a facet from the
// fields (`engram withhold set --item | --facet [--for]`), `x` releases the
// selected one (`engram withhold release <id>`), `p` pauses the twin
// (`engram pause [--for]`) and `u` resumes it (`engram resume`), each the
// plain command shown and asked about before it runs; the list is read again
// after each. Nothing here decides: the plane refuses an agent's release or
// resume and anyone's withhold of another person's item, and this screen
// shows what it answered.
import type { WithholdListResponse } from "@engram/sdk";
import { parse } from "../../commands.ts";
import { plural, withholdWords } from "../../format.ts";
import { type CommandSpec, command, parseOptions, type Values } from "../../registry.ts";
import { TextField } from "../fields.ts";
import { Form } from "../forms.ts";
import { cut, para } from "../layout.ts";
import type { RunResult } from "../runner.ts";
import type { Ctx } from "../screen.ts";
import {
  answerOf,
  decisionHead,
  errorLines,
  outputLines,
  RichScreen,
  type Stop,
  viewerOf,
  windowOf,
} from "./rich.ts";

const LIST_ROUTE = /\/api\/v1\/withholds$/;

type Held = WithholdListResponse["withholds"][number];

/** The acts of this screen, each its own registry entry. */
const ACTS = {
  withhold: "withhold set",
  release: "withhold release",
  pause: "pause",
  resume: "resume",
} as const;
type Act = keyof typeof ACTS;

export class WithholdScreen extends RichScreen {
  readonly kind = "withhold" as const;
  private selected = 0;
  private start = 0;
  /** The last act made here, and its registry entry. */
  private decided: { spec: CommandSpec; result: RunResult } | undefined;
  private problem: string | undefined;

  constructor(
    spec: CommandSpec,
    ctx: Ctx,
    values: Values = {},
    positionals: readonly string[] = [],
  ) {
    super(spec, ctx, values, positionals);
    this.extras.set("item", new TextField(""));
    this.extras.set("facet", new TextField(""));
    this.extras.set("for", new TextField(""));
  }

  override title(): string {
    return "What is held back";
  }

  stops(): Stop[] {
    return [
      ...(this.rows().length === 0 ? [] : [{ kind: "list", id: "held" } as Stop]),
      { kind: "field", id: "item" },
      { kind: "field", id: "facet" },
      { kind: "field", id: "for" },
      { kind: "button", id: "withhold", label: "Withhold" },
      { kind: "button", id: "release", label: "Release" },
      { kind: "button", id: "pause", label: "Pause" },
      { kind: "button", id: "resume", label: "Resume" },
      ...this.advancedStops(),
    ];
  }

  async opened(ctx: Ctx): Promise<void> {
    await this.load(ctx);
  }

  private async load(ctx: Ctx, argv?: readonly string[]): Promise<void> {
    if ((await this.run(ctx, argv)) === undefined) return;
    if (this.rows().length > 0) this.focusOn("held");
    else this.focusOn("item");
  }

  /** The list core answered, when it did. */
  private answer(): WithholdListResponse | undefined {
    return answerOf<WithholdListResponse>(this.result, LIST_ROUTE);
  }

  /** The withholds of the last list, as core gave them. */
  rows(): Held[] {
    return this.answer()?.withholds ?? [];
  }

  private chosen(): Held | undefined {
    const all = this.rows();
    this.selected = Math.max(0, Math.min(this.selected, all.length - 1));
    return all[this.selected];
  }

  /** The typed value of a field, trimmed. */
  private typed(id: string): string {
    return (this.extras.get(id)?.value ?? "").trim();
  }

  /** The arguments of an act from the fields and the selection, or a problem in words. */
  private argsOf(which: Act): string[] | string {
    const length = this.typed("for");
    const forFlag = length === "" ? [] : ["--for", length];
    if (which === "resume") return [];
    if (which === "pause") return forFlag;
    if (which === "release") {
      const w = this.chosen();
      return w === undefined ? "no withhold is selected: there is none to release" : [w.id];
    }
    const [item, facet] = [this.typed("item"), this.typed("facet")];
    if ((item === "") === (facet === ""))
      return "type what to keep back: an item's id, or a facet (expertise, preferences, ...), one of them";
    return [
      ...(item === "" ? [] : ["--item", item]),
      ...(facet === "" ? [] : ["--facet", facet]),
      ...forFlag,
    ];
  }

  /** Runs an act as the command a person would type, through the router's confirmation; then the list again. */
  private async decide(ctx: Ctx, which: Act): Promise<void> {
    const args = this.argsOf(which);
    if (typeof args === "string") {
      this.problem = args;
      if (which === "withhold") this.focusOn("item");
      return;
    }
    const spec = command(ACTS[which]) as CommandSpec;
    const typed = parse(args, parseOptions(spec), spec.allowPositionals);
    const form = new Form(spec, ctx.ws, typed.values as Values, typed.positionals);
    const [error] = form.validate(ctx.ws, ctx.io);
    if (error !== undefined) {
      this.problem = error.message;
      return;
    }
    const result = await ctx.act(spec, form.argv(ctx.ws), form.flagValues());
    if (result === undefined) return;
    this.decided = { spec, result };
    if (which === "withhold")
      for (const id of ["item", "facet", "for"]) this.extras.get(id)?.set("");
    await this.load(ctx, this.rerunLine(ctx));
  }

  protected override forgetAnswer(): void {
    super.forgetAnswer();
    this.decided = undefined;
  }

  protected async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    this.problem = undefined;
    switch (name) {
      case "withhold":
      case "release":
      case "pause":
      case "resume":
        await this.decide(ctx, name);
        return true;
      case "submit":
      case "rerun":
        await this.load(ctx, this.result === undefined ? undefined : this.rerunLine(ctx));
        return true;
      case "up":
      case "down":
        if (stop?.kind === "list")
          this.selected = Math.max(0, this.selected + (name === "up" ? -1 : 1));
        else this.focus = Math.max(0, this.focus + (name === "up" ? -1 : 1));
        return true;
      case "first":
        this.selected = 0;
        return true;
      case "last":
        this.selected = Number.MAX_SAFE_INTEGER;
        return true;
      case "toggle":
      case "accept":
        if (stop?.id === "advanced") {
          this.advancedOpen = !this.advancedOpen;
          return true;
        }
        if (stop !== undefined && stop.id in ACTS) {
          await this.decide(ctx, stop.id as Act);
          return true;
        }
        if (name === "accept") this.focus += 1;
        return name === "accept";
    }
    return false;
  }

  protected ownHints(): string {
    return "w withhold  x release  p pause  u resume  r list again  J json  tab next";
  }

  /** One withhold's row: the selection mark, whether it holds now, its words, whose act and id. */
  private row(ctx: Ctx, w: Held, mark: boolean, width: number): string {
    const t = ctx.theme;
    const state = w.in_force ? `${t.symbol("deny")} in force  ` : `${t.symbol("warn")} ended     `;
    const whose = w.agent ? "your agent" : w.set_by;
    return cut(` ${mark ? ">" : " "} ${state}${withholdWords(w)}   by ${whose}   ${w.id}`, width);
  }

  protected body(ctx: Ctx, width: number, height: number): string[] {
    const t = ctx.theme;
    const out: string[] = [...this.errorHead(ctx, width)];
    const r = this.result;
    if (r === undefined) return [...out, "", " Reading what you hold back..."];
    const a = this.answer();
    if (a === undefined)
      return [...out, "", decisionHead(t, this.command_, r), "", ...errorLines(r, width)];
    if (!a.answered) return [...out, "", ...para(a.reason, width)];
    const all = a.withholds;
    if (a.paused)
      out.push(
        ...para(
          t.status("warn", "Your twin is paused: no one but you reads your person scope."),
          width,
        ),
        "",
      );
    out.push(
      cut(
        ` ${a.person} as ${viewerOf(ctx)?.id ?? "the actor"}: ${plural(all.length, "withhold")}`,
        width,
      ),
    );
    if (all.length === 0)
      out.push(
        "",
        ...para(
          "Nothing is held back: everyone your grants and the policy admit reads it. Keep an item or a facet back, or pause your twin, below.",
          width,
        ),
      );
    else {
      out.push("", " Held back by you");
      const onList = this.current()?.id === "held";
      const tail = 12 + (this.decided === undefined ? 0 : 4);
      const room = Math.max(1, Math.min(all.length, height - out.length - tail));
      this.start = windowOf(this.selected, all.length, room, this.start);
      this.chosen();
      all.slice(this.start, this.start + room).forEach((w, i) => {
        const at = this.start + i === this.selected;
        const line = this.row(ctx, w, at, width);
        out.push(at && onList ? t.reverse(line) : line);
      });
      const c = this.chosen();
      if (c !== undefined) out.push(cut(`   set by ${c.set_by} at ${c.set_at}`, width));
    }
    out.push(
      "",
      this.extraRow(ctx, "item", "Item id", width, "an item of your person scope"),
      this.extraRow(
        ctx,
        "facet",
        "Or facet",
        width,
        "every item of a facet: expertise, preferences",
      ),
      this.extraRow(ctx, "for", "For", width, "30m, 2h, 1d; empty: until you lift it"),
      cut(
        `   ${this.button(ctx, "withhold", "Withhold")}   ${this.button(ctx, "release", "Release")}   ${this.button(ctx, "pause", "Pause")}   ${this.button(ctx, "resume", "Resume")}`,
        width,
      ),
      cut(
        "   A reader is answered as for an item never shared with it; only you lift what you hold back.",
        width,
      ),
      ...this.advancedLines(ctx, width),
    );
    if (this.problem !== undefined) out.push("", ...para(t.status("fail", this.problem), width));
    const d = this.decided;
    if (d !== undefined)
      out.push(
        "",
        decisionHead(t, d.spec, d.result),
        ...outputLines(d.result, width).slice(0, 3),
        ...errorLines(d.result, width),
      );
    return out;
  }
}
