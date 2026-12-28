import { describe, expect, it } from "vitest";
import { type Hero, type Rng, type RollRequest, reroll, roll } from "./engine";
import { HOUSE_PRESETS, type RuleSet, srdRuleSet } from "./rules";

/** Hands out the given numbers in order, whatever the die. */
function fixed(...values: number[]): Rng {
  let i = 0;
  return () => {
    const v = values[i++];
    if (v === undefined) throw new Error("ran out of dice");
    return v;
  };
}

const hero: Hero = { exhaustion: 0, inspiration: false };
const attack = (over: Partial<RollRequest> = {}): RollRequest => ({
  kind: "attack",
  modifier: 5,
  lean: "normal",
  target: 15,
  dice: [],
  afterCritical: false,
  ...over,
});

function withPreset(label: string): RuleSet {
  const set = srdRuleSet();
  const p = HOUSE_PRESETS.find((x) => x.label === label);
  if (!p) throw new Error(label);
  set.rules.push({ ...p.rule, id: "house", enabled: true, source: "house" });
  return set;
}

describe("d20 rolls under the SRD core rules", () => {
  const srd = srdRuleSet();

  it("hits when the total meets the AC", () => {
    const r = roll(attack(), srd, hero, fixed(10)).result;
    expect(r.total).toBe(15);
    expect(r.outcome).toBe("success");
  });

  it("misses when it falls short", () => {
    expect(roll(attack(), srd, hero, fixed(9)).result.outcome).toBe("failure");
  });

  it("a natural 20 is a critical hit whatever the AC", () => {
    const r = roll(attack({ modifier: -5, target: 30 }), srd, hero, fixed(20)).result;
    expect(r.outcome).toBe("critical");
  });

  it("a natural 1 misses whatever the bonus", () => {
    const r = roll(attack({ modifier: 20, target: 10 }), srd, hero, fixed(1)).result;
    expect(r.outcome).toBe("failure");
  });

  it("a natural 20 on an ability check is just a high roll", () => {
    const r = roll(attack({ kind: "check", modifier: 0, target: 25 }), srd, hero, fixed(20));
    expect(r.result.outcome).toBe("failure");
  });

  it("advantage keeps the higher d20 and disadvantage the lower", () => {
    const adv = roll(attack({ lean: "advantage" }), srd, hero, fixed(4, 17)).result;
    expect(adv.natural).toBe(17);
    expect(adv.dice.map((d) => d.dropped)).toEqual([true, false]);
    const dis = roll(attack({ lean: "disadvantage" }), srd, hero, fixed(4, 17)).result;
    expect(dis.natural).toBe(4);
  });

  it("advantage and disadvantage cancel out", () => {
    const set = withPreset("Exhaustion 3+: disadvantage on attacks");
    const r = roll(attack({ lean: "advantage" }), set, { ...hero, exhaustion: 3 }, fixed(12));
    expect(r.plan.lean).toBe("normal");
    expect(r.result.dice).toHaveLength(1);
  });

  it("exhaustion takes 2 per level off d20 rolls", () => {
    const r = roll(attack(), srd, { ...hero, exhaustion: 3 }, fixed(10)).result;
    expect(r.modifier).toBe(-1);
    expect(r.total).toBe(9);
    expect(r.fired).toContain("srd-exhaustion");
  });

  it("exhaustion leaves damage alone", () => {
    const req = attack({ kind: "damage", modifier: 0, dice: [{ count: 1, sides: 8 }] });
    expect(roll(req, srd, { ...hero, exhaustion: 4 }, fixed(5)).result.total).toBe(5);
  });

  it("death saves use the rule set's DC", () => {
    const req = attack({ kind: "death", modifier: 0, target: null });
    expect(roll(req, srd, hero, fixed(10)).result.outcome).toBe("success");
    expect(roll(req, srd, hero, fixed(9)).result.outcome).toBe("failure");
    expect(roll(req, srd, hero, fixed(20)).result.outcome).toBe("critical");
    expect(roll(req, srd, hero, fixed(1)).result.outcome).toBe("fumble");
  });

  it("gives no outcome without a target", () => {
    expect(roll(attack({ target: null }), srd, hero, fixed(12)).result.outcome).toBeNull();
  });
});

