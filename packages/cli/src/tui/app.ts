// The TUI's router (card E8.15b, docs/design/tui.md 6.4, 7 and 9): the
// screen stack, the frame every screen shares (title bar, the screen, the
// command line row, the key hints), the overlays, the key table's dispatch
// (./keys.ts), confirmation and the session. It holds no policy logic
// (AGENTS.md rule 1): every action is its plain command's argument vector,
// run through `run` (./runner.ts), asking first where the registry entry's
// `writes` says the command changes state (9.5); what the plane decided is
// shown as the command printed it.

import {
  type Component,
  KeybindingsManager,
  matchesKey,
  type NativeClipboard,
  setKeybindings,
  type Terminal,
  TUI_KEYBINDINGS,
  TuiAltScreen,
} from "@earendil-works/pi-tui";
import { SERVER_URL_ENV } from "../connect.ts";
import type { CheckResult } from "../doctor.ts";
import type { CommandSpec, Values, Writes } from "../registry.ts";
import type { Io } from "../run.ts";
import { redactSecrets } from "../setup.ts";
import { commandLine, cutAround, detectShell, middleCut, type Shell } from "./argv.ts";
import { askedOnce, confirmationFor, onceKey, parseLine, specOfWords } from "./asks.ts";
import { type Clipboard, createClipboard } from "./clipboard.ts";
import { actionFor, RICH } from "./keys.ts";
import { clean, cut, fit, overlay, rows, visibleWidth } from "./layout.ts";
import { checkLogInChild, type LogCheckInput } from "./log-check.ts";
import {
  ConfirmOverlay,
  HelpOverlay,
  PaletteOverlay,
  registerWorkspaceScreen,
} from "./overlays.ts";
import { type Runner, type RunResult, runCommand } from "./runner.ts";
import {
  forgetSaved,
  isPostgres,
  loadSaved,
  POSTGRES_NOT_SAVED,
  type SavedOptions,
  writeSaved,
} from "./saved.ts";
import type { CommandRow, ConfirmRequest, Ctx, Handoff, Overlay, Ran, Screen } from "./screen.ts";
import { FirstRunScreen } from "./screens/first-run.ts";
import { FormScreen, ResultScreen } from "./screens/form.ts";
import { HomeScreen } from "./screens/home.ts";
import { memoryScreen } from "./screens/memory.ts";
import { surfaceScreen } from "./screens/surfaces.ts";
import { tooSmall, tooSmallLines } from "./screens/too-small.ts";
import { WorkspaceScreen } from "./screens/workspace.ts";
import {
  BACKGROUND_QUERY,
  backgroundAnswer,
  colorModeFor,
  glyphSetFor,
  makeTheme,
  paletteFor,
  schemeOfBackground,
  type Theme,
} from "./theme.ts";
import type { Summary } from "./words.ts";
import { type CheapChecks, cheapChecks, usable, Workspace } from "./workspace.ts";

registerWorkspaceScreen((ctx, focus) => new WorkspaceScreen(ctx, focus));

// What quitting prints is pure since card E8.15e, so line mode prints the same (./words.ts).
export { type Summary, summaryText } from "./words.ts";

/** The TUI's own options (docs/design/tui.md 5.1), from flags, the environment and tui.json. */
export interface TuiOptions {
  noColor: boolean;
  highContrast: boolean;
  ascii: boolean;
  reducedMotion: boolean;
  mouse: boolean;
  quiet: boolean;
  noSaved: boolean;
  /** --screen: the screen to open on (home, workspace, first-run or a registry name). */
  screen?: string;
}

export interface StartOptions {
  terminal: Terminal;
  io: Io;
  /** The workspace flags given on the command line, which win over tui.json. */
  given: Values;
  options: TuiOptions;
  platform?: NodeJS.Platform;
  /** The terminal's background, when it answered the colour query. */
  scheme?: "dark" | "light";
  /** The native clipboard, pi-tui's by default. */
  native?: () => NativeClipboard | undefined;
  /** A Postgres log's check, off the input path: a child process by default (./log-check.ts). */
  logCheck?: (input: LogCheckInput, signal: AbortSignal) => Promise<CheckResult>;
  /**
   * Leave tui.json's flags out: line mode's `screen` hands the workspace on
   * whole (card E8.15e), so a flag unset there does not come back from the file.
   */
  skipSavedFlags?: boolean;
  /** The timers of the busy line (10.2): real ones by default, a test's hand in tests. */
  timers?: Timers;
  /** What runs a command: this thread by default, one beside it on the real console (card GV59e2). */
  run?: Runner;
  /** A reviewer handoff line mode handed back (verification R-1): taken up again, for this session. */
  handoff?: { reviewer: string; members: readonly string[]; target: string };
}

/** A timer that can be cancelled. */
export interface Cancel {
  cancel(): void;
}

/** What the busy line is timed by: once after a pause, and every so often (10.2, 11.5). */
export interface Timers {
  later(fn: () => void, ms: number): Cancel;
  repeat(fn: () => void, ms: number): Cancel;
}

/** Real timers, which never keep the process alive. */
const REAL_TIMERS: Timers = {
  later: (fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref?.();
    return { cancel: () => clearTimeout(t) };
  },
  repeat: (fn, ms) => {
    const t = setInterval(fn, ms);
    t.unref?.();
    return { cancel: () => clearInterval(t) };
  },
};

