/**
 * Rules are data. A rule set is a list of "when this happens, do that" rules plus a few options,
 * small enough to fit in a share link. The engine (engine.ts) reads it; nothing here runs code.
 */

export const ROLL_KINDS = ["attack", "check", "save", "death", "damage"] as const;
export type RollKind = (typeof ROLL_KINDS)[number];

/** Every roll that uses a d20. Damage is the odd one out. */
export const D20_KINDS: readonly RollKind[] = ["attack", "check", "save", "death"];

export type Cmp = "eq" | "gte" | "lte";

/**
 * When a rule fires. "Before" triggers are known before any die is rolled; "after" triggers
 * look at the d20 that was kept.
 */
export type Trigger =
  | { on: "always" }
  | { on: "exhaustion"; cmp: Cmp; value: number }
  | { on: "critical-hit" }
  | { on: "natural"; cmp: Cmp; value: number }
  | { on: "meets-target" }
  | { on: "misses-target" };

export const BEFORE_TRIGGERS: readonly Trigger["on"][] = ["always", "exhaustion", "critical-hit"];

export type Outcome = "critical" | "success" | "failure" | "fumble";

export type Effect =
  // Before the roll.
  | { do: "modifier"; amount: number; perExhaustion: boolean }
  | { do: "advantage" }
  | { do: "disadvantage" }
  | { do: "double-dice" }
  | { do: "max-dice" }
  // After the roll.
  | { do: "outcome"; outcome: Outcome }
  // Either.
  | { do: "note"; text: string };

export const BEFORE_EFFECTS: readonly Effect["do"][] = [
  "modifier",
  "advantage",
  "disadvantage",
  "double-dice",
  "max-dice",
  "note",
];
export const AFTER_EFFECTS: readonly Effect["do"][] = ["outcome", "note"];

export interface Rule {
  id: string;
  /** Which rolls the rule looks at. */
  kinds: RollKind[];
  when: Trigger;
  effect: Effect;
  enabled: boolean;
  /** Where the rule comes from, so the page can credit the SRD. */
  source: "srd" | "house";
}

export interface RuleSet {
  name: string;
  /** Players may spend Heroic Inspiration to reroll one die and must keep the new roll. */
  heroicInspiration: boolean;
  /** The DC of a death saving throw. */
  deathSaveDc: number;
  rules: Rule[];
}

export const MAX_EXHAUSTION = 6;
export const MAX_NOTE = 80;

export function isBefore(t: Trigger): boolean {
  return BEFORE_TRIGGERS.includes(t.on);
}

/** Effects that make sense for a trigger: you can't grant advantage after the die has landed. */
export function effectsFor(t: Trigger): readonly Effect["do"][] {
  return isBefore(t) ? BEFORE_EFFECTS : AFTER_EFFECTS;
}

/**
 * The built-in rule set: the core d20 rules from the System Reference Document 5.2.1.
 * Advantage and disadvantage are a choice on each roll, so they need no rule here.
 */
export function srdRuleSet(): RuleSet {
  const d20 = [...D20_KINDS];
  return {
    name: "SRD 5.2.1 core",
    heroicInspiration: true,
    deathSaveDc: 10,
    rules: [
      {
        id: "srd-exhaustion",
        kinds: d20,
        when: { on: "exhaustion", cmp: "gte", value: 1 },
        effect: { do: "modifier", amount: -2, perExhaustion: true },
        enabled: true,
        source: "srd",
      },
      {
        id: "srd-nat20-attack",
        kinds: ["attack"],
        when: { on: "natural", cmp: "eq", value: 20 },
        effect: { do: "outcome", outcome: "critical" },
        enabled: true,
        source: "srd",
      },
      {
        id: "srd-nat1-attack",
        kinds: ["attack"],
        when: { on: "natural", cmp: "eq", value: 1 },
        effect: { do: "outcome", outcome: "failure" },
        enabled: true,
        source: "srd",
      },
      {
        id: "srd-crit-damage",
        kinds: ["damage"],
        when: { on: "critical-hit" },
        effect: { do: "double-dice" },
        enabled: true,
        source: "srd",
      },
      {
        id: "srd-death-20",
        kinds: ["death"],
        when: { on: "natural", cmp: "eq", value: 20 },
        effect: { do: "outcome", outcome: "critical" },
        enabled: true,
        source: "srd",
      },
      {
        id: "srd-death-1",
        kinds: ["death"],
        when: { on: "natural", cmp: "eq", value: 1 },
        effect: { do: "outcome", outcome: "fumble" },
        enabled: true,
        source: "srd",
      },
    ],
  };
}

/** Common house rules a DM can drop in with one pick. */
export const HOUSE_PRESETS: { label: string; rule: Omit<Rule, "id" | "enabled" | "source"> }[] = [
  {
    label: "Crits on 19 or 20",
    rule: {
      kinds: ["attack"],
      when: { on: "natural", cmp: "gte", value: 19 },
      effect: { do: "outcome", outcome: "critical" },
    },
  },
  {
    label: "Brutal crits: max one set of damage dice",
    rule: { kinds: ["damage"], when: { on: "critical-hit" }, effect: { do: "max-dice" } },
  },
  {
    label: "Natural 1 on an attack is a fumble",
    rule: {
      kinds: ["attack"],
      when: { on: "natural", cmp: "eq", value: 1 },
      effect: { do: "outcome", outcome: "fumble" },
    },
  },
  {
    label: "Natural 20 on a check always succeeds",
    rule: {
      kinds: ["check"],
      when: { on: "natural", cmp: "eq", value: 20 },
      effect: { do: "outcome", outcome: "critical" },
    },
  },
  {
    label: "Natural 1 on a check always fails",
    rule: {
      kinds: ["check"],
      when: { on: "natural", cmp: "eq", value: 1 },
      effect: { do: "outcome", outcome: "fumble" },
    },
  },
  {
    label: "Exhaustion 3+: disadvantage on attacks",
    rule: {
      kinds: ["attack"],
      when: { on: "exhaustion", cmp: "gte", value: 3 },
      effect: { do: "disadvantage" },
    },
  },
];

export function newRuleId(): string {
  return `r${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}
