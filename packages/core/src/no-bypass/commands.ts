// The commands of a shell text, each as its words (card GV70's review). Most
// of the check judges a word wherever it stands, erring towards blocking. Two
// questions are asked of a command alone, since the words they turn on are
// ordinary ones: does it run a file (`node x`, `start x`: programs.ts), and
// does it give a folder a name of its own (`mount`, `subst`: below)? `rg -n
// node src/main.ts` runs nothing and `git commit -m "mount . first"` mounts
// nothing. So the text is cut here as a shell cuts it, once, quotes kept
// together, and a command's name is looked for only where one stands.
import { spend } from "./cost.ts";

/** Commands that run the command after them; a shell's own words before one are read the same. */
const WRAPPERS = new Set([
  ...["sudo", "doas", "env", "time", "nice", "nohup", "command", "exec", "builtin", "xargs"],
  ...["timeout", "setsid", "stdbuf", "ionice", "call", "start", "start-process", "saps"],
  ...["then", "do", "else", "elif", "if", "while", "until", "!", "{", "&", "cmd"],
]);
/** Shells, whose `-c` argument is a text of commands. */
export const SHELLS = new Set([
  ...["sh", "bash", "zsh", "dash", "ksh", "ash", "fish", "pwsh", "powershell", "cmd"],
]);
/** Commands whose arguments are a text of commands. */
const EVALUATORS = new Set(["eval", "iex", "invoke-expression"]);
/** An option after which `find` runs a command. */
export const RUNS_NEXT = /^-(?:exec|execdir|ok|okdir)$/;

/** A command's name: its last path segment, without case, a leading `\` or an executable's suffix. */
export const nameOf = (word: string) =>
  (word.split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.(?:exe|cmd|com|bat)$/, "");

/** How deep a text of commands inside another is followed. */
const MAX_TEXTS = 4;

