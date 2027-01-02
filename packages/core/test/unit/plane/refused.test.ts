// What a surface whose screen anyone may see says of the records the policy
// keeps out of the log (plane/refused.ts; card GV54, item 20, and its review).
import { expect, test } from "vitest";
import { refusedWords } from "../../../src/plane/refused.ts";

const denial = (policy_id: string) => ({
  ...{ item_id: "i", key: "secret plans.md", reason: "holds 4417", policy_id },
});

test("says how many and under which rules, new and standing, from the counts alone", () => {
  expect(refusedWords({ denials: [], refused_by_rule: {} })).toBeUndefined();
  const words = refusedWords({
    denials: [denial("b/rule"), denial("a/rule")],
    refused_by_rule: { "b/rule": 9_998 },
  });
  expect(words).toBe(
    "10000 records of the memory store were refused when last judged: 1 under a/rule, 9999 under b/rule; until their content changes and they are judged again, memory holds an earlier version or none",
  );
  expect(words).not.toMatch(/plans|4417/);
});

test("a rule named by a policy file cannot drive a terminal or begin a line", () => {
  const words = refusedWords({
    denials: [denial("x\u001b[2J\nengram serve: fine\u2028\u202e/write/team")],
    refused_by_rule: {},
  }) as string;
  expect(words).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
});