/** The pause before the pane shows a busy line, and the busy indicator's beat (10.2). */
export const BUSY_AFTER_MS = 200;
export const BUSY_FRAME_MS = 120;
/** What the hints row says once esc has left a command that still runs (10.2). */
const STILL_FINISHING = "the call is still finishing; a line here says when it has";
/** Ends an action with words for the person: nothing of it goes on, and nothing went wrong. */
class Said extends Error {}
/** Ends the action that waited for a command esc has left. */
class LeftRunning extends Said {
  constructor() {
    super(STILL_FINISHING);
  }
}

/** The busy indicator's four frames: ASCII, so every terminal shows them. */
export const BUSY_FRAMES = ["-", "\\", "|", "/"] as const;

/** An SGR mouse report (ESC [ < button ; column ; row M, or m on release), its row 0-based. */
function parseSgrMouse(
  data: string,
): { button: number; row: number; release: boolean } | undefined {
  if (!data.startsWith(`${String.fromCharCode(27)}[<`)) return undefined;
  const end = data.at(-1);
  if (end !== "M" && end !== "m") return undefined;
  const parts = data.slice(3, -1).split(";").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) return undefined;
  return { button: parts[0] as number, row: (parts[2] as number) - 1, release: end === "m" };
}

/** The screens the wheel moves, by their up and down actions. */
const WHEELED = new Set(["home", "result", "loop", "surface", ...RICH]);

/**
 * Commands never run through `act` (card E8.15d): serve runs until stopped,
 * from its own screen; mcp over stdio and the hook read this terminal, so
 * their screens build the configuration and Try it runs them as children.
 */
const NOT_RUN_HERE: Readonly<Record<string, string>> = {
  serve: "engram serve runs until stopped",
  mcp: "engram mcp speaks MCP on this terminal, or serves until stopped",
  hook: "engram hook reads the hook's JSON on stdin",
};

export class App implements Component, Ctx {
  readonly io: Io;
  /** The theme: its palette changes once, when the terminal answers the colour query (11.3). */
  theme: Theme;
  readonly shell: Shell;
  readonly ws: Workspace;
  checks: CheapChecks;
  readonly ran: Ran[] = [];
  readonly results: RunResult[] = [];
  handoff: Handoff | undefined;
  lastDoctor: { code: number; at: string } | undefined;
  savedInUse: boolean;
  readonly noSaved: boolean;
  readonly mouse: boolean;
  readonly clipboard: Clipboard;
  readonly options: TuiOptions;
  readonly terminal: Terminal;
  tui: TuiAltScreen | undefined;

  private readonly glyphSet: Theme["glyphSet"];
  private readonly colorMode: ReturnType<typeof colorModeFor>;
  private readonly timers: Timers;
  /** The busy line (10.2): shown once a call has run BUSY_AFTER_MS; its frame. */
  private busyShown = false;
  private busyFrame = 0;
  private busySaid: string | undefined;
  /** Leaves the command that is running (esc): what waited for it ends, and the command goes on. */
  private leaveRunning: (() => void) | undefined;
  /** The run the busy line is of. */
  private runs: object | undefined;
  /** Lets the keys behind the one being handled go on: its command has begun. */
  private release: (() => void) | undefined;
  private readonly run: Runner;
  private busyTimers: Cancel[] = [];

  /**
   * The background the terminal reported to the colour query (11.3): the
   * dark or light hues, when no flag, NO_COLOR or COLORFGBG chose already.
   */
  /** The timers the App runs on (the colour query's wait, card E8.15e). */
  timersOf(): Timers {
    return this.timers;
  }

  setScheme(scheme: "dark" | "light"): void {
    if (this.theme.palette !== "unknown" || this.stopped) return;
    this.theme = makeTheme(scheme, this.glyphSet, this.colorMode);
    this.redraw();
  }

  private startBusy(): void {
    this.stopBusy();
    this.busyTimers.push(
      this.timers.later(() => {
        this.busyShown = true;
        // Reduced motion (11.5): a static marker, no frames.
        if (!this.options.reducedMotion)
          this.busyTimers.push(
            this.timers.repeat(() => {
              this.busyFrame++;
              this.redraw();
            }, BUSY_FRAME_MS),
          );
        this.redraw();
      }, BUSY_AFTER_MS),
    );
  }
  private stopBusy(): void {
    for (const t of this.busyTimers) t.cancel();
    this.busyTimers = [];
    this.busyShown = false;
    this.busyFrame = 0;
    this.busySaid = undefined;
  }

  /** The busy line: the marker, then the command being run, its name and positionals. */
  private busyLine(width: number): string {
    const marker = this.options.reducedMotion
      ? this.theme.glyphs.more
      : (BUSY_FRAMES[this.busyFrame % BUSY_FRAMES.length] as string);
    const words: string[] = [];
    for (const w of this.busy ?? []) {
      if (w.startsWith("-")) break;
      words.push(w);
    }
    // How far a long command says it is, as the CLI writes it on stderr (card GV59d6).
    const said = this.busySaid === undefined ? "" : `: ${clean(this.busySaid)}`;
    return cut(` ${marker} running ${this.shown(words)}${said}`, width);
  }

