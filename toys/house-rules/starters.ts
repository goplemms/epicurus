import type { Condition, DieSides, GameSystem, RollType, Rule } from "./system";

/**
 * Ready-made systems, in the same data a DM builds on screen. If a game can't be written here,
 * the fix is a general condition or effect in system.ts, never a special case in the engine.
 */

function rollType(id: string, name: string, over: Partial<RollType> = {}): RollType {
  return {
    id,
    name,
    dice: [{ count: 1, sides: 20 }],
    pickDice: false,
    read: "sum",
    countFrom: 1,
    target: { from: "none", label: "Target", value: 10 },
    pass: "gte",
    passText: "Success",
    failText: "Failure",
    ...over,
  };
}

const shows = (value: number, times = 1): Condition => ({ on: "faces", cmp: "eq", value, times });
const isOn = (tracker: string): Condition => ({ on: "tracker", tracker, cmp: "gte", value: 1 });
const rule = (id: string, rolls: string[], when: Condition[], effects: Rule["effects"]): Rule => ({
  id,
  rolls,
  when,
  effects,
  enabled: true,
});
const pool = (count: number, sides: DieSides) => [{ count, sides }];

const D20 = ["attack", "check", "save", "death"];
const dc = { from: "player", label: "DC", value: 10 } as const;

/** Core rolls from the System Reference Document 5.2.1. */
export function srd(): GameSystem {
  return {
    name: "5e (SRD 5.2.1)",
    trackers: [
      { id: "exhaustion", name: "Exhaustion", max: 6, scope: "character" },
      { id: "inspiration", name: "Heroic Inspiration", max: 1, scope: "character" },
      { id: "adv", name: "Advantage", max: 1, scope: "roll" },
      { id: "dis", name: "Disadvantage", max: 1, scope: "roll" },
      { id: "crit", name: "Critical Hit", max: 1, scope: "roll" },
    ],
    rolls: [
      rollType("attack", "Attack", {
        target: { from: "player", label: "AC", value: 10 },
        passText: "Hit",
        failText: "Miss",
      }),
      rollType("check", "Check", { target: dc }),
      rollType("save", "Save", { target: dc }),
      rollType("death", "Death save", { target: { from: "fixed", label: "DC", value: 10 } }),
      rollType("damage", "Damage", { dice: pool(1, 8), pickDice: true }),
    ],
    rerollWith: "inspiration",
    rules: [
      rule("adv", D20, [isOn("adv")], [{ do: "twice", keep: "highest" }]),
      rule("dis", D20, [isOn("dis")], [{ do: "twice", keep: "lowest" }]),
      rule("exhaustion", D20, [isOn("exhaustion")], [{ do: "add", amount: -2, per: "exhaustion" }]),
      rule(
        "exhaustion6",
        D20,
        [{ on: "tracker", tracker: "exhaustion", cmp: "gte", value: 6 }],
        [{ do: "note", text: "You die at Exhaustion level 6." }],
      ),
      rule("no-crit", ["attack"], [], [{ do: "tracker", tracker: "crit", op: "set", amount: 0 }]),
      rule(
        "nat20",
        ["attack"],
        [shows(20)],
        [
          { do: "result", text: "Critical Hit", tone: "great" },
          { do: "tracker", tracker: "crit", op: "set", amount: 1 },
        ],
      ),
      rule("nat1", ["attack"], [shows(1)], [{ do: "result", text: "Miss", tone: "bad" }]),
      rule(
        "crit-damage",
        ["damage"],
        [isOn("crit")],
        [
          { do: "repeat", as: "rolled" },
          { do: "tracker", tracker: "crit", op: "set", amount: 0 },
        ],
      ),
      rule(
        "death20",
        ["death"],
        [shows(20)],
        [{ do: "result", text: "Regain 1 Hit Point", tone: "great" }],
      ),
      rule(
        "death1",
        ["death"],
        [shows(1)],
        [{ do: "result", text: "Two failures", tone: "awful" }],
      ),
    ],
  };
}

