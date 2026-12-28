import {
  type Cmp,
  D20_KINDS,
  type Effect,
  isBefore,
  type Outcome,
  type RollKind,
  type Rule,
  type RuleSet,
  type Trigger,
} from "./rules";

/** Returns a whole number from 1 to `sides`. */
export type Rng = (sides: number) => number;

export const cryptoRng: Rng = (sides) => {
  // Rejection sampling keeps every face equally likely.
  const limit = Math.floor(0x1_0000_0000 / sides) * sides;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const n = buf[0] ?? 0;
    if (n < limit) return (n % sides) + 1;
  }
};

export const DIE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
export type DieSides = (typeof DIE_SIDES)[number];

export interface DiceTerm {
  count: number;
  sides: DieSides;
}

export type Lean = "normal" | "advantage" | "disadvantage";

/** What the player asks for. */
export interface RollRequest {
  kind: RollKind;
  /** Flat bonus or penalty the player adds (ability, proficiency, ...). */
  modifier: number;
  lean: Lean;
  /** AC or DC to beat, if known. Death saves use the rule set's DC instead. */
  target: number | null;
  /** Damage dice. Ignored for d20 rolls. */
  dice: DiceTerm[];
  /** Damage only: the attack this follows was a critical hit. */
  afterCritical: boolean;
}

/** The roller's own state at the table. */
export interface Hero {
  exhaustion: number;
  inspiration: boolean;
}

export interface Die {
  sides: number;
  value: number;
  /** Rolled but not counted (the lower d20 of advantage, say). */
  dropped: boolean;
  /** A maxed die from a "max dice" rule; nothing to reroll. */
  fixed: boolean;
}

export interface RollResult {
  request: RollRequest;
  dice: Die[];
  /** The kept d20, for d20 rolls. */
  natural: number | null;
  modifier: number;
  total: number;
  target: number | null;
  outcome: Outcome | null;
  notes: string[];
  /** Ids of the rules that fired, in order. */
  fired: string[];
  rerolled: boolean;
}

/** What the "before" rules decided: which dice to throw and what to add. */
export interface Plan {
  lean: Lean;
  modifier: number;
  /** Damage dice, each entry one die's sides; `fixed` entries are already at their max. */
  dice: { sides: number; fixed: boolean }[];
  notes: string[];
  fired: string[];
}

function compare(a: number, cmp: Cmp, b: number): boolean {
  if (cmp === "eq") return a === b;
  if (cmp === "gte") return a >= b;
  return a <= b;
}

function applies(rule: Rule, kind: RollKind): boolean {
  return rule.enabled && rule.kinds.includes(kind);
}

function beforeMatches(t: Trigger, req: RollRequest, hero: Hero): boolean {
  switch (t.on) {
    case "always":
      return true;
    case "exhaustion":
      return compare(hero.exhaustion, t.cmp, t.value);
    case "critical-hit":
      return req.kind === "damage" && req.afterCritical;
    default:
      return false;
  }
}

function combineLean(adv: boolean, dis: boolean): Lean {
  // Advantage and disadvantage cancel out, however many of each there are.
  if (adv && dis) return "normal";
  if (adv) return "advantage";
  if (dis) return "disadvantage";
  return "normal";
}

export function plan(req: RollRequest, set: RuleSet, hero: Hero): Plan {
  let adv = req.lean === "advantage";
  let dis = req.lean === "disadvantage";
  let modifier = req.modifier;
  let diceMode: "normal" | "double" | "max" = "normal";
  // Only the last dice rule counts, so only it is reported.
  let diceRule: string | null = null;
  const notes: string[] = [];
  const fired: string[] = [];

  for (const rule of set.rules) {
    if (!applies(rule, req.kind) || !isBefore(rule.when)) continue;
    if (!beforeMatches(rule.when, req, hero)) continue;
    const e: Effect = rule.effect;
    switch (e.do) {
      case "modifier":
        modifier += e.perExhaustion ? e.amount * hero.exhaustion : e.amount;
        break;
      case "advantage":
        adv = true;
        break;
      case "disadvantage":
        dis = true;
        break;
      case "double-dice":
      case "max-dice":
        diceMode = e.do === "double-dice" ? "double" : "max";
        diceRule = rule.id;
        continue;
      case "note":
        notes.push(e.text);
        break;
      case "outcome":
        continue;
    }
    fired.push(rule.id);
  }

  if (diceRule) fired.push(diceRule);
  const dice: Plan["dice"] = [];
  if (req.kind === "damage") {
    for (const term of req.dice) {
      for (let i = 0; i < term.count; i++) dice.push({ sides: term.sides, fixed: false });
    }
    if (diceMode !== "normal") {
      // A critical hit rolls the damage dice twice; "max" makes the extra set its highest.
      const extra = dice.map((d) => ({ sides: d.sides, fixed: diceMode === "max" }));
      dice.push(...extra);
    }
  }
  const isD20 = D20_KINDS.includes(req.kind);
  return { lean: isD20 ? combineLean(adv, dis) : "normal", modifier, dice, notes, fired };
}

