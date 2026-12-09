// Review of card TW22: the redactor's mentions and phone numbers. A WhatsApp
// mention of a number and a Telegram handle in the person's own words become
// pseudonyms and count as third parties' identifiers; one number written two
// ways is one pseudonym; the person's own handle becomes [me].
import { describe, expect, it } from "vitest";
import { newPseudonyms, redact, thirdPartyIdentifiers } from "../src/redact.ts";

const ME = { ids: ["@dana_k", "dana@example.org"] };

describe("redact (card TW22 review)", () => {
  it("pseudonymises a number mention and a handle, and counts them", () => {
    const text = "ask @201001234567 or @lee_ops, cc @dana_k";
    expect(thirdPartyIdentifiers(text, ME)).toBe(2);
    const r = redact(text, ME, newPseudonyms());
    expect(r.text).toBe("ask [phone-1] or [handle-1], cc [me]");
    expect(r.replaced).toBe(2);
    expect(thirdPartyIdentifiers(r.text, ME)).toBe(0);
  });

  it("gives one number written two ways one pseudonym", () => {
    const r = redact("call +20 100 123 4567 or 0100 123 4567", ME, newPseudonyms());
    expect(r.text).toBe("call [phone-1] or [phone-1]");
  });

  it("leaves an address alone for the address rule, not the handle rule", () => {
    const r = redact("write to lee@example.org", ME, newPseudonyms());
    expect(r.text).toBe("write to [email-1]");
  });
});

// Card TW22's review fix pass: what the redactor missed. Each identifier is
// found on the text as NFKC folds it with format characters taken out, and
// replaced at its span in the text as written.
describe("redact: the review fix pass's misses (card TW22)", () => {
  const fresh = (text: string) => redact(text, ME, newPseudonyms());

  it("finds a fullwidth address", () => {
    const text = "write to ｌｅｅ＠ｅｘａｍｐｌｅ．ｃｏｍ today";
    expect(thirdPartyIdentifiers(text, ME)).toBe(1);
    expect(fresh(text).text).toBe("write to [email-1] today");
  });

  it("finds an address split by a zero-width joiner", () => {
    expect(fresh("mail sam@exam\u200dple.net now").text).toBe("mail [email-1] now");
  });

  it("finds an address with a zero-width space or a soft hyphen before the at sign", () => {
    expect(fresh("mail sam\u200b@example.net now").text).toBe("mail [email-1] now");
    expect(fresh("mail sam\u00ad@example.net now").text).toBe("mail [email-1] now");
    // The same address three ways is one pseudonym.
    const t = newPseudonyms();
    const out = ["sam@example.net", "sam\u200b@example.net", "ｓａｍ@example.net"].map(
      (x) => redact(x, ME, t).text,
    );
    expect(out).toEqual(["[email-1]", "[email-1]", "[email-1]"]);
  });

  it("finds a phone number written in Arabic-Indic digits", () => {
    const t = newPseudonyms();
    expect(redact("اتصل على +٢٠ ١٠٠ ١٢٣ ٤٥٦٧ اليوم", ME, t).text).toBe("اتصل على [phone-1] اليوم");
    // The same number in ASCII digits is the same pseudonym.
    expect(redact("or +20 100 123 4567", ME, t).text).toBe("or [phone-1]");
    expect(thirdPartyIdentifiers("رقمي ٠١٠٠١٢٣٤٥٦٧", ME)).toBe(1);
  });

  it("finds a bare run of 10 or 11 digits, and not a longer run or a decimal", () => {
    expect(fresh("call 01001234567 or 2025550134").text).toBe("call [phone-1] or [phone-2]");
    expect(fresh("order 123456789012 at 1733140000.000100").text).toBe(
      "order 123456789012 at 1733140000.000100",
    );
  });

  it("redacts a git trailer's address, which the content guard exempts", () => {
    const text = "Reviewed-by: Sam Ortiz <sam@example.net>\nAuthor: Lee Park <lee@example.com>";
    expect(thirdPartyIdentifiers(text, ME)).toBe(2);
    expect(fresh(text).text).toBe(
      "Reviewed-by: Sam Ortiz <[email-1]>\nAuthor: Lee Park <[email-2]>",
    );
  });
});

describe("stagedKey (card TW22 review fix pass)", () => {
  it("is the same for one paragraph pseudonymised in two batches", async () => {
    const { stagedKey } = await import("../src/redact.ts");
    expect(stagedKey("ask [email-1] and [phone-2]")).toBe(stagedKey("ask [email-3] and [phone-1]"));
    expect(stagedKey("ask [email-1]")).not.toBe(stagedKey("ask [phone-1]"));
  });
});