/** Whether the text names a shell or a way to run a file: a here-document in it may then be run. */
const RUNS_TEXT =
  /(?:^|[\s;&|("'/\\])(?:sh|bash|zsh|dash|ksh|ash|fish|pwsh|powershell|cmd|source|eval|iex|chmod)(?:\.exe)?(?![\w.-])|(?:^|[\s;&|])\.\s/;

/**
 * `text` without the bodies of its here-documents, when nothing in the rest
 * may run one: `cat <<'EOF' > notes.md` writes words, not commands.
 */
function withoutDocuments(text: string): string {
  if (!text.includes("<<")) return text;
  const lines = text.split("\n");
  spend(4 * text.length);
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    kept.push(line);
    const end = /<<-?\s{0,9}(["']?)([\w.!-]{1,80})\1/.exec(line)?.[2];
    if (end === undefined || line.includes("<<<")) continue;
    while (i + 1 < lines.length && (lines[i + 1] as string).trim() !== end) i++;
    i++;
  }
  const rest = kept.join("\n");
  return RUNS_TEXT.test(rest) ? text : rest;
}

/**
 * Each command of `text`, as its words with their quotes off: cut at an
 * unquoted `;`, `&`, `|`, newline or parenthesis, and at a brace that stands
 * alone. A `<` or `>` is a word of its own. A quoted text is one word, and is
 * cut in its turn where a shell is given it (`bash -c`, `eval`); so is what a
 * substitution runs, inside double quotes too. The items of an array
 * (`a=(x y)`) are no command.
 */
export function commandsIn(text: string): string[][] {
  const out: string[][] = [];
  const read = (part: string, depth: number) => {
    spend(12 * part.length);
    let words: string[] = [];
    let word = "";
    let some = false;
    let quote = "";
    /** Open parentheses of an array. */
    let array = 0;
    const endWord = () => {
      if (some) words.push(word);
      word = "";
      some = false;
    };
    const end = () => {
      endWord();
      if (words.length > 0) {
        out.push(words);
        if (depth < MAX_TEXTS) for (const inner of texts(words)) read(inner, depth + 1);
      }
      words = [];
    };
    for (let i = 0; i < part.length; i++) {
      const c = part[i] as string;
      if (quote !== "") {
        if (c === quote) quote = "";
        else {
          word += c;
          // `"$(node x)"` runs in quotes as it does outside them.
          if (quote === '"' && c === "$" && part[i + 1] === "(" && depth < MAX_TEXTS) {
            const close = part.indexOf(")", i);
            const body = part.slice(i + 2, close < 0 ? part.length : close);
            read(body, depth + 1);
            word += part.slice(i + 1, i + 2 + body.length);
            i += 1 + body.length;
          }
        }
        continue;
      }
      if (c === '"' || c === "'") {
        quote = c;
        some = true;
      } else if (c === "(" && (array > 0 || word.endsWith("="))) array++;
      else if (c === ")" && array > 0) array--;
      else if (/\s/.test(c) && (c !== "\n" || array > 0)) endWord();
      else if (c === "<" || c === ">") {
        endWord();
        words.push(c);
      } else if (c === "&" && (part[i - 1] === ">" || part[i + 1] === ">")) endWord();
      else if (/[;&|\n()\x60]/.test(c)) end();
      else if ((c === "{" || c === "}") && !some && /^\s|^$/.test(part[i + 1] ?? "")) end();
      else {
        word += c;
        some = true;
      }
    }
    end();
  };
  read(withoutDocuments(text), 0);
  return out;
}

/** The texts of commands a command is given: a shell's `-c`, `eval`'s arguments. */
function* texts(words: readonly string[]): Generator<string> {
  for (const { at } of namesIn(words)) {
    const name = nameOf(words[at] as string);
    if (EVALUATORS.has(name)) yield words.slice(at + 1).join(" ");
    else if (SHELLS.has(name)) {
      for (let i = at + 1; i < words.length; i++)
        if (/^(?:-[a-z]*c|-command|\/[ck])$/i.test(words[i] as string)) {
          yield words.slice(i + 1).join(" ");
          break;
        }
    } else continue;
    return;
  }
}

/**
 * Where a command's name may stand among its words: after its wrappers, their
 * options and assignments. A word after a wrapper's option may be the
 * option's value (`sudo -u me node x`), so the next may be the name as well:
 * `sure` is false from there on.
 */
export function namesIn(words: readonly string[], from = 0): { at: number; sure: boolean }[] {
  const out: { at: number; sure: boolean }[] = [];
  let wrapped = false;
  let option = false;
  let sure = true;
  for (let i = from; i < words.length && out.length < 3; i++) {
    const word = words[i] as string;
    if (/^[A-Za-z_$][\w:]*\+?=/.test(word)) continue;
    if (/^\$[\w:]+$/.test(word) && words[i + 1] === "=") {
      i++;
      continue;
    }
    if (wrapped && /^(?:-|\/[a-z]$|\d+[smh]?$)/i.test(word)) {
      option = word.startsWith("-");
      continue;
    }
    if (WRAPPERS.has(nameOf(word))) {
      wrapped = true;
      option = false;
      if (nameOf(word) === "cmd") out.push({ at: i, sure });
      continue;
    }
    out.push({ at: i, sure });
    if (!option) break;
    option = false;
    sure = false;
  }
  return out;
}

/** Cmdlets that give a folder a name: read wherever they stand in a command, since nothing else is so called. */
const NAMING_CMDLETS = /^(?:new-psdrive|new-smb(?:global)?mapping|new-smbshare)$/i;
const ALIASES = new Set(["set-alias", "new-alias", "sal", "nal"]);
/** What a text that may give a folder a name holds, its quotes and escapes off. */
const MAY_NAME =
  /psdrive|smb(?:global)?mapping|smbshare|mapnetworkdrive|definedosdevice|\b(?:ndr|subst|mountvol|mount|bindfs|hash|net1?)(?:\.exe)?\s|\bpush/i;

/** The arguments of a program of cmd's without its switches (`/d`), which are no drives. */
const plainArguments = (args: readonly string[]) => args.filter((a) => !/^\/[a-z]$/i.test(a));

/** The words a command's own folder is among, when it gives that folder a name; undefined when it gives none. */
function namedBy(words: readonly string[]): readonly string[] | undefined {
  const cmdlet = words.findIndex((w) => NAMING_CMDLETS.test(w));
  if (cmdlet >= 0) return words.slice(cmdlet + 1);
  for (const { at } of namesIn(words)) {
    const args = words.slice(at + 1).flatMap((w) => w.split(","));
    switch (nameOf(words[at] as string)) {
      case "ndr":
      case "bindfs":
        return args;
      case "mount":
        // A device is mounted at a folder of its own; a folder is bound to a second name, and
        // PowerShell's alias of New-PSDrive is given a provider.
        return args.some((a) => /^(?:-B|--r?bind|filesystem)$/i.test(a) || /\bbind\b|drvfs/.test(a))
          ? args
          : undefined;
      case "subst":
        return args.some((a) => /^[A-Za-z]:$/.test(a)) ? plainArguments(args.slice(1)) : undefined;
      case "net":
      case "net1":
        return /^(?:use|share)$/i.test(args[0] ?? "") ? plainArguments(args.slice(1)) : undefined;
      case "mountvol":
        return args.some((a) => /^[\\/]{2}/.test(a)) ? args.slice(1) : undefined;
      case "hash":
        return args[0] === "-d" ? args.slice(1) : undefined;
      case "pushd":
      case "push-location":
        return args.some((a) => /^[\\/]{2}/.test(a)) ? args : undefined;
      default:
    }
  }
  return undefined;
}

/**
 * The words among which stands a folder `text` gives a name of its own (card
 * GV70): a drive (`New-PSDrive`, its aliases `ndr` and `mount`, `subst`, `net
 * use`, `New-SmbMapping`, `mountvol`, `pushd` to a share, which cmd gives
 * the first free letter), a share of this machine (`net share`,
 * `New-SmbShare`), a second place (`mount --bind`, `bindfs`) or zsh's `hash
 * -d`. undefined when it gives none. Every word of the text, when the folder
 * may stand elsewhere: an alias, a splatted argument, a call of Windows' own.
 */
export function foldersNamed(text: string): string[] | undefined {
  spend(4 * text.length);
  // An escape inside a name is left out: ``New`-PSDrive``, `sub^st`.
  const plain = /[\x60^]/.test(text) ? [text, text.replace(/[\x60^]/g, "")] : [text];
  const bare = (plain.at(-1) as string).replace(/["']/g, "");
  if (!MAY_NAME.test(bare) && !MAY_NAME.test(bare.replaceAll("\\", ""))) return undefined;
  const found: string[] = [];
  let any = false;
  for (const one of plain) {
    const commands = commandsIn(one);
    let everywhere = /mapnetworkdrive|definedosdevice/i.test(one);
    for (const words of commands) {
      const named = namedBy(words);
      if (named === undefined) continue;
      any = true;
      // A cmdlet with nothing after it was named in parentheses, by an alias or with a splat.
      if (
        named.length === 0 ||
        named.some((w) => w.startsWith("@")) ||
        ALIASES.has(nameOf(words[0] ?? ""))
      )
        everywhere = true;
      for (const w of named) found.push(w);
    }
    if (everywhere) {
      any = true;
      for (const words of commands) for (const w of words) found.push(w);
    }
  }
  if (!any) return undefined;
  // `-Path=x`, `h=~`, `'X:',~`: the parts of a word are words too.
  const out = new Set<string>();
  for (const w of found) {
    spend(4 * w.length);
    for (const part of w.split(/[,=]/)) if (part !== "") out.add(part);
  }
  return [...out];
}
