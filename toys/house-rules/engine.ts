import {
  appliesTo,
  type Cmp,
  type Condition,
  type DiceTerm,
  type Effect,
  type GameSystem,
  type RollType,
  type Tone,
} from "./system";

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

/** Exploding dice stop here, so a rule like "explode on 1 or higher" still ends. */
const MAX_EXPLOSIONS = 50;

/** Tracker values by id; a missing one is 0. */
export type Trackers = Record<string, number>;

export interface RollRequest {
  type: RollType;
  modifier: number;
  /** What the player entered; ignored unless the roll type asks the player for a target. */
  target: number | null;
  dice: DiceTerm[];
}

export interface Die {
  sides: number;
  value: number;
  /** Which throw it belongs to when the dice are rolled twice. */
  set: number;
  /** In the throw that wasn't kept. */
  dropped: boolean;
  /** Set to its highest face by a rule, so there is nothing to reroll. */
  fixed: boolean;
}

export interface Plan {
  keep: "highest" | "lowest" | null;
  modifier: number;
  dice: { sides: number; fixed: boolean }[];
  explodeFrom: number | null;
}

/** A rule that fired, with only the effects that counted in the end. */
export interface Applied {
  rule: string;
  effects: Effect[];
}

export interface RollResult {
  dice: Die[];
  modifier: number;
  total: number;
  target: number | null;
  outcome: { text: string; tone: Tone } | null;
  notes: string[];
  applied: Applied[];
}

export interface Roll {
  request: RollRequest;
  /** Trackers as they were when the dice were thrown; conditions read these. */
  before: Trackers;
  plan: Plan;
  result: RollResult;
  rerolled: boolean;
}

function compare(a: number, cmp: Cmp, b: number): boolean {
  if (cmp === "eq") return a === b;
  return cmp === "gte" ? a >= b : a <= b;
}

function trackersHold(when: Condition[], t: Trackers): boolean {
  return when.every((c) => c.on !== "tracker" || compare(t[c.tracker] ?? 0, c.cmp, c.value));
}

export function plan(req: RollRequest, system: GameSystem, trackers: Trackers): Plan {
  let modifier = req.modifier;
  let high = false;
  let low = false;
  let repeat: "rolled" | "max" | null = null;
  let explodeFrom: number | null = null;
  const extra: Plan["dice"] = [];

  for (const rule of system.rules) {
    if (!appliesTo(rule, req.type.id)) continue;
    if (!rule.when.every((c) => c.on === "tracker") || !trackersHold(rule.when, trackers)) continue;
    for (const e of rule.effects) {
      if (e.do === "add") modifier += e.amount * (e.per === null ? 1 : (trackers[e.per] ?? 0));
      else if (e.do === "twice" && e.keep === "highest") high = true;
      else if (e.do === "twice") low = true;
      else if (e.do === "repeat") repeat = e.as;
      else if (e.do === "explode") explodeFrom = e.from;
      else if (e.do === "extra") {
        for (let i = 0; i < e.count; i++) extra.push({ sides: e.sides, fixed: false });
      }
    }
  }

  const base = req.dice.flatMap((t) =>
    Array.from({ length: t.count }, () => ({ sides: t.sides as number, fixed: false })),
  );
  const again = repeat ? base.map((d) => ({ ...d, fixed: repeat === "max" })) : [];
  return {
    // "Keep highest" and "keep lowest" cancel out, and neither stacks.
    keep: high === low ? null : high ? "highest" : "lowest",
    modifier,
    dice: [...base, ...again, ...extra],
    explodeFrom,
  };
}

export function throwDice(p: Plan, rng: Rng): Die[] {
  const out: Die[] = [];
  let explosions = 0;
  for (let set = 0; set < (p.keep ? 2 : 1); set++) {
    for (const d of p.dice) {
      let value = d.fixed ? d.sides : rng(d.sides);
      out.push({ sides: d.sides, value, set, dropped: false, fixed: d.fixed });
      while (!d.fixed && p.explodeFrom !== null && value >= p.explodeFrom) {
        if (explosions++ >= MAX_EXPLOSIONS) break;
        value = rng(d.sides);
        out.push({ sides: d.sides, value, set, dropped: false, fixed: false });
      }
    }
  }
  return out;
}

