/**
 * A game system is data: trackers, kinds of roll, and rules that say "on these rolls, when this
 * happens, do that". Nothing in this file, the engine or the editor knows about a particular
 * game. Games live in starters.ts, written in the same data a DM can build on screen.
 */

export const DIE_SIDES = [2, 3, 4, 6, 8, 10, 12, 20, 100] as const;
export type DieSides = (typeof DIE_SIDES)[number];

export interface DiceTerm {
  count: number;
  sides: DieSides;
}

export type Cmp = "eq" | "gte" | "lte";

/** A number from 0 to `max` that rules can read and change. A max of 1 is an on/off switch. */
export interface Tracker {
  id: string;
  name: string;
  max: number;
  /** Where the player sets it: on their character, or beside each roll it matters to. */
  scope: "character" | "roll";
}

export interface RollType {
  id: string;
  name: string;
  dice: DiceTerm[];
  /** The player chooses the dice each time; `dice` is only the starting pick. */
  pickDice: boolean;
  /** Add the dice up, or count how many show `countFrom` or higher. */
  read: "sum" | "count";
  countFrom: number;
  target: { from: "none" | "player" | "fixed"; label: string; value: number };
  /** Reach the target by rolling at least it, or at most it. */
  pass: "gte" | "lte";
  passText: string;
  failText: string;
}

/** Tracker conditions read the state before the roll; the rest read the dice that were kept. */
export type Condition =
  | { on: "tracker"; tracker: string; cmp: Cmp; value: number }
  | { on: "faces"; cmp: Cmp; value: number; times: number }
  | { on: "match"; times: number }
  | { on: "total"; cmp: Cmp; value: number }
  | { on: "pass"; by: number }
  | { on: "miss"; by: number };

export type Tone = "great" | "good" | "mixed" | "bad" | "awful";

export type Effect =
  // These shape the throw, so their rule may only look at trackers.
  | { do: "add"; amount: number; per: string | null }
  | { do: "twice"; keep: "highest" | "lowest" }
  | { do: "repeat"; as: "rolled" | "max" }
  | { do: "extra"; count: number; sides: DieSides }
  | { do: "explode"; from: number }
  // These can follow anything.
  | { do: "result"; text: string; tone: Tone }
  | { do: "note"; text: string }
  | { do: "tracker"; tracker: string; op: "add" | "set"; amount: number };

export interface Rule {
  id: string;
  /** Roll types the rule looks at; empty means every roll. */
  rolls: string[];
  /** All of these must hold; empty means always. */
  when: Condition[];
  effects: Effect[];
  enabled: boolean;
}

export interface GameSystem {
  name: string;
  trackers: Tracker[];
  rolls: RollType[];
  rules: Rule[];
  /** Spending 1 of this tracker rerolls one die. */
  rerollWith: string | null;
}

const THROW_EFFECTS: readonly Effect["do"][] = ["add", "twice", "repeat", "extra", "explode"];

export function shapesThrow(e: Effect["do"]): boolean {
  return THROW_EFFECTS.includes(e);
}

/** A rule can't change the throw based on how the dice landed. */
export function coherent(when: Condition[], effects: Effect[]): boolean {
  return when.every((c) => c.on === "tracker") || !effects.some((e) => shapesThrow(e.do));
}

export function appliesTo(rule: Rule, rollId: string): boolean {
  return rule.enabled && (rule.rolls.length === 0 || rule.rolls.includes(rollId));
}

export function trackerInUse(s: GameSystem, id: string): boolean {
  return (
    s.rerollWith === id ||
    s.rules.some(
      (r) =>
        r.when.some((c) => c.on === "tracker" && c.tracker === id) ||
        r.effects.some(
          (e) => (e.do === "tracker" && e.tracker === id) || (e.do === "add" && e.per === id),
        ),
    )
  );
}

export function newId(): string {
  return crypto.getRandomValues(new Uint32Array(1))[0]?.toString(36) ?? "x";
}