  private stack: Screen[] = [];
  private overlays: Overlay[] = [];
  private message: string | undefined;
  private busy: readonly string[] | undefined;
  private pending: Promise<void> = Promise.resolve();
  private stopped = false;
  /** Reads with a store folder confirmed this session, by workspace (9.5). */
  private readonce = new Set<string>();
  private finish: (s: Summary) => void = () => undefined;
  readonly done: Promise<Summary>;
  /** A problem reading tui.json, said once. */
  private readonly savedProblem: string | undefined;

  constructor(o: StartOptions) {
    this.io = o.io;
    this.terminal = o.terminal;
    this.options = o.options;
    this.noSaved = o.options.noSaved;
    this.mouse = o.options.mouse;
    const platform = o.platform ?? process.platform;
    const choice = {
      noColor: o.options.noColor,
      highContrast: o.options.highContrast,
      ascii: o.options.ascii,
    };
    this.glyphSet = glyphSetFor(choice, o.io.env, platform);
    this.colorMode = colorModeFor(o.io.env);
    this.theme = makeTheme(paletteFor(choice, o.io.env, o.scheme), this.glyphSet, this.colorMode);
    this.timers = o.timers ?? REAL_TIMERS;
    this.run = o.run ?? runCommand;
    this.shell = detectShell(o.io.env);
    const loaded = this.noSaved ? {} : loadSaved(o.io.home);
    this.savedOptions = loaded.saved?.options ?? {};
    this.savedProblem = loaded.problem;
    this.ws = Workspace.from(o.io.env, o.given, o.skipSavedFlags ? undefined : loaded.saved?.flags);
    this.logCheck = o.logCheck ?? ((input, signal) => checkLogInChild(input, undefined, signal));
    this.checks = cheapChecks(this.ws, o.io, "defer");
    this.startLogCheck();
    void this.checkServer();
    this.savedInUse = loaded.saved !== undefined && usable(this.checks);
    if (o.handoff !== undefined)
      this.startHandoff(o.handoff.reviewer, o.handoff.members, o.handoff.target);
    this.clipboard = createClipboard({
      env: o.io.env,
      platform,
      write: (data) => this.terminal.write(data),
      ...(o.native ? { native: o.native } : {}),
    });
    this.done = new Promise((resolve) => {
      this.finish = resolve;
    });
    this.stack = this.initialStack(o.options.screen);
    // A screen opened by --screen runs what it shows, as one opened by a key does.
    const first = this.stack.at(-1)?.opened?.bind(this.stack.at(-1));
    if (first !== undefined) this.enqueue(() => first(this));
    if (this.checks.pendingLog && o.options.screen === undefined && this.stack[0]?.kind === "home")
      this.startedOnHome = this.stack[0];
    if (this.savedProblem !== undefined) this.message = this.savedProblem;
    else if (this.savedInUse) this.message = "workspace saved: tui.json applied; ctrl+o changes it";
  }

  private initialStack(screen: string | undefined): Screen[] {
    const home = new HomeScreen();
    if (screen === "home") return [home];
    if (screen === "first-run") return [new FirstRunScreen(this)];
    if (screen === "workspace") return [home, new WorkspaceScreen(this)];
    if (screen !== undefined) {
      const spec = home.commands().find((s) => s.name === screen);
      if (spec !== undefined) return [home, this.screenFor(spec)];
    }
    return usable(this.checks) ? [home] : [new FirstRunScreen(this)];
  }

  get columns(): number {
    return this.terminal.columns;
  }
  get rows(): number {
    return this.terminal.rows;
  }

  top(): Screen {
    return this.stack.at(-1) as Screen;
  }
  /** The overlay on top, if one is open. */
  overlayOnTop(): Overlay | undefined {
    return this.overlays.at(-1);
  }

  // Ctx.

