import { outcomeLabel } from "./engine";
import {
  type Cmp,
  D20_KINDS,
  type Effect,
  type Outcome,
  type RollKind,
  type Trigger,
} from "./rules";

export const KIND_LABEL: Record<RollKind, string> = {
  attack: "attack roll",
  check: "ability check",
  save: "saving throw",
  death: "death saving throw",
  damage: "damage roll",
};

/** The "applies to" choices the builder offers, as one dropdown. */
export const KIND_GROUPS: { id: string; label: string; kinds: RollKind[] }[] = [
  { id: "d20", label: "any d20 roll", kinds: [...D20_KINDS] },
  { id: "attack", label: "attack rolls", kinds: ["attack"] },
  { id: "check", label: "ability checks", kinds: ["check"] },
  { id: "save", label: "saving throws", kinds: ["save"] },
  { id: "death", label: "death saving throws", kinds: ["death"] },
  { id: "damage", label: "damage rolls", kinds: ["damage"] },
];

export function kindsLabel(kinds: RollKind[]): string {
  const group = KIND_GROUPS.find(
    (g) => g.kinds.length === kinds.length && g.kinds.every((k) => kinds.includes(k)),
  );
  return group ? group.label : kinds.map((k) => `${KIND_LABEL[k]}s`).join(", ");
}

const CMP_LABEL: Record<Cmp, string> = { eq: "", gte: " or higher", lte: " or lower" };

export function triggerLabel(t: Trigger): string {
  switch (t.on) {
    case "always":
      return "always";
    case "exhaustion":
      return t.cmp === "eq"
        ? `at exhaustion level ${t.value}`
        : `at exhaustion level ${t.value}${CMP_LABEL[t.cmp]}`;
    case "critical-hit":
      return "after a critical hit";
    case "natural":
      return `on a natural ${t.value}${CMP_LABEL[t.cmp]}`;
    case "meets-target":
      return "when the total meets the AC or DC";
    case "misses-target":
      return "when the total falls short of the AC or DC";
  }
}

export const OUTCOME_WORD: Record<Outcome, string> = {
  critical: "critical success (a critical hit on attacks)",
  success: "success (a hit on attacks)",
  failure: "failure (a miss on attacks)",
  fumble: "critical failure (a fumble)",
};

export function effectLabel(e: Effect, kinds: RollKind[] = []): string {
  switch (e.do) {
    case "modifier": {
      const n = e.amount >= 0 ? `add ${e.amount}` : `subtract ${-e.amount}`;
      return e.perExhaustion ? `${n} per exhaustion level` : n;
    }
    case "advantage":
      return "roll with advantage";
    case "disadvantage":
      return "roll with disadvantage";
    case "double-dice":
      return "roll the damage dice twice";
    case "max-dice":
      return "add the damage dice at their maximum instead of rolling them twice";
    case "outcome":
      return kinds.length === 1 && kinds[0]
        ? outcomeLabel(kinds[0], e.outcome).toLowerCase()
        : `count it as a ${OUTCOME_WORD[e.outcome]}`;
    case "note":
      return `say “${e.text}”`;
  }
}

export function ruleSentence(kinds: RollKind[], when: Trigger, effect: Effect): string {
  const s = `On ${kindsLabel(kinds)}, ${triggerLabel(when)}: ${effectLabel(effect, kinds)}.`;
  return s.replace("On any d20 roll, always", "On every d20 roll");
}
