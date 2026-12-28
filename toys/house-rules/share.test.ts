import { describe, expect, it } from "vitest";
import { srdRuleSet } from "./rules";
import { decodeRuleSet, encodeRuleSet, parseRuleSet } from "./share";
import { fromHash, shareUrl } from "./storage";

describe("share links", () => {
  it("round-trips a rule set, names with accents included", () => {
    const set = { ...srdRuleSet(), name: "Morgana’s table ⚔" };
    expect(decodeRuleSet(encodeRuleSet(set))).toEqual(set);
  });

  it("is URL-safe", () => {
    expect(encodeRuleSet(srdRuleSet())).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("reads a link's hash", () => {
    const url = shareUrl(srdRuleSet(), "https://example.test/toys/house-rules/#old");
    expect(url.startsWith("https://example.test/toys/house-rules/#rules=")).toBe(true);
    expect(fromHash(url.slice(url.indexOf("#")))).toEqual(srdRuleSet());
  });

  it("rejects junk", () => {
    expect(decodeRuleSet("not base64 !!")).toBeNull();
    expect(decodeRuleSet(btoa("[1,2]"))).toBeNull();
    expect(parseRuleSet({ v: 99, rules: [] })).toBeNull();
  });

  it("drops rules it can't trust and keeps the rest", () => {
    const set = parseRuleSet({
      v: 1,
      name: "x",
      rules: [
        {
          kinds: ["attack"],
          when: { on: "natural", cmp: "eq", value: 42 },
          effect: { do: "advantage" },
        },
        {
          kinds: ["attack"],
          when: { on: "natural", cmp: "eq", value: 1 },
          effect: { do: "advantage" },
        },
        { kinds: ["nope"], when: { on: "always" }, effect: { do: "advantage" } },
        { kinds: ["attack"], when: { on: "eval" }, effect: { do: "advantage" } },
        { kinds: ["save"], when: { on: "always" }, effect: { do: "modifier", amount: 2 } },
      ],
    });
    expect(set?.rules).toHaveLength(1);
    expect(set?.rules[0]?.effect).toEqual({ do: "modifier", amount: 2, perExhaustion: false });
    expect(set?.rules[0]?.source).toBe("house");
  });
});
