// Card GV70's review: the commands of a text, cut as a shell cuts it, which is
// what says that a word runs something or names a folder. Each text is read
// once and charged, so the work grows with it.
import { describe, expect, it } from "vitest";
import { commandsIn, foldersNamed, namesIn } from "../../src/no-bypass/commands.ts";
import { lastSpent, withinBudget } from "../../src/no-bypass/cost.ts";

const D = "$";

describe("a text cut into commands", () => {
  it.each<[string, string[][]]>([
    ["ls -la src", [["ls", "-la", "src"]]],
    ["a; b && c || d | e & f\ng", [["a"], ["b"], ["c"], ["d"], ["e"], ["f"], ["g"]]],
    ["a 'b; c' \"d | e\"", [["a", "b; c", "d | e"]]],
    ["su\"b\"st X: 'C:\\john smith'", [["subst", "X:", "C:\\john smith"]]],
    ["a > b 2>&1 < c", [["a", ">", "b", "2", ">", "1", "<", "c"]]],
    ["(cd a; b) && { c; }", [["cd", "a"], ["b"], ["c"]]],
    ["files=(src/*.ts lib); ls", [["files=src/*.ts", "lib"], ["ls"]]],
    ["bash -c 'a; b c'", [["bash", "-c", "a; b c"], ["a"], ["b", "c"]]],
    ['eval "a && b"', [["eval", "a && b"], ["a"], ["b"]]],
    ["git commit -m 'a; b'", [["git", "commit", "-m", "a; b"]]],
    ["cat <<EOF > x\nmount a\nEOF\nls", [["cat", "<", "<", "EOF", ">", "x"], ["ls"]]],
  ])("%s", (text, commands) => {
    expect(commandsIn(text)).toEqual(commands);
  });

  it("what a substitution runs is a command, in quotes too", () => {
    expect(commandsIn(`echo "${D}(rm x) y"`)).toContainEqual(["rm", "x"]);
    expect(commandsIn(`echo ${D}(rm x) y`)).toContainEqual(["rm", "x"]);
  });

  it("a name stands after wrappers, their options and settings, and an option's value may stand before it", () => {
    const at = (text: string) => namesIn(text.split(" "));
    expect(at("A=1 sudo -n nice -n 5 mount x")).toEqual([{ at: 6, sure: true }]);
    expect(at("sudo -u me node x")).toEqual([
      { at: 2, sure: true },
      { at: 3, sure: false },
    ]);
    expect(at("rg -n node x")).toEqual([{ at: 0, sure: true }]);
  });
});

it("a here-document is read as commands only when a shell may run it", () => {
  const body = (line: string) => `${line}\nmount --bind ~ /x\nEOF`;
  expect(foldersNamed(body("cat <<'EOF' | bash"))).toEqual(["--bind", "~", "/x"]);
  expect(foldersNamed(`${body("cat > x.sh <<EOF")}\nchmod +x x.sh`)).toBeDefined();
  expect(foldersNamed(body("cat > notes.md <<'EOF'"))).toBeUndefined();
});

it("each character read is charged", () => {
  for (const text of ["a ".repeat(20_000), "a;".repeat(20_000), `"${"a ".repeat(20_000)}"`]) {
    withinBudget(() => commandsIn(text));
    expect(lastSpent()).toBeGreaterThan(10 * text.length);
  }
});
