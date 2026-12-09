// Your voice (card TW19 and its review): `engram twin voice`, the acting
// person's voice profile as core gives it: the voice a draft uses (your
// own, or a guess your agent learned through the voice path, used only while
// unlocked), each of its lines, the lock and any change of your agent's not
// yet seen, and every other voice-shaped item with whether it came through
// the voice path. `l` locks or unlocks (`engram twin voice lock|unlock`), `e`
// marks your agent's change seen (`engram twin voice seen`), each the plain
// command shown and asked about before it runs; `b` labels the draft typed
// below (`engram twin voice label --draft <file> --to <you> --model <m>`,
// from a file this screen makes in the OS temp folder and removes after),
// and shows the label, the style mark and its gaps: which features differ
// from your samples, and by how much. The voice is read again after each.
// Nothing here decides: every word about the voice is the plane's.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TwinVoiceLabelResponse, TwinVoiceResponse } from "@engram/sdk";
import { styleGapsText, styleMarkText, voiceLineParts, voiceLockText } from "@engram/view";
import { parse } from "../../commands.ts";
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
  oneLine,
  outputLines,
  RichScreen,
  type Stop,
  viewerOf,
} from "./rich.ts";

const VOICE_ROUTE = /\/api\/v1\/twin\/voice$/;
const LABEL_ROUTE = /\/api\/v1\/twin\/voice\/label$/;

type Act = "lock" | "unlock" | "seen";

export class VoiceScreen extends RichScreen {
  readonly kind = "voice" as const;
  /** The last act made here. */
  private decided: { spec: CommandSpec; result: RunResult } | undefined;
  /** The last label asked for here. */
  private labelled: RunResult | undefined;
  private problem: string | undefined;

  constructor(
    spec: CommandSpec,
    ctx: Ctx,
    values: Values = {},
    positionals: readonly string[] = [],
  ) {
    super(spec, ctx, values, positionals);
    this.extras.set("draft", new TextField(""));
    this.extras.set("model", new TextField(""));
  }

  override title(): string {
    return "Your voice";
  }

  stops(): Stop[] {
    return [
      { kind: "button", id: "lock", label: this.answer()?.lock.locked ? "Unlock" : "Lock" },
      { kind: "button", id: "seen", label: "Mark seen" },
      { kind: "field", id: "draft" },
      { kind: "field", id: "model" },
      { kind: "button", id: "label", label: "Label" },
      ...this.advancedStops(),
    ];
  }

  async opened(ctx: Ctx): Promise<void> {
    await this.load(ctx);
  }

  /**
   * Reads the voice (`engram twin voice`, the show act): a read, so it runs
   * as the plain command without the confirmation the spec's strictest
   * `writes` would ask for, since a form cannot tell which act a word names.
   */
  private async load(ctx: Ctx, argv: readonly string[] = this.argvNow(ctx)): Promise<void> {
    const errors = this.form.validate(ctx.ws, ctx.io);
    this.error = errors[0];
    if (this.error !== undefined) return;
    this.result = await ctx.runNow(argv);
    this.edited = false;
    this.views.mode = "rich";
  }

  /** The voice core answered, when it did. */
  answer(): TwinVoiceResponse | undefined {
    return answerOf<TwinVoiceResponse>(this.result, VOICE_ROUTE);
  }

  /** The typed value of a field, trimmed. */
  private typed(id: string): string {
    return (this.extras.get(id)?.value ?? "").trim();
  }

  /** Runs `engram twin voice <act>` through the router's confirmation; then the voice again. */
  private async decide(ctx: Ctx, act: Act): Promise<void> {
    const spec = command("twin voice") as CommandSpec;
    const typed = parse([act], parseOptions(spec), spec.allowPositionals);
    const form = new Form(spec, ctx.ws, typed.values as Values, typed.positionals);
    const [error] = form.validate(ctx.ws, ctx.io);
    if (error !== undefined) {
      this.problem = error.message;
      return;
    }
    const result = await ctx.act(spec, form.argv(ctx.ws), form.flagValues());
    if (result === undefined) return;
    this.decided = { spec, result };
    await this.load(ctx, this.rerunLine(ctx));
  }