function read(type: RollType, dice: Die[]): number {
  return type.read === "count"
    ? dice.filter((d) => d.value >= type.countFrom).length
    : dice.reduce((sum, d) => sum + d.value, 0);
}

/** Reads thrown dice against the rules. Pure, so a reroll can run it again. */
export function settle(
  req: RollRequest,
  system: GameSystem,
  trackers: Trackers,
  p: Plan,
  thrown: Die[],
): RollResult {
  const { type } = req;
  const sets = [0, 1].map((n) =>
    read(
      type,
      thrown.filter((d) => d.set === n),
    ),
  );
  const [a = 0, b = 0] = sets;
  const kept = (p.keep === "highest" && b > a) || (p.keep === "lowest" && b < a) ? 1 : 0;
  const dice = thrown.map((d) => ({ ...d, dropped: d.set !== kept }));
  const live = dice.filter((d) => !d.dropped);
  const total = Math.max(0, read(type, live) + p.modifier);

  const target =
    type.target.from === "none"
      ? null
      : type.target.from === "fixed"
        ? type.target.value
        : req.target;
  // How far past the target the roll went, in the direction that counts as passing.
  const margin = target === null ? null : type.pass === "gte" ? total - target : target - total;

  const holds = (c: Condition): boolean => {
    switch (c.on) {
      case "tracker":
        return compare(trackers[c.tracker] ?? 0, c.cmp, c.value);
      case "faces":
        return live.filter((d) => compare(d.value, c.cmp, c.value)).length >= c.times;
      case "match":
        return live.some((d) => live.filter((x) => x.value === d.value).length >= c.times);
      case "total":
        return compare(total, c.cmp, c.value);
      case "pass":
        return margin !== null && margin >= c.by;
      case "miss":
        return margin !== null && margin < 0 && -margin >= c.by;
    }
  };

  let applied: Applied[] = system.rules
    .filter((r) => appliesTo(r, type.id) && r.when.every(holds))
    .map((r) => ({ rule: r.id, effects: r.effects }));
  // One result, one repeat and one explode rule count: the last to fire.
  for (const kind of ["result", "repeat", "explode"] as const) {
    const last = applied.flatMap((x) => x.effects).findLast((e) => e.do === kind);
    applied = applied.map((x) => ({
      ...x,
      effects: x.effects.filter((e) => e.do !== kind || e === last),
    }));
  }
  applied = applied.filter((x) => x.effects.length > 0);

  const fired = applied.flatMap((x) => x.effects);
  const result = fired.find((e) => e.do === "result");
  let outcome: RollResult["outcome"] = null;
  if (result) outcome = { text: result.text, tone: result.tone };
  else if (margin !== null) {
    outcome =
      margin >= 0 ? { text: type.passText, tone: "good" } : { text: type.failText, tone: "bad" };
  }
  const notes = fired.flatMap((e) => (e.do === "note" ? [e.text] : []));
  return { dice, modifier: p.modifier, total, target, outcome, notes, applied };
}

export function roll(req: RollRequest, system: GameSystem, trackers: Trackers, rng: Rng): Roll {
  const p = plan(req, system, trackers);
  const result = settle(req, system, trackers, p, throwDice(p, rng));
  return { request: req, before: trackers, plan: p, result, rerolled: false };
}

/** Rerolls one die, keeps the new number, and reads the rules again. */
export function reroll(r: Roll, system: GameSystem, index: number, rng: Rng): Roll {
  const die = r.result.dice[index];
  if (!die || die.fixed) return r;
  const dice = r.result.dice.map((d, i) => (i === index ? { ...d, value: rng(d.sides) } : d));
  return {
    ...r,
    result: settle(r.request, system, r.before, r.plan, dice),
    rerolled: true,
  };
}

/** The trackers once a roll's changes are applied to `from`. */
export function trackersAfter(r: Roll, system: GameSystem, from: Trackers): Trackers {
  const next = { ...from };
  for (const e of r.result.applied.flatMap((x) => x.effects)) {
    if (e.do !== "tracker") continue;
    const max = system.trackers.find((t) => t.id === e.tracker)?.max ?? 0;
    const value = e.op === "set" ? e.amount : (next[e.tracker] ?? 0) + e.amount;
    next[e.tracker] = Math.min(max, Math.max(0, value));
  }
  return next;
}
