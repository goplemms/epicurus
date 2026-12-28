import { describe, expect, it } from "vitest";
import { type Rng, type RollRequest, reroll, roll, type Trackers, trackersAfter } from "./engine";
import { HOUSE_PRESETS, STARTERS, srd } from "./starters";
import type { Effect, GameSystem, Rule } from "./system";

/** Hands out the given numbers in order, whatever the die. */
function fixed(...values: number[]): Rng {
  let i = 0;
  return () => {
    const v = values[i++];
    if (v === undefined) throw new Error("ran out of dice");
    return v;
  };
}

function starter(id: string): GameSystem {
  const s = STARTERS.find((x) => x.id === id);
  if (!s) throw new Error(id);
  return s.make();
}

function ask(system: GameSystem, rollId: string, over: Partial<RollRequest> = {}): RollRequest {
  const type = system.rolls.find((r) => r.id === rollId);
  if (!type) throw new Error(rollId);
  return { type, modifier: 0, target: null, dice: type.dice, ...over };
}

function throwIt(
  system: GameSystem,
  rollId: string,
  dice: number[],
  over: Partial<RollRequest> = {},
  trackers: Trackers = {},
) {
  return roll(ask(system, rollId, over), system, trackers, fixed(...dice));
}

function withPreset(label: string): GameSystem {
  const system = srd();
  const p = HOUSE_PRESETS.find((x) => x.label === label);
  if (!p) throw new Error(label);
  system.rules.push(p.rule);
  return system;
}

function withRule(system: GameSystem, when: Rule["when"], ...effects: Effect[]): GameSystem {
  system.rules.push({ id: "test", rolls: [], when, effects, enabled: true });
  return system;
}

describe("5e, written only as rules", () => {
  const s = srd();
  const text = (...args: Parameters<typeof throwIt>) => throwIt(...args).result.outcome?.text;

  it("hits when the total meets the AC and misses below it", () => {
    expect(text(s, "attack", [10], { modifier: 5, target: 15 })).toBe("Hit");
    expect(text(s, "attack", [9], { modifier: 5, target: 15 })).toBe("Miss");
    expect(text(s, "attack", [9])).toBeUndefined();
  });

  it("natural 20 and 1 decide attacks but not checks", () => {
    expect(text(s, "attack", [20], { modifier: -5, target: 30 })).toBe("Critical Hit");
    expect(text(s, "attack", [1], { modifier: 20, target: 10 })).toBe("Miss");
    expect(text(s, "check", [20], { target: 25 })).toBe("Failure");
    expect(text(s, "check", [1], { modifier: 20, target: 10 })).toBe("Success");
  });

  it("advantage and disadvantage keep one d20, read naturals off it, and cancel out", () => {
    expect(throwIt(s, "attack", [4, 17], {}, { adv: 1 }).result.total).toBe(17);
    expect(throwIt(s, "attack", [4, 17], {}, { dis: 1 }).result.total).toBe(4);
    expect(text(s, "attack", [20, 3], { target: 10 }, { dis: 1 })).toBe("Miss");
    expect(throwIt(s, "attack", [12], {}, { adv: 1, dis: 1 }).result.dice).toHaveLength(1);
  });

  it("exhaustion takes 2 per level off d20 rolls, not damage", () => {
    expect(throwIt(s, "save", [10], { modifier: 5 }, { exhaustion: 3 }).result.total).toBe(9);
    expect(throwIt(s, "damage", [5], {}, { exhaustion: 3 }).result.total).toBe(5);
  });

  it("death saves need 10, with special results on 20 and 1", () => {
    expect(text(s, "death", [10])).toBe("Success");
    expect(text(s, "death", [9])).toBe("Failure");
    expect(text(s, "death", [20])).toBe("Regain 1 Hit Point");
    expect(text(s, "death", [1])).toBe("Two failures");
  });

  it("a crit doubles the next damage dice, not the modifier, then clears", () => {
    const hit = throwIt(s, "attack", [20]);
    const crit = trackersAfter(hit, s, {});
    expect(crit["crit"]).toBe(1);
    const dmg = throwIt(s, "damage", [2, 6], { modifier: 3 }, crit);
    expect(dmg.result.total).toBe(11);
    expect(trackersAfter(dmg, s, crit)["crit"]).toBe(0);
  });

  it("a later attack that isn't a crit clears an unused one", () => {
    const miss = throwIt(s, "attack", [5], {}, { crit: 1 });
    expect(trackersAfter(miss, s, { crit: 1 })["crit"]).toBe(0);
  });

  it("house rules override, and only the effect that counted is reported", () => {
    expect(text(withPreset("Crits on 19 or 20"), "attack", [19])).toBe("Critical Hit");
    const brutal = withPreset("Brutal crits: extra damage dice are maxed");
    const r = throwIt(brutal, "damage", [3], {}, { crit: 1 }).result;
    expect(r.total).toBe(11);
    const repeats = r.applied.flatMap((a) => a.effects).filter((e) => e.do === "repeat");
    expect(repeats).toEqual([{ do: "repeat", as: "max" }]);
  });
});