  // Going to another screen leaves a command that runs, as esc does: what
  // waits for its answer acts on the screen it was asked from.
  push(screen: Screen): void {
    this.leaveRunning?.();
    this.stack.push(screen);
    const opened = screen.opened?.bind(screen);
    if (opened !== undefined) this.enqueue(() => opened(this));
  }
  pop(): boolean {
    if (this.stack.length <= 1) return false;
    this.leaveRunning?.();
    this.stack.pop()?.close?.();
    return true;
  }
  home(): void {
    this.leaveRunning?.();
    for (const s of this.stack) s.close?.();
    this.stack = [new HomeScreen()];
  }
  replace(screen: Screen): void {
    this.leaveRunning?.();
    this.stack[this.stack.length - 1]?.close?.();
    this.stack[this.stack.length - 1] = screen;
  }
  openCommand(spec: CommandSpec, values: Values = {}, positionals: readonly string[] = []): void {
    this.push(this.screenFor(spec, values, positionals));
  }
  /**
   * A command's screen: the memory and audit screens (card E8.15c), the
   * policy, surface, machine and data screens (card E8.15d), else its
   * generated form.
   */
  private screenFor(spec: CommandSpec, values: Values = {}, positionals: readonly string[] = []) {
    return (
      memoryScreen(spec, this, values, positionals) ??
      surfaceScreen(spec, this, values, positionals) ??
      new FormScreen(spec, this, values, positionals)
    );
  }
  /** What quitting stops first (card E8.15d). */
  private readonly stops = new Set<() => Promise<void>>();
  record(ran: Ran): void {
    this.ran.push(ran);
  }
  onQuit(stop: () => Promise<void>): () => void {
    // After the quit began, what registers is stopped at once (a Try it's next sample).
    if (this.stopped) {
      void stop().catch(() => undefined);
      return () => false;
    }
    this.stops.add(stop);
    return () => this.stops.delete(stop);
  }
  startHandoff(reviewer: string, members: readonly string[], target = members[0] ?? ""): void {
    const before = this.handoff?.before ?? this.ws.actorLabel();
    this.ws.setForSession("as", reviewer);
    this.ws.setForSession("member", [...members]);
    this.handoff = { reviewer, target, members: [...members], before };
    this.recheck(false);
  }
  endHandoff(): boolean {
    if (this.handoff === undefined) return false;
    this.ws.restore("as");
    this.ws.restore("member");
    this.handoff = undefined;
    this.recheck(false);
    return true;
  }
  showOverlay(o: Overlay): void {
    this.overlays.push(o);
  }
  closeOverlay(o?: Overlay): void {
    if (o === undefined) this.overlays.pop();
    else this.overlays = this.overlays.filter((x) => x !== o);
  }
  confirm(request: ConfirmRequest): Promise<boolean> {
    this.parked++;
    return new Promise((resolve) => {
      this.showOverlay(
        new ConfirmOverlay(request, (yes) => {
          this.parked--;
          resolve(yes);
        }),
      );
      this.redraw();
    });
  }
  say(message: string): void {
    this.message = message;
  }
  copy(text: string): void {
    void this.clipboard.copy(text).then((m) => {
      this.message = m;
      this.redraw();
    });
  }
  copyCommand(): void {
    const text = this.copyText(this.top().command(this));
    if (text === "") this.say("no command to copy on this screen");
    else this.copy(text);
  }
  line(argv: readonly string[]): string {
    return commandLine(argv, this.shell);
  }
  shown(argv: readonly string[]): string {
    return shownLine(argv, this.shell);
  }
  /**
   * The cheap checks again. With `log` false the log's answer is kept (a
   * keystroke in a field); a Postgres log is checked off the input path.
   */
  recheck(log = true): void {
    const before = this.checks.log;
    const pending = this.checks.pendingLog;
    this.checks = cheapChecks(this.ws, this.io, "defer");
    if (!log) {
      this.checks.log = before;
      if (pending) this.checks.pendingLog = true;
      else delete this.checks.pendingLog;
      return;
    }
    this.startLogCheck();
  }

  private readonly logCheck: (input: LogCheckInput, signal: AbortSignal) => Promise<CheckResult>;
  /** Stops the running log check: a newer one replaces it, and quitting stops it. */
  private logAbort: AbortController | undefined;
  /** The newest log check; an older one's answer is dropped. */
  private logGeneration = 0;

  private startLogCheck(): void {
    if (!this.checks.pendingLog) return;
    const generation = ++this.logGeneration;
    this.logAbort?.abort();
    this.logAbort = new AbortController();
    void this.logCheck(
      {
        db: this.ws.get("db"),
        cwd: this.io.cwd,
        home: this.io.home,
        env: this.io.env,
      },
      this.logAbort.signal,
    ).then(([status, detail]) => {
      if (generation !== this.logGeneration || this.stopped) return;
      this.checks.log = { status, detail };
      delete this.checks.pendingLog;
      // The start chose Home before the log answered; a refused log means first
      // run after all, at the log's question (8.2), while the person is still there.
      const home = this.startedOnHome;
      this.startedOnHome = undefined;
      if (
        status === "fail" &&
        home !== undefined &&
        this.stack.length === 1 &&
        this.stack[0] === home
      )
        this.stack = [new FirstRunScreen(this)];
      this.redraw();
    });
  }
  /** Home, when the start chose it while a Postgres log was still being checked. */
  private startedOnHome: Screen | undefined;
  /** tui.json's options: the panel's toggles change them, a session's flags never do (review M11). */
  savedOptions: SavedOptions;

  save(): void {
    if (this.noSaved) return;
    const db = this.ws.get("db");
    if (db !== undefined && isPostgres(db)) this.say(`Postgres log ${POSTGRES_NOT_SAVED}`);
    writeSaved(this.io.home, this.ws.savable(), { ...this.savedOptions });
    this.savedInUse = true;
  }

  /** In server mode: whether it answered GET /health; "server unreachable" in the title bar if not. */
  serverUp: boolean | undefined;

  async checkServer(): Promise<boolean | undefined> {
    const server = this.ws.server();
    if (server === undefined) {
      this.serverUp = undefined;
      return undefined;
    }
    const fetch = this.io.fetch ?? ((r: Request) => globalThis.fetch(r));
    let up = false;
    try {
      const base = new URL(server).href.replace(/\/$/, "");
      const answer = await fetch(
        new Request(`${base}/api/v1/health`, { signal: AbortSignal.timeout(3000) }),
      );
      // 503: it answers, and its log does not (card GV21); each command then says why.
      up = answer.ok || answer.status === 503;
    } catch {
      up = false;
    }
    if (this.ws.server() === server) this.serverUp = up;
    this.redraw();
    return up;
  }
  forget(): boolean {
    // --no-saved neither reads nor writes tui.json, so it never deletes it (final review F-5).
    if (this.noSaved) return false;
    this.savedInUse = false;
    return forgetSaved(this.io.home);
  }
  /** L (card E8.15e): the full screen ends, keeping the workspace, and line mode starts. */
  private toLineMode = false;
  toLine(): void {
    this.toLineMode = true;
    // As q does, after pi-tui has finished with this input.
    setImmediate(() => this.quit());
  }