  /** Labels the typed draft, addressed to you, from a temporary file removed after. */
  private async label(ctx: Ctx): Promise<void> {
    const [draft, model] = [this.typed("draft"), this.typed("model")];
    if (draft === "" || model === "") {
      this.problem = "type a draft and the model that wrote it (provider/model-id), then Label";
      this.focusOn(draft === "" ? "draft" : "model");
      return;
    }
    const me = viewerOf(ctx)?.id;
    if (me === undefined) {
      this.problem = "no actor to label a draft for";
      return;
    }
    const folder = mkdtempSync(join(tmpdir(), "engram-tui-voice-"));
    try {
      const file = join(folder, "draft.txt");
      writeFileSync(file, draft);
      // The workspace's own flags, as the voice was read with.
      const flags = this.argvNow(ctx).slice(2);
      this.labelled = await ctx.runNow([
        ...["twin", "voice", "label", ...flags],
        ...["--draft", file, "--to", me, "--model", model],
      ]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }

  protected override forgetAnswer(): void {
    super.forgetAnswer();
    this.decided = undefined;
  }

  protected async onKey(name: string, ctx: Ctx, stop: Stop | undefined): Promise<boolean> {
    this.problem = undefined;
    switch (name) {
      case "voice-lock":
        await this.decide(ctx, this.answer()?.lock.locked ? "unlock" : "lock");
        return true;
      case "voice-seen":
        await this.decide(ctx, "seen");
        return true;
      case "voice-label":
        await this.label(ctx);
        return true;
      case "submit":
      case "rerun":
        await this.load(ctx, this.result === undefined ? undefined : this.rerunLine(ctx));
        return true;
      case "up":
      case "down":
        this.focus = Math.max(0, this.focus + (name === "up" ? -1 : 1));
        return true;
      case "toggle":
      case "accept":
        if (stop?.id === "advanced") {
          this.advancedOpen = !this.advancedOpen;
          return true;
        }
        if (stop?.id === "lock" || stop?.id === "seen") {
          await this.onKey(`voice-${stop.id}`, ctx, stop);
          return true;
        }
        if (stop?.id === "label") {
          await this.label(ctx);
          return true;
        }
        if (name === "accept") this.focus += 1;
        return name === "accept";
    }
    return false;
  }

  protected ownHints(): string {
    return "l lock or unlock  e mark seen  b label the draft  r read again  J json  tab next";
  }

  protected body(ctx: Ctx, width: number): string[] {
    const t = ctx.theme;
    const out: string[] = [...this.errorHead(ctx, width)];
    const r = this.result;
    if (r === undefined) return [...out, "", " Reading your voice..."];
    const a = this.answer();
    if (a === undefined)
      return [...out, "", decisionHead(t, this.command_, r), "", ...errorLines(r, width)];
    if (!a.answered)
      return [
        ...out,
        "",
        ...para(`${a.person} reads only its own voice, from its own person context.`, width),
      ];
    const v = a.voice;
    out.push(
      cut(
        ` ${oneLine(a.person)}: ${v === null ? "no voice that passes its check" : `${v.standing === "confirmed" ? "your own voice" : "a guess your agent learned, not yet yours"} ${v.item_id}`}`,
        width,
      ),
      cut(` lock: ${voiceLockText(a.lock)}`, width),
    );
    if (a.lock.notice)
      out.push(
        ...para(
          t.status(
            "warn",
            "Your agent acted on your voice under your authority: Mark seen once you have read this.",
          ),
          width,
        ),
      );
    if (v !== null) {
      out.push("");
      for (const l of v.lines) {
        const { field, text } = voiceLineParts(l);
        out.push(cut(`   ${field.padEnd(16)} ${oneLine(text)}`, width));
      }
    }
    const others = a.all.filter((e) => e.item_id !== v?.item_id);
    if (others.length > 0) {
      out.push("", " Other voice items, never used:");
      for (const e of others)
        out.push(
          cut(
            `   ${e.item_id} ${e.standing} ${e.status}${e.via_path ? "" : ", not through the voice path"}${e.problems.length === 0 ? "" : ", fails its check"}`,
            width,
          ),
        );
    }
    out.push(
      "",
      cut(
        `   ${this.button(ctx, "lock", a.lock.locked ? "Unlock" : "Lock")}   ${this.button(ctx, "seen", "Mark seen")}`,
        width,
      ),
      this.extraRow(ctx, "draft", "Draft", width, "a draft an agent wrote in your voice"),
      this.extraRow(ctx, "model", "Model", width, "the model that wrote it, provider/model-id"),
      cut(
        `   ${this.button(ctx, "label", "Label")}   addressed to you; the AI label goes first`,
        width,
      ),
      ...this.advancedLines(ctx, width),
    );
    if (this.problem !== undefined) out.push("", ...para(t.status("fail", this.problem), width));
    const l =
      this.labelled === undefined
        ? undefined
        : answerOf<TwinVoiceLabelResponse>(this.labelled, LABEL_ROUTE);
    if (l?.answer != null) {
      const gaps = styleGapsText(l.answer.stamp.style);
      out.push(
        "",
        cut(` ${oneLine(l.answer.label ?? "label hidden")}`, width),
        cut(` ${styleMarkText(l.answer.stamp.style)}`, width),
        ...(gaps === null ? [] : para(gaps, width)),
      );
    } else if (this.labelled !== undefined) out.push("", ...errorLines(this.labelled, width));
    const d = this.decided;
    if (d !== undefined)
      out.push(
        "",
        decisionHead(t, d.spec, d.result),
        ...outputLines(d.result, width).slice(0, 2),
        ...errorLines(d.result, width),
      );
    return out;
  }
}
