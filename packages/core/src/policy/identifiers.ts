// The identifier packs (card TW47, ADR 0039's amendment of 2026-12-06):
// check-digit detectors for national identifiers the personal-data guard of
// policy/secrets.ts did not hold, each a row of that guard's table that joins
// it only when the policy's `content_guards.identifier_packs` names its pack.
// A row holds a number only when its check digit validates, so a random digit
// string of the same shape passes; the guard's tiers decide the rest. A
// BLOCK-tier row (two check digits, or a check character over a structure
// random text rarely has) denies under `pii: block`; a REVIEW-tier row (one
// check digit over a plain digit run, which about one random number in ten
// passes) holds. Nothing is redacted: a hold's reason names the row's kind,
// which begins with its pack, and the match's length (decision 4).
//
// What the guard already holds stays its own, so nothing here duplicates it:
// payment cards by Luhn and IBANs by mod 97 (`luhn`, `ibanMod97`), the US SSN
// and ITIN, the UK National Insurance number and the Spanish DNI. Doppelganger's
// format-only rows (India's PAN, Singapore's phone, postcode, UEN and partial
// NRIC) and Malaysia's MyKad (a date and a place code, no check digit) are left
// out: a pack is held by its check digit or not at all. Egypt's national
// number has no pack: its check digit has no primary source this card could
// read (docs/log/2026-12-06-tw47-finding-egyptian-national-id.md).
//
// Ported under ADR 0037 and ADR 0064 (docs/absorbed.md has the row; NOTICE the
// notice the licence asks for):
//
// - Ported from Doppelganger (https://github.com/NotYuSheng/Doppelganger),
//   ingest/redaction/checksums.py, br.py, ca.py, cn.py, in_.py and sg.py at
//   commit 681ab52c4338216b3c943ea8eeb857772411c2ad, Copyright (c) 2025 Ong Yu
//   Sheng, MIT License: the Verhoeff tables and check, the CPF, SIN, resident
//   identity number and NRIC or FIN validators, and each detector's pattern.
//   Modified: TypeScript; the patterns compiled with the `g` and `d` flags as
//   the guard's are; the Luhn of the SIN validator is the nine-digit form
//   inline rather than the guard's `luhn`, which needs thirteen digits; the
//   MOD 11-2 check character computed by `mod11_2`; each detector's precision
//   tier mapped to the guard's tiers (high to block, standard to review);
//   the Aadhaar, SIN and resident identity patterns bounded against letters
//   and against a neighbouring digit group, so a hex run, a UUID's last group
//   or one group of a longer grouped number is not matched (the review of
//   card TW47, S1 and S2); every row reads the content folded
//   (./fold.ts: NFKC, format characters out, every script's digits as
//   ASCII), so a no-break space groups as a space and a fullwidth or
//   Arabic-Indic number is held; the Aadhaar and SIN rows take dotted and
//   plain forms, a CPF also plain or grouped by spaces (a review), and a
//   resident identity number grouped by spaces, each grouped form one
//   separator throughout (card TW47's second review); no detector registry,
//   no locale selection and no redaction.
import type { IdentifierPack as IdentifierPackSchema } from "../schema.ts";
import type { GuardRule, Tier } from "./secrets.ts";

/** A pack's name, as `content_guards.identifier_packs` lists it. */
type IdentifierPack = (typeof IdentifierPackSchema)["options"][number];

const digitsOf = (value: string) => [...value].filter((c) => c >= "0" && c <= "9").join("");

// Verhoeff (the dihedral group D5), as India's Aadhaar uses it: the
// multiplication table D and the permutation table P (Doppelganger's _V_D and
// _V_P).
const V_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
] as const;
const V_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
] as const;

/** The Verhoeff check over the digits of `value`, its check digit last; catches every single-digit and adjacent transposition error. */
export function verhoeff(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length === 0) return false;
  let c = 0;
  for (const [i, ch] of [...digits].reverse().entries())
    c = (V_D[c] as readonly number[])[
      (V_P[i % 8] as readonly number[])[Number(ch)] as number
    ] as number;
  return c === 0;
}

const MOD11_2_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2] as const;
const MOD11_2_CHECK = "10X98765432";

/** The ISO 7064 MOD 11-2 check character of seventeen digits (GB 11643-1999), or null for anything else. */
export function mod11_2(seventeen: string): string | null {
  if (!/^\d{17}$/.test(seventeen)) return null;
  let total = 0;
  for (const [i, ch] of [...seventeen].entries())
    total += Number(ch) * (MOD11_2_WEIGHTS[i] as number);
  return MOD11_2_CHECK[total % 11] as string;
}

/** Whether `year`, `month` and `day` name a day of the Gregorian calendar. */
function realDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= days;
}

/** China's resident identity number: a real birth date between 1900 and 2100, and its MOD 11-2 check character; spaces between its groups are read past. */
export function residentIdValid(value: string): boolean {
  const s = value.replace(/\s/g, "").toUpperCase();
  if (s.length !== 18) return false;
  const year = Number(s.slice(6, 10));
  if (year < 1900 || year > 2100) return false;
  if (!realDate(year, Number(s.slice(10, 12)), Number(s.slice(12, 14)))) return false;
  return mod11_2(s.slice(0, 17)) === s[17];
}

/** Brazil's CPF: eleven digits, not one digit repeated, both mod 11 check digits over descending weights. */
export function cpfValid(value: string): boolean {
  const d = [...digitsOf(value)].map(Number);
  if (d.length !== 11 || new Set(d).size === 1) return false;
  for (const n of [9, 10]) {
    let total = 0;
    for (let i = 0; i < n; i++) total += (d[i] as number) * (n + 1 - i);
    const check = 11 - (total % 11);
    if ((check >= 10 ? 0 : check) !== d[n]) return false;
  }
  return true;
}

