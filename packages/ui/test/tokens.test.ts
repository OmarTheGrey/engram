// Card GV24: style.css declares the console's colour tokens exactly as
// packages/view/src/tokens.ts states them, in light and in dark, so the
// contrast checked there is the contrast the page shows. The console's
// stylesheet uses colours only through those tokens.
import { readFileSync } from "node:fs";
import { CSS_VAR, DARK, LIGHT, type Palette } from "@engram/view";
import { describe, expect, test } from "vitest";

const STYLE = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const CONSOLE = readFileSync(new URL("../src/console.css", import.meta.url), "utf8");

/** The custom properties declared in one block of CSS. */
function declared(block: string): Map<string, string> {
  return new Map(
    [...block.matchAll(/(--c-[a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(
      (m) => [m[1] as string, (m[2] as string).toLowerCase()] as const,
    ),
  );
}

function expected(p: Palette): Map<string, string> {
  return new Map(
    (Object.keys(CSS_VAR) as (keyof Palette)[]).map(
      (k) => [CSS_VAR[k], p[k].toLowerCase()] as const,
    ),
  );
}

describe("card GV24: the stylesheet's tokens", () => {
  const dark = STYLE.indexOf("@media (prefers-color-scheme: dark)");
  test("the light block declares every token as tokens.ts does", () => {
    expect(declared(STYLE.slice(0, dark))).toEqual(expected(LIGHT));
  });

  test("the dark block declares every token as tokens.ts does", () => {
    const end = STYLE.indexOf("\n}\n", STYLE.indexOf(":root", dark));
    expect(declared(STYLE.slice(dark, end))).toEqual(expected(DARK));
  });

  test("the console's stylesheet names no colour of its own, only tokens", () => {
    // A hex colour or a named colour in a declaration; rgb() is allowed only
    // for the palette's backdrop, which is a scrim, not a colour of the palette.
    const hex = [...CONSOLE.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0]);
    expect(hex).toEqual([]);
    const rgb = [...CONSOLE.matchAll(/rgb\([^)]*\)/g)].map((m) => m[0]);
    expect(rgb).toEqual(["rgb(15 17 21 / 45%)"]);
    expect(CONSOLE).not.toMatch(/gradient\(/);
  });
});
