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