  quit(): void {
    if (this.stopped) return;
    this.stopped = true;
    // A log check still running is stopped, or its child would keep the process alive.
    this.logAbort?.abort();
    for (const s of this.stack) s.close?.();
    // The terminal as it was before the TUI started (card E8.15e): pi-tui otherwise prints the
    // last frame into the scrollback, memory content and all; only the session's commands are.
    this.tui?.stop({ preserveScreen: true });
    const done = () =>
      this.finish({
        ran: [...this.ran],
        deferred: [...this.clipboard.deferred],
        ...(this.toLineMode ? { line: true } : {}),
      });
    // A running server and a Try it child stop first (card E8.15d), each given ten seconds.
    const stops = [...this.stops].map((stop) => stop().catch(() => undefined));
    this.stops.clear();
    if (stops.length === 0) {
      done();
      return;
    }
    void Promise.race([
      Promise.all(stops),
      new Promise((r) => setTimeout(r, 10_000).unref?.()),
    ]).then(done);
  }
  redraw(): void {
    // Never after the terminal is given back: a render then writes to a console being closed
    // (review E8.15d-2: a server's stop line arrived after q and broke the quit summary).
    if (this.stopped) return;
    this.tui?.requestRender();
  }

  /** The confirmation a command needs before it runs, or undefined (9.5; ./asks.ts). */
  confirmation(
    spec: CommandSpec,
    argv: readonly string[],
    writes: Writes,
  ): ConfirmRequest | undefined {
    const flags = this.flagsOf(spec, argv);
    // A read with a store folder asks once a session per workspace.
    if (askedOnce(spec) && this.readonce.has(onceKey(spec, flags))) return undefined;
    return confirmationFor(spec, argv, writes, flags, this.ws.actorLabel(), this.io);
  }

  async act(
    spec: CommandSpec,
    argv: readonly string[],
    values: Values,
    extra: readonly string[] = [],
  ): Promise<RunResult | undefined> {
    const word = argv[0] as string;
    // engram hook install writes a settings file and reads no stdin: it runs here (card E8.17).
    const why = word === "hook" && argv[1] === "install" ? undefined : NOT_RUN_HERE[word];
    if (why !== undefined) {
      this.say(`${why}: open its screen from Home; c copies the command to run in a shell`);
      return undefined;
    }
    if (this.working()) return undefined;
    // What the command changes, judged from the command line being run, as run will parse it.
    const flags = this.flagsOf(spec, argv, values);
    const writes = spec.writes(flags, {});
    const asked = this.confirmation(spec, argv, writes);
    const ask = asked === undefined ? undefined : { ...asked, lines: [...asked.lines, ...extra] };
    if (ask !== undefined) {
      if (!(await this.confirm(ask))) {
        this.say("cancelled: nothing ran");
        return undefined;
      }
      if (askedOnce(spec)) this.readonce.add(onceKey(spec, flags));
    }
    try {
      return await this.runNow(argv);
    } catch (e) {
      // esc left it: the screen that asked goes on as after a cancelled action.
      if (!(e instanceof LeftRunning)) throw e;
      this.say(STILL_FINISHING);
      return undefined;
    }
  }

  /**
   * The flags of the command line being run, parsed by the CLI's own parse,
   * with the server ENGRAM_SERVER_URL names when no --server is given;
   * `fallback` when the line does not parse (run then reports why).
   */
  flagsOf(spec: CommandSpec, argv: readonly string[], fallback: Values = {}): Values {
    // As run parses it, in the one helper line mode and the palette share (card TUI-W).
    let values: Values;
    try {
      values = parseLine(spec, argv).values;
    } catch {
      values = fallback;
    }
    const server = values.server ?? (this.io.env[SERVER_URL_ENV] || undefined);
    return server === undefined ? values : { ...values, server };
  }

  /** Keys a screen was given, and how many it had been given when the running action began. */
  private acted = 0;
  private actedBefore = 0;
  /** The key being handled asked for a second command: it did nothing, so it is not counted. */
  private turnedAway = false;
  moved(): boolean {
    return this.acted !== this.actedBefore;
  }
  working(): boolean {
    if (this.busy === undefined) return false;
    this.turnedAway = true;
    this.say(this.stillRunning(this.busy));
    return true;
  }
  private stillRunning(argv: readonly string[]): string {
    return `${this.named(argv)} still runs, nothing else was started   esc goes on without it`;
  }
  /** A command by its name alone, without what it was given. */
  private named(argv: readonly string[]): string {
    return `engram ${specOfWords(argv)?.name ?? argv[0] ?? ""}`;
  }

  /** The last answer that came after the person had gone on, for ctrl+y. */
  private late: RunResult | undefined;
  /** Says that a command answered, where the person is now, and keeps its answer for ctrl+y. */
  private arrived(result: RunResult): void {
    this.late = result;
    this.say(
      result.lost === true
        ? `stopped before it answered: ${this.named(result.argv)}   ctrl+y says more`
        : `finished: ${this.named(result.argv)}   exit ${result.code}   ctrl+y shows its answer`,
    );
  }
  openLate(): void {
    const spec = this.late === undefined ? undefined : specOfWords(this.late.argv);
    if (this.late === undefined || spec === undefined)
      this.say("no answer came late: each is on the screen that asked for it");
    else this.push(new ResultScreen(spec, this.late, {}));
  }

