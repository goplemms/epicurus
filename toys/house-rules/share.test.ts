import { describe, expect, it } from "vitest";
import { codeInHash, decodeSystem, encodeSystem, fromJson, parseSystem, shareUrl } from "./share";
import { STARTERS, srd } from "./starters";

describe("share links", () => {
  it("round-trips every starter, accents and symbols included", async () => {
    for (const { make } of STARTERS) {
      const system = { ...make(), name: "Zoë’s table ⚔" };
      const url = await shareUrl(system, "https://example.test/toys/house-rules/#old");
      expect(url).toMatch(/^https:\/\/example\.test\/toys\/house-rules\/#rules=[\w-]+$/);
      expect(await decodeSystem(codeInHash(new URL(url).hash) ?? "")).toEqual(system);
    }
  });

  it("stays short enough to paste into a chat message", async () => {
    expect((await encodeSystem(srd())).length).toBeLessThan(1500);
  });

  it("rejects junk and links that unpack into something huge", async () => {
    expect(await decodeSystem("not base64 !!")).toBeNull();
    expect(await decodeSystem("AAAA")).toBeNull();
    expect(
      await decodeSystem(await encodeSystem({ ...srd(), name: "x".repeat(300_000) })),
    ).toBeNull();
    expect(fromJson("[1,2]")).toBeNull();
    expect(parseSystem({ v: 99, rolls: [] })).toBeNull();
  });

  it("keeps a tracker and its rules when the name was left blank", () => {
    const s = srd();
    const trackers = s.trackers.map((t) => ({ ...t, name: "" }));
    expect(parseSystem({ v: 2, ...s, trackers })?.rules).toHaveLength(s.rules.length);
  });

  it("drops rules it can't trust whole, and keeps the rest", () => {
    const on20 = { on: "faces", cmp: "eq", value: 20, times: 1 };
    const add = { do: "add", amount: 2, per: null };
    const note = { do: "note", text: "ok" };
    const rule = (id: string, over: object) => ({
      id,
      rolls: [],
      when: [],
      effects: [note],
      ...over,
    });
    const system = parseSystem({
      ...srd(),
      v: 2,
      rules: [
        rule("good", {}),
        rule("unknown-roll", { rolls: ["nope"] }),
        rule("unknown-condition", { when: [{ on: "eval" }] }),
        rule("unknown-tracker", {
          when: [{ on: "tracker", tracker: "nope", cmp: "eq", value: 1 }],
        }),
        rule("too-late", { when: [on20], effects: [add] }),
        rule("good", { effects: [add] }),
      ],
    });
    expect(system?.rules).toEqual([
      { id: "good", rolls: [], when: [], effects: [note], enabled: true },
    ]);
  });
});