/** Canada's SIN: nine digits, never starting 0 or 8 (never assigned), Luhn over the nine. */
export function sinValid(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length !== 9 || digits[0] === "0" || digits[0] === "8") return false;
  let sum = 0;
  for (const [i, ch] of [...digits].reverse().entries()) {
    const d = Number(ch);
    const twice = d * 2;
    sum += i % 2 === 1 ? (twice > 9 ? twice - 9 : twice) : d;
  }
  return sum % 10 === 0;
}

const NRIC_WEIGHTS = [2, 7, 6, 5, 4, 3, 2] as const;
const ST_SUFFIX = "JZIHGFEDCBA";
const FG_SUFFIX = "XWUTRQPNMLK";
const M_SUFFIX = "KLJNPQRTUWX";

/**
 * Singapore's NRIC or FIN: a series letter (S, T, F, G or M), seven digits and
 * its check letter; the M series by GovTech FormSG's rule, as Doppelganger
 * cites it.
 */
export function nricValid(value: string): boolean {
  const s = value.trim().toUpperCase();
  if (s.length !== 9) return false;
  const prefix = s[0] as string;
  const digits = s.slice(1, 8);
  const suffix = s[8];
  if (!"STFGM".includes(prefix) || !/^\d{7}$/.test(digits)) return false;
  let total = 0;
  for (const [i, ch] of [...digits].entries()) total += Number(ch) * (NRIC_WEIGHTS[i] as number);
  if (prefix === "M") return M_SUFFIX[11 - ((total + 3) % 11) - 1] === suffix;
  if (prefix === "T" || prefix === "G") total += 4;
  return (prefix === "S" || prefix === "T" ? ST_SUFFIX : FG_SUFFIX)[total % 11] === suffix;
}

const row = (
  kind: string,
  tier: Tier,
  pattern: RegExp,
  validate: (value: string) => boolean,
): GuardRule => ({
  kind: `pii/${kind}`,
  guard: "pii",
  tier,
  pattern: new RegExp(pattern.source, `${pattern.flags.replace(/[gd]/g, "")}gd`),
  validate: (value) => validate(value),
  // Every pack row reads the content folded (policy/fold.ts): a number in
  // fullwidth or Arabic-Indic digits, or grouped by a no-break space, is the
  // same number (card TW47's review).
  fold: true,
});

/**
 * Each pack's rows, in the order they join the personal-data rules. Every
 * row reads the folded content, so a separator written as a no-break space
 * is a space here. A grouped form takes one separator throughout (`\1`), so
 * `2345 6789-0124` is not read as one number; and none is one group of a
 * longer grouped number (`1 130 421 985`), nor a run inside a word, a hex
 * run or a hyphenated or underscored name (a UUID's last group).
 */
export const IDENTIFIER_PACK_RULES: Readonly<Record<IdentifierPack, readonly GuardRule[]>> = {
  br: [
    // The punctuated form, two check digits over a shape random text rarely
    // has: a block.
    row("br-cpf", "block", /(?<![\d.])\d{3}\.\d{3}\.\d{3}-\d{2}(?![\d-])/, cpfValid),
    // Eleven plain digits, or grouped 3-3-3-2 by spaces: one random run in a
    // hundred passes both check digits, and a Brazilian mobile number is also
    // eleven digits, so a review.
    row(
      "br-cpf",
      "review",
      /(?<![\dA-Za-z_.-]|\d[ .-])\d{3}( ?)\d{3}\1\d{3}[ -]?\d{2}(?![\dA-Za-z_]|[ .-]\d)/,
      cpfValid,
    ),
  ],
  // Nine digits, grouped 3-3-3 by spaces, hyphens or stops, or plain; one
  // Luhn digit over nine digits is a review.
  ca: [
    row(
      "ca-sin",
      "review",
      /(?<![\dA-Za-z_-]|\d[ .-])\d{3}([ .-]?)\d{3}\1\d{3}(?![\dA-Za-z_-]|[ .-]\d)/,
      sinValid,
    ),
  ],
  // A real birth date inside it and the check character; plain, or grouped
  // by spaces (6-8-4 or 6-4-4-4).
  cn: [
    row(
      "cn-resident-id",
      "block",
      /(?<![\dA-Za-z]|\d )[1-9]\d{5} ?\d{4} ?\d{4} ?\d{3}[\dX](?![\dA-Za-z]| \d)/i,
      residentIdValid,
    ),
  ],
  // Twelve digits, first 2 to 9, plain or grouped 4-4-4 by spaces, hyphens
  // or stops; one Verhoeff digit is a review.
  in: [
    row(
      "in-aadhaar",
      "review",
      /(?<![\dA-Za-z_-]|\d[ .-])[2-9]\d{3}([ .-]?)\d{4}\1\d{4}(?![\dA-Za-z_]|[ .-]\d)/,
      verhoeff,
    ),
  ],
  // A series letter, seven digits and the check letter.
  sg: [row("sg-nric", "block", /\b[STFGM]\d{7}[A-Z]\b/i, nricValid)],
};

/** The rows of `packs`, in IDENTIFIER_PACK_RULES' order, each pack once. */
export function packRules(packs: readonly IdentifierPack[]): GuardRule[] {
  const named = new Set(packs);
  return (Object.keys(IDENTIFIER_PACK_RULES) as IdentifierPack[])
    .filter((p) => named.has(p))
    .flatMap((p) => IDENTIFIER_PACK_RULES[p]);
}