  async runNow(argv: readonly string[]): Promise<RunResult> {
    if (this.working()) throw new Said(this.stillRunning(this.busy ?? []));
    // This run's own mark: one that was left ends after the next may have begun.
    const mine = {};
    this.runs = mine;
    this.busy = argv;
    this.startBusy();
    this.redraw();
    const end = () => {
      if (this.runs !== mine) return;
      this.runs = undefined;
      this.leaveRunning = undefined;
      this.busy = undefined;
      this.stopBusy();
    };
    let left = false;
    const call = this.run(argv, this.io, (line) => {
      // The last line it said, drawn with the busy line; nothing once esc has left it.
      if (left || this.busy !== argv) return;
      this.busySaid = line.trim();
      if (this.busyShown) this.redraw();
    }).then((result) => {
      this.ran.push({ argv: [...argv], code: result.code });
      if (argv[0] === "doctor") this.lastDoctor = { code: result.code, at: this.io.now() };
      if (!left) this.results.push(result);
      return result;
    });
    const leaving = new Promise<never>((_done, leave) => {
      this.leaveRunning = () => {
        left = true;
        end();
        leave(new LeftRunning());
      };
    });
    // The keys after the one that asked are handled now, not once this has answered (10.2).
    this.release?.();
    try {
      const result = await Promise.race([call, leaving]);
      this.recheck();
      if (this.moved()) this.arrived(result);
      return result;
    } catch (e) {
      // Said where the person is now, and only said: what they see meanwhile is not replaced.
      if (left)
        void call.then(
          (r) => {
            if (this.stopped) return;
            this.arrived(r);
            this.recheck();
            this.redraw();
          },
          () => undefined,
        );
      throw e;
    } finally {
      end();
    }
  }

  async peek(argv: readonly string[]): Promise<RunResult> {
    // A look draws its ids apart from the session's, so the next action's are the plain command's.
    let n = 0;
    const newId = () => `00000000-0000-7000-8000-${String(++n).padStart(12, "0")}`;
    return this.run(argv, { ...this.io, newId });
  }

  // Input.

  /** Keys in flight on the main chain, and on the side chain that runs while a confirmation waits. */
  private mainActive = 0;
  private sideActive = 0;
  private side: Promise<void> = Promise.resolve();
  /** Confirmations waiting for a key: the main chain is parked on them. */
  private parked = 0;

  handleInput(data: string): void {
    // ctrl+c quits now, ahead of any key or call still being handled (9.1).
    if (matchesKey(data, "ctrl+c")) {
      // After pi-tui has finished with this input, not inside its handler.
      setImmediate(() => this.quit());
      return;
    }
    // esc while a command runs leaves it (10.2), ahead of any key not handled yet; over the
    // help or the palette it closes that first.
    if (
      this.leaveRunning !== undefined &&
      this.parked === 0 &&
      this.overlays.length === 0 &&
      matchesKey(data, "escape")
    ) {
      this.leaveRunning();
      return;
    }
    // While a confirmation waits, the action that asked is parked on the main
    // chain; the keys that answer it go on a side chain, or nothing could answer.
    this.enqueue(() => this.dispatch(data));
  }

  /**
   * Runs `work` after every key and click before it, or beside a confirmation
   * that waits. A key whose action runs a command is done with once the
   * command has begun (runNow): the next ones act while it works.
   */
  private enqueue(work: () => Promise<void>): void {
    const onSide = this.parked > 0;
    const run = () =>
      work()
        .catch((e: unknown) => {
          const said = e instanceof Error ? e.message : String(e);
          this.message = e instanceof Said ? said : `internal error: ${said}`;
        })
        .then(() => this.redraw());
    if (onSide) {
      this.sideActive++;
      this.side = this.side.then(run).finally(() => {
        this.sideActive--;
      });
    } else {
      this.mainActive++;
      this.pending = this.pending.then(() => {
        const begun = new Promise<void>((go) => {
          this.release = go;
        });
        const whole = run().finally(() => {
          this.mainActive--;
        });
        return Promise.race([whole, begun]);
      });
    }
  }

