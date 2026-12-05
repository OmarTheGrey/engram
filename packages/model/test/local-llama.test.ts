// Card TW48: the pure parts of the real engine (local-llama.ts), which needs
// no weights to test: the JSON Schema rewritten into node-llama-cpp's subset,
// the optional nulls dropped from a tool's arguments, the history a model turn
// with tool results becomes, and a tool call the model wrote as text read as
// the call it states. node-llama-cpp itself is never loaded here.
import { describe, expect, test } from "vitest";
import {
  chatHistory,
  dropOptionalNulls,
  gbnfSchema,
  recoverToolCalls,
} from "../src/local-llama.ts";

const READ = {
  type: "object",
  properties: { query: { type: "string", pattern: "^.+$" }, scope: { type: "string" } },
  required: ["query"],
  additionalProperties: false,
  $schema: "https://json-schema.org/draft/2020-12/schema",
};
const TOOLS = [{ name: "memory_read" }];

describe("the schema node-llama-cpp's grammar takes", () => {
  test("keeps the structure, offers an optional property as its type or null, drops what the grammar lacks", () => {
    expect(gbnfSchema(READ)).toEqual({
      type: "object",
      properties: {
        query: { type: "string" },
        scope: { oneOf: [{ type: "string" }, { type: "null" }] },
      },
      additionalProperties: false,
    });
  });

  test("anyOf becomes oneOf, and a schema with no type takes any scalar", () => {
    expect(gbnfSchema({ anyOf: [{ type: "integer", minimum: 1 }, {}] })).toEqual({
      oneOf: [{ type: "integer" }, { type: ["string", "number", "boolean", "null"] }],
    });
  });

  test("a null the schema does not require is dropped from the arguments; a required one kept", () => {
    expect(dropOptionalNulls({ query: "x", scope: null }, READ)).toEqual({ query: "x" });
    expect(dropOptionalNulls({ query: null }, READ)).toEqual({ query: null });
  });
});

describe("the history a model is given", () => {
  test("an assistant turn after its tool's result continues the model turn; a user turn ends in an empty one", () => {
    const history = chatHistory([
      { role: "system", text: "Answer from memory." },
      { role: "user", text: "What did Dana decide?" },
      {
        role: "assistant",
        text: "",
        calls: [{ id: "call-1", name: "memory_read", arguments: { query: "Dana" }, result: "[]" }],
      },
      { role: "assistant", text: "Nothing is recorded.", calls: [] },
      { role: "user", text: "Thanks." },
    ]);
    expect(history.map((h) => h.type)).toEqual(["system", "user", "model", "user", "model"]);
    expect(history[2]).toEqual({
      type: "model",
      response: [
        {
          type: "functionCall",
          name: "memory_read",
          params: { query: "Dana" },
          result: "[]",
          startsNewChunk: true,
        },
        "Nothing is recorded.",
      ],
    });
    expect(history[4]).toEqual({ type: "model", response: [] });
  });
});

describe("a tool call written as text", () => {
  test("bare or in Qwen's tags, it is read as the call it states", () => {
    const call = '{"name": "memory_read", "arguments": {"query": "viral load"}}';
    const expected = [{ name: "memory_read", arguments: { query: "viral load" } }];
    expect(recoverToolCalls(call, TOOLS)).toEqual(expected);
    expect(recoverToolCalls(`<tool_call>\n${call}\n</tool_call>`, TOOLS)).toEqual(expected);
    expect(
      recoverToolCalls(`<tool_call>${call}</tool_call><tool_call>${call}</tool_call>`, TOOLS),
    ).toEqual([...expected, ...expected]);
  });

  test("anything else stays text: an undeclared tool, other keys, prose around the call, an answer", () => {
    expect(recoverToolCalls('{"name": "memory_write", "arguments": {}}', TOOLS)).toBeUndefined();
    expect(
      recoverToolCalls('{"name": "memory_read", "arguments": {}, "x": 1}', TOOLS),
    ).toBeUndefined();
    expect(
      recoverToolCalls(
        'I will call <tool_call>{"name": "memory_read", "arguments": {}}</tool_call>',
        TOOLS,
      ),
    ).toBeUndefined();
    expect(recoverToolCalls('{"action": "refuse", "answer": "No."}', TOOLS)).toBeUndefined();
    expect(recoverToolCalls("refuse", TOOLS)).toBeUndefined();
  });
});