describe("rerolls", () => {
  const s = srd();

  it("keeps the new number and reads the rules again, tracker changes included", () => {
    const first = throwIt(s, "attack", [20], { target: 10 });
    const second = reroll(first, s, 0, fixed(3));
    expect(second.result.outcome?.text).toBe("Miss");
    expect(trackersAfter(second, s, {})["crit"]).toBe(0);
  });

  it("can reroll the dropped die, and picks which to keep again", () => {
    const first = throwIt(s, "check", [3, 8], {}, { adv: 1 });
    expect(reroll(first, s, 0, fixed(18)).result.total).toBe(18);
  });

  it("leaves a maxed die alone", () => {
    const brutal = withPreset("Brutal crits: extra damage dice are maxed");
    const first = throwIt(brutal, "damage", [4], {}, { crit: 1 });
    expect(reroll(first, brutal, 1, fixed(1))).toBe(first);
  });
});

describe("games that work nothing like 5e", () => {
  it("dice pool: counts successes and reads how many dice show a face", () => {
    const s = starter("pool");
    const r = throwIt(s, "test", [1, 1, 1, 5, 6, 2], { target: 2 }).result;
    expect(r.total).toBe(2);
    expect(r.outcome?.text).toBe("Success");
    expect(r.notes).toHaveLength(1);
    const great = throwIt(s, "test", [5, 5, 5, 5, 6, 2], { target: 2 }).result;
    expect(great.outcome?.text).toBe("Outstanding success");
  });

  it("percentile: low is good", () => {
    const s = starter("percentile");
    const says = (n: number) => throwIt(s, "skill", [n], { target: 50 }).result.outcome?.text;
    expect(says(50)).toBe("Success");
    expect(says(51)).toBe("Failure");
    expect(says(5)).toBe("Critical success");
    expect(says(96)).toBe("Critical failure");
  });

  it("2d6: bands with no target, and a failure earns experience", () => {
    const s = starter("bands");
    expect(throwIt(s, "move", [5, 5]).result.outcome?.text).toBe("Full success");
    expect(throwIt(s, "move", [3, 4]).result.outcome?.text).toBe("Success at a cost");
    const fail = throwIt(s, "move", [1, 2], {}, { xp: 10 });
    expect(trackersAfter(fail, s, { xp: 2 })["xp"]).toBe(3);
    expect(trackersAfter(fail, s, { xp: 10 })["xp"]).toBe(10);
  });
});

describe("the remaining building blocks", () => {
  it("explodes dice, but not forever", () => {
    const s = withRule(starter("bands"), [], { do: "explode", from: 6 });
    expect(throwIt(s, "move", [6, 6, 2, 3]).result.total).toBe(17);
    const endless = withRule(starter("bands"), [], { do: "explode", from: 1 });
    expect(roll(ask(endless, "move"), endless, {}, () => 1).result.dice.length).toBeLessThan(60);
  });

  it("adds extra dice", () => {
    const s = withRule(starter("bands"), [], { do: "extra", count: 1, sides: 4 });
    expect(throwIt(s, "move", [3, 3, 4]).result.total).toBe(10);
  });

  it("spots matching dice and failing by a margin", () => {
    const pair = withRule(starter("bands"), [{ on: "match", times: 2 }], { do: "note", text: "!" });
    expect(throwIt(pair, "move", [4, 4]).result.notes).toEqual(["!"]);
    expect(throwIt(pair, "move", [4, 5]).result.notes).toEqual([]);
    const far = withRule(srd(), [{ on: "miss", by: 5 }], { do: "note", text: "!" });
    expect(throwIt(far, "check", [5], { target: 10 }).result.notes).toEqual(["!"]);
    expect(throwIt(far, "check", [6], { target: 10 }).result.notes).toEqual([]);
  });

  it("ignores rules that are switched off", () => {
    const s = srd();
    s.rules = s.rules.map((r) => ({ ...r, enabled: false }));
    const r = throwIt(s, "attack", [1], { modifier: 20, target: 10 }, { exhaustion: 2 }).result;
    expect(r.outcome?.text).toBe("Hit");
  });
});