  /**
   * Resolves once every key sent so far has been handled, or is parked on a
   * confirmation that waits for the next key.
   */
  async settled(): Promise<void> {
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setImmediate(r));
      if (this.sideActive > 0) continue;
      if (this.mainActive === 0 || this.parked > 0) return;
    }
    throw new Error("the TUI did not settle");
  }

  private async dispatch(data: string): Promise<void> {
    if (this.stopped) return;
    this.message = undefined;
    if (tooSmall(this.columns, this.rows)) {
      const a = actionFor(data, "too-small", false);
      if (a === "quit" || a === "quit-now") this.quit();
      else if (a === "redraw") this.tui?.requestRender(true);
      return;
    }
    const top = this.overlays.at(-1);
    if (top !== undefined) {
      const a = actionFor(data, top.kind, top.inField());
      if (a === "quit-now") return this.quit();
      if (a !== undefined && (await top.action(a, this))) return;
      top.raw(data, this);
      return;
    }
    const screen = this.top();
    const a = actionFor(data, screen.kind, screen.inField());
    switch (a) {
      case "late":
        return this.openLate();
      case "quit-now":
      case "quit":
        // As ctrl+c does, after pi-tui has finished with this input: quitting inside it while a
        // server stops left the console closed under the quit summary (review E8.15d-2, EPIPE).
        setImmediate(() => this.quit());
        return;
      case "help":
        return this.showOverlay(new HelpOverlay(screen));
      case "palette":
        return this.showOverlay(new PaletteOverlay());
      case "workspace":
        if (screen.kind !== "workspace") this.push(new WorkspaceScreen(this));
        return;
      case "redraw":
        this.tui?.requestRender(true);
        return;
      case "copy": {
        const text = this.copyText(this.top().command(this));
        if (text === "") this.say("no command to copy on this screen");
        else this.copy(text);
        return;
      }
      case "line":
        this.toLine();
        return;
      case "back":
        if (screen.kind === "form" || screen.kind === "surface") await screen.action("leave", this);
        else if (!(await screen.action("back", this))) this.pop();
        return;
    }
    await this.counted(async () => {
      if (a !== undefined && (await screen.action(a, this))) return;
      screen.raw(data, this);
    });
  }

  /** Does what a key asks of a screen, counted as the person's own act on it (moved). */
  private async counted(act: () => unknown): Promise<void> {
    this.acted++;
    // What a key begins is measured from that key; one given while a command runs moved on from it.
    if (this.busy === undefined) this.actedBefore = this.acted;
    this.turnedAway = false;
    const acting = act();
    // Said at once or never: a key is turned away before it waits for anything.
    if (this.turnedAway) this.acted--;
    await acting;
  }

  /**
   * The mouse (docs/design/tui.md 11.1, review finding I8): the wheel moves
   * a list, a result or an overlay a line at a time; a click selects a row
   * on Home and a double click opens it. A press anywhere else is left to
   * pi-tui, whose text selection copies by the TUI's clipboard path.
   */
  private lastClick: { row: number; at: number } | undefined;

  /** Whether a mouse sequence is the TUI's own (consumed), else pi-tui's (text selection). */
  mouseInput(data: string): boolean {
    const sgr = parseSgrMouse(data);
    if (sgr === undefined || this.stopped || tooSmall(this.columns, this.rows)) return false;
    const { button, row, release } = sgr;
    if ((button & 64) !== 0) {
      const name = (button & 1) === 1 ? "down" : "up";
      this.enqueue(async () => {
        const top = this.overlays.at(-1);
        if (top !== undefined) await top.action(name, this);
        else if (WHEELED.has(this.top().kind))
          await this.counted(() => this.top().action(name, this));
      });
      return true;
    }
    const screen = this.top();
    if ((button & 3) !== 0 || (button & 32) !== 0 || this.overlays.length > 0) return false;
    if (screen.clickable?.(row) !== true) return false;
    if (!release) return true;
    const now = Date.now();
    const count = this.lastClick?.row === row && now - this.lastClick.at < 500 ? 2 : 1;
    this.lastClick = count === 2 ? undefined : { row, at: now };
    this.enqueue(async () => {
      await this.counted(() => screen.clickAt?.(row, count, this));
    });
    return true;
  }

  // Drawing.

  invalidate(): void {}

  /** The command row's text as drawn, secrets redacted. */
  private commandText(row: CommandRow): string {
    if (row.argv !== undefined) return this.shown(row.argv);
    return clean(row.text ?? "");
  }

  /** What `c` copies: the whole command, secrets included, as the person would type it. */
  private copyText(row: CommandRow): string {
    if (row.argv !== undefined) return this.line(row.argv);
    return row.copy ?? row.text ?? "";
  }

  private titleBar(width: number): string {
    const wide = width >= 120;
    const left = ` engram  ${this.top().title(this)}`;
    const log =
      wide && this.ws.server() === undefined && this.checks.logLabel
        ? `  log ${this.checks.logLabel}`
        : "";
    const connection = this.serverUp === false ? "server unreachable" : this.ws.connectionLabel();
    // The reviewer handoff is marked while it is on (docs/design/tui.md 8.8).
    const reviewer =
      this.handoff === undefined ? "" : wide ? " reviewer, for this session" : " reviewer";
    const actor = `${this.ws.actorLabel()}${reviewer} `;
    // Whom the TUI acts as always shows: a long log path goes first, then the connection
    // (the manual check of card E8.15e: a scratch log's path hid the actor in conhost).
    const right = [`${connection}${log}  ${actor}`, `${connection}  ${actor}`, actor].find(
      (r) => width - visibleWidth(left) - visibleWidth(r) >= 2,
    );
    const text =
      right === undefined
        ? left
        : `${left}${" ".repeat(width - visibleWidth(left) - visibleWidth(right))}${right}`;
    return this.theme.reverse(fit(text, width));
  }

  private commandRow(width: number): string {
    if (this.busy !== undefined) return middleCut(`$ ${this.shown(this.busy)}   working`, width);
    const row = this.top().command(this);
    const text = this.commandText(row);
    if (text === "") return row.note === undefined ? "" : cut(`$ ${row.note}`, width);
    const tail = [
      row.exit === undefined ? "" : `   exit ${row.exit}`,
      row.note === undefined ? "" : `  ${row.note}`,
    ].join("");
    const room = Math.max(10, width - 2 - visibleWidth(tail));
    return fit(`$ ${cutAround(text, room, "<here>")}${tail}`, width);
  }

  private hintsRow(width: number): string {
    if (this.message !== undefined) return cut(` ${this.message}`, width);
    // The one key that acts on a command under way, once it has said that it works (10.2).
    if (this.busyShown && this.leaveRunning !== undefined)
      return cut(" keys act while it runs   esc goes on without it", width);
    const screen = this.top();
    const own = screen.hints(this);
    const back = screen.kind === "loop" ? "esc Home" : "esc back";
    // The help key first, so a narrow row never cuts it off (verification E8.15b-29);
    // in a text field only keys that type nothing act, so those are named (review I7, I9).
    if (screen.inField())
      return cut(` ctrl+g help  ${own}  alt+c copy  alt+p commands  ${back}`, width);
    const end = screen.kind === "home" || screen.kind === "first-run" ? "q quit" : back;
    return cut(` ? help  ${own}  ; commands  ${end}`, width);
  }

  render(width: number): string[] {
    const height = this.rows;
    if (tooSmall(width, height)) {
      const row = this.top().command(this);
      return tooSmallLines(width, height, this.commandText(row) || "engram --help").map((l) =>
        fit(l, width),
      );
    }
    const body = rows(this.top().render(this, width, height - 3), height - 3, width);
    // A call running for BUSY_AFTER_MS says so in the pane's last row (10.2).
    if (this.busyShown && this.busy !== undefined && body.length > 0)
      body[body.length - 1] = this.busyLine(width);
    let frame = [this.titleBar(width), ...body, this.commandRow(width), this.hintsRow(width)];
    for (const o of this.overlays) {
      const w = Math.max(20, o.width(width));
      const lines = o.render(this, w, height - 4);
      const row = Math.max(1, Math.floor((height - lines.length) / 2));
      const col = Math.max(0, Math.floor((width - w) / 2));
      frame = overlay(frame, lines, row, col, w, width);
    }
    return frame.slice(0, height);
  }
}