describe("damage", () => {
  const dmg = (afterCritical: boolean): RollRequest =>
    attack({ kind: "damage", modifier: 3, dice: [{ count: 2, sides: 6 }], afterCritical });

  it("adds the dice and the modifier", () => {
    expect(roll(dmg(false), srdRuleSet(), hero, fixed(2, 5)).result.total).toBe(10);
  });

  it("rolls the dice twice on a critical hit, but not the modifier", () => {
    const r = roll(dmg(true), srdRuleSet(), hero, fixed(2, 5, 1, 6)).result;
    expect(r.dice).toHaveLength(4);
    expect(r.total).toBe(17);
  });

  it("brutal crits max the extra set instead", () => {
    const set = withPreset("Brutal crits: max one set of damage dice");
    const r = roll(dmg(true), set, hero, fixed(2, 5)).result;
    expect(r.dice.map((d) => d.value)).toEqual([2, 5, 6, 6]);
    expect(r.total).toBe(22);
  });
});

describe("house rules", () => {
  it("crit range 19-20", () => {
    const set = withPreset("Crits on 19 or 20");
    expect(roll(attack(), set, hero, fixed(19)).result.outcome).toBe("critical");
    expect(roll(attack(), srdRuleSet(), hero, fixed(19)).result.outcome).toBe("success");
  });

  it("a later rule wins", () => {
    const set = withPreset("Natural 1 on an attack is a fumble");
    expect(roll(attack(), set, hero, fixed(1)).result.outcome).toBe("fumble");
  });

  it("disabled rules do nothing", () => {
    const set = srdRuleSet();
    set.rules = set.rules.map((r) => ({ ...r, enabled: false }));
    const r = roll(attack({ modifier: 20, target: 10 }), set, hero, fixed(1)).result;
    expect(r.outcome).toBe("success");
  });

  it("notes show up when their rule fires", () => {
    const set = srdRuleSet();
    set.rules.push({
      id: "slip",
      kinds: ["attack"],
      when: { on: "natural", cmp: "lte", value: 2 },
      effect: { do: "note", text: "Your weapon slips!" },
      enabled: true,
      source: "house",
    });
    expect(roll(attack(), set, hero, fixed(2)).result.notes).toEqual(["Your weapon slips!"]);
    expect(roll(attack(), set, hero, fixed(3)).result.notes).toEqual([]);
  });
});

describe("Heroic Inspiration", () => {
  it("rerolls one die, keeps the new number and reads the rules again", () => {
    const srd = srdRuleSet();
    const first = roll(attack(), srd, hero, fixed(1));
    expect(first.result.outcome).toBe("failure");
    const second = reroll(first, srd, 0, fixed(20));
    expect(second.result.natural).toBe(20);
    expect(second.result.outcome).toBe("critical");
    expect(second.result.rerolled).toBe(true);
  });

  it("must keep the new roll even when it's worse", () => {
    const srd = srdRuleSet();
    const r = reroll(roll(attack(), srd, hero, fixed(15)), srd, 0, fixed(3));
    expect(r.result.total).toBe(8);
  });

  it("with advantage, picks the higher die again after the reroll", () => {
    const srd = srdRuleSet();
    const first = roll(attack({ lean: "advantage" }), srd, hero, fixed(3, 8));
    const r = reroll(first, srd, 0, fixed(18)).result;
    expect(r.natural).toBe(18);
    expect(r.dice.map((d) => d.dropped)).toEqual([false, true]);
  });

  it("can't reroll a maxed die", () => {
    const set = withPreset("Brutal crits: max one set of damage dice");
    const req = attack({ kind: "damage", dice: [{ count: 1, sides: 8 }], afterCritical: true });
    const first = roll(req, set, hero, fixed(4));
    expect(reroll(first, set, 1, fixed(1))).toBe(first);
  });
});

describe("reporting", () => {
  it("names only the dice rule that counted", () => {
    const set = srdRuleSet();
    const p = HOUSE_PRESETS.find((x) => x.label.startsWith("Brutal"));
    if (p) set.rules.push({ ...p.rule, id: "brutal", enabled: true, source: "house" });
    const req = attack({ kind: "damage", dice: [{ count: 1, sides: 6 }], afterCritical: true });
    expect(roll(req, set, hero, fixed(3)).result.fired).toEqual(["brutal"]);
  });
});