export const STARTERS: { id: string; label: string; make: () => GameSystem }[] = [
  { id: "srd", label: "5e (SRD 5.2.1)", make: srd },
  {
    id: "pool",
    label: "Dice pool: count 5s and 6s",
    make: () => ({
      name: "Dice pool",
      trackers: [{ id: "edge", name: "Edge", max: 5, scope: "character" }],
      rolls: [
        rollType("test", "Test", {
          dice: pool(6, 6),
          pickDice: true,
          read: "count",
          countFrom: 5,
          target: { from: "player", label: "Successes needed", value: 2 },
        }),
      ],
      rerollWith: "edge",
      rules: [
        rule(
          "glitch",
          [],
          [shows(1, 3)],
          [{ do: "note", text: "Three 1s: something goes wrong." }],
        ),
        rule(
          "great",
          [],
          [{ on: "pass", by: 3 }],
          [{ do: "result", text: "Outstanding success", tone: "great" }],
        ),
      ],
    }),
  },
  {
    id: "percentile",
    label: "Percentile: roll under a skill",
    make: () => ({
      name: "Percentile",
      trackers: [{ id: "luck", name: "Luck", max: 3, scope: "character" }],
      rolls: [
        rollType("skill", "Skill", {
          dice: pool(1, 100),
          target: { from: "player", label: "Skill", value: 50 },
          pass: "lte",
        }),
      ],
      rerollWith: "luck",
      rules: [
        rule(
          "low",
          [],
          [{ on: "total", cmp: "lte", value: 5 }],
          [{ do: "result", text: "Critical success", tone: "great" }],
        ),
        rule(
          "high",
          [],
          [{ on: "total", cmp: "gte", value: 96 }],
          [{ do: "result", text: "Critical failure", tone: "awful" }],
        ),
      ],
    }),
  },
  {
    id: "bands",
    label: "2d6: fail, mixed, full success",
    make: () => ({
      name: "2d6 moves",
      trackers: [{ id: "xp", name: "Experience", max: 10, scope: "character" }],
      rolls: [rollType("move", "Move", { dice: pool(2, 6) })],
      rerollWith: null,
      rules: [
        rule(
          "full",
          [],
          [{ on: "total", cmp: "gte", value: 10 }],
          [{ do: "result", text: "Full success", tone: "great" }],
        ),
        rule(
          "mixed",
          [],
          [
            { on: "total", cmp: "gte", value: 7 },
            { on: "total", cmp: "lte", value: 9 },
          ],
          [{ do: "result", text: "Success at a cost", tone: "mixed" }],
        ),
        rule(
          "fail",
          [],
          [{ on: "total", cmp: "lte", value: 6 }],
          [
            { do: "result", text: "Failure", tone: "bad" },
            { do: "tracker", tracker: "xp", op: "add", amount: 1 },
          ],
        ),
      ],
    }),
  },
  {
    id: "blank",
    label: "Blank: build your own",
    make: () => ({
      name: "My system",
      trackers: [],
      rolls: [rollType("roll", "Roll", { pickDice: true })],
      rules: [],
      rerollWith: null,
    }),
  },
];

/** House rules for the 5e starter. Offered only while the rolls and trackers they use exist. */
export const HOUSE_PRESETS: { label: string; rule: Rule }[] = [
  {
    label: "Crits on 19 or 20",
    rule: rule(
      "p-19",
      ["attack"],
      [{ on: "faces", cmp: "gte", value: 19, times: 1 }],
      [
        { do: "result", text: "Critical Hit", tone: "great" },
        { do: "tracker", tracker: "crit", op: "set", amount: 1 },
      ],
    ),
  },
  {
    label: "Brutal crits: extra damage dice are maxed",
    rule: rule("p-brutal", ["damage"], [isOn("crit")], [{ do: "repeat", as: "max" }]),
  },
  {
    label: "Natural 1 on an attack is a fumble",
    rule: rule(
      "p-fumble",
      ["attack"],
      [shows(1)],
      [{ do: "result", text: "Fumble", tone: "awful" }],
    ),
  },
  {
    label: "Natural 20 on a check always succeeds",
    rule: rule(
      "p-check20",
      ["check"],
      [shows(20)],
      [{ do: "result", text: "Critical success", tone: "great" }],
    ),
  },
  {
    label: "Natural 1 on a check always fails",
    rule: rule(
      "p-check1",
      ["check"],
      [shows(1)],
      [{ do: "result", text: "Critical failure", tone: "awful" }],
    ),
  },
  {
    label: "Exhaustion 3+: disadvantage on attacks",
    rule: rule(
      "p-tired",
      ["attack"],
      [{ on: "tracker", tracker: "exhaustion", cmp: "gte", value: 3 }],
      [{ do: "twice", keep: "lowest" }],
    ),
  },
];