export interface Session {
  app: App;
  tui: TuiAltScreen;
}

/** Starts the TUI on a terminal: the alternate screen, the mouse unless --no-mouse. */
/**
 * pi-tui's alternate screen scrolls its own viewport on pgup, pgdn and the
 * rest; the TUI draws exactly one screen, so those keys belong to its
 * screens (review finding I3). The editing and list bindings stay pi-tui's.
 */
function keepScrollKeys(): void {
  const none = Object.fromEntries(
    Object.keys(TUI_KEYBINDINGS)
      .filter((k) => k.startsWith("tui.altScreen."))
      .map((k) => [k, []]),
  );
  setKeybindings(new KeybindingsManager(TUI_KEYBINDINGS, none));
}

/** How long the colour query waits for the terminal's answer (11.3). */
export const COLOR_QUERY_MS = 500;

/** Where startTui keeps a terminal's own start. */
const OWN_START = Symbol("engram tui: the terminal's own start");

export function startTui(o: StartOptions): Session {
  keepScrollKeys();
  const app = new App(o);
  // pi-tui hands mouse events to layout nodes only, and its alternate screen
  // reads them before any input listener; so the App reads the ones it takes
  // from the terminal first, and every other byte goes on to pi-tui (review I8).
  // The terminal's own start, kept once: line mode's `screen` starts the TUI again on the same
  // terminal (card E8.15e), and the stopped App must not stay in the input path.
  const t = o.terminal as Terminal & { [OWN_START]?: Terminal["start"] };
  t[OWN_START] ??= o.terminal.start.bind(o.terminal);
  const start = t[OWN_START];
  // The terminal's background (11.3), asked with OSC 11 when no flag, NO_COLOR or COLORFGBG
  // chose a palette. Its answer is read here, before pi-tui, whenever it comes: through
  // Windows' pseudoconsole the device attributes that end pi-tui's own colour query can
  // arrive first (the manual check of card E8.15e). An answer is never typed into the TUI.
  let asking = app.theme.palette === "unknown";
  o.terminal.start = (onInput, onResize) =>
    start((data) => {
      const answer = backgroundAnswer(data);
      if (answer !== undefined) {
        if (asking && answer.rgb !== undefined) {
          const scheme = schemeOfBackground(answer.rgb);
          if (scheme !== undefined) app.setScheme(scheme);
        }
        asking = false;
        return;
      }
      if (!app.mouseInput(data)) onInput(data);
    }, onResize);
  const tui = new TuiAltScreen(o.terminal, false, undefined, {
    mouse: o.options.mouse,
    copySelection: async (text) => {
      const m = await app.clipboard.copy(text);
      app.say(m);
      return true;
    },
  });
  app.tui = tui;
  tui.addChild(app);
  tui.setFocus(app);
  tui.start();
  // The terminal's background, when no flag, NO_COLOR or COLORFGBG chose a palette (11.3):
  // A terminal that does not answer within COLOR_QUERY_MS keeps the bold, colourless symbols.
  if (asking) {
    o.terminal.write(BACKGROUND_QUERY);
    app.timersOf().later(() => {
      asking = false;
    }, COLOR_QUERY_MS);
  }
  o.io.stop?.addEventListener("abort", () => app.quit(), { once: true });
  return { app, tui };
}

/**
 * A command line as the TUI draws or prints it (review finding I4): every
 * URL in it redacted as the CLI redacts a log's label (its userinfo and
 * secret query values), and no control character. `c` copies it whole.
 */
export function shownLine(argv: readonly string[], shell: Shell): string {
  let text = commandLine(argv, shell);
  for (const word of argv) if (word.includes("://")) text = redactSecrets(text, word);
  return clean(text);
}