/** Throws the dice a plan asks for. */
export function throwDice(p: Plan, req: RollRequest, rng: Rng): Die[] {
  if (req.kind === "damage") {
    return p.dice.map((d) => ({
      sides: d.sides,
      value: d.fixed ? d.sides : rng(d.sides),
      dropped: false,
      fixed: d.fixed,
    }));
  }
  const n = p.lean === "normal" ? 1 : 2;
  return Array.from({ length: n }, () => ({
    sides: 20,
    value: rng(20),
    dropped: false,
    fixed: false,
  }));
}

/** Reads thrown dice against the rules. Pure, so a reroll can run it again. */
export function settle(
  req: RollRequest,
  set: RuleSet,
  p: Plan,
  thrown: Die[],
  rerolled = false,
): RollResult {
  const dice = thrown.map((d) => ({ ...d, dropped: false }));
  const notes = [...p.notes];
  const fired = [...p.fired];

  if (req.kind === "damage") {
    const sum = dice.reduce((s, d) => s + d.value, 0);
    return {
      request: req,
      dice,
      natural: null,
      modifier: p.modifier,
      total: Math.max(0, sum + p.modifier),
      target: null,
      outcome: null,
      notes,
      fired,
      rerolled,
    };
  }

  // Keep the higher d20 with advantage, the lower with disadvantage.
  let keep = 0;
  const [a, b] = dice;
  if (a && b) {
    const pickSecond = p.lean === "advantage" ? b.value > a.value : b.value < a.value;
    keep = pickSecond ? 1 : 0;
    const drop = dice[1 - keep];
    if (drop) drop.dropped = true;
  }
  const natural = dice[keep]?.value ?? 0;
  const total = natural + p.modifier;
  const target = req.kind === "death" ? set.deathSaveDc : req.target;

  let outcome: Outcome | null = null;
  if (target !== null) outcome = total >= target ? "success" : "failure";

  for (const rule of set.rules) {
    if (!applies(rule, req.kind) || isBefore(rule.when)) continue;
    const t = rule.when;
    let hit = false;
    if (t.on === "natural") hit = compare(natural, t.cmp, t.value);
    else if (t.on === "meets-target") hit = target !== null && total >= target;
    else if (t.on === "misses-target") hit = target !== null && total < target;
    if (!hit) continue;
    if (rule.effect.do === "outcome") outcome = rule.effect.outcome;
    else if (rule.effect.do === "note") notes.push(rule.effect.text);
    else continue;
    fired.push(rule.id);
  }

  return {
    request: req,
    dice,
    natural,
    modifier: p.modifier,
    total,
    target,
    outcome,
    notes,
    fired,
    rerolled,
  };
}

export interface Roll {
  plan: Plan;
  result: RollResult;
}

export function roll(req: RollRequest, set: RuleSet, hero: Hero, rng: Rng): Roll {
  const p = plan(req, set, hero);
  return { plan: p, result: settle(req, set, p, throwDice(p, req, rng)) };
}

/** Heroic Inspiration: reroll one die and keep the new number, then read the rules again. */
export function reroll(r: Roll, set: RuleSet, index: number, rng: Rng): Roll {
  const die = r.result.dice[index];
  if (!die || die.fixed) return r;
  const dice = r.result.dice.map((d, i) => (i === index ? { ...d, value: rng(d.sides) } : d));
  return { plan: r.plan, result: settle(r.result.request, set, r.plan, dice, true) };
}

/** How an outcome reads for a kind of roll. */
export function outcomeLabel(kind: RollKind, o: Outcome): string {
  if (kind === "attack") {
    return { critical: "Critical hit", success: "Hit", failure: "Miss", fumble: "Fumble" }[o];
  }
  if (kind === "death") {
    return {
      critical: "Regain 1 hit point",
      success: "Success",
      failure: "Failure",
      fumble: "Two failures",
    }[o];
  }
  return {
    critical: "Critical success",
    success: "Success",
    failure: "Failure",
    fumble: "Critical failure",
  }[o];
}
