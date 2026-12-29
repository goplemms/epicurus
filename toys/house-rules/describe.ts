import type { Cmp, Condition, Effect, GameSystem, Rule } from "./system";

/** Rules in plain words, using the names the DM gave things. */

const cmpText = (cmp: Cmp, n: number) =>
  cmp === "eq" ? `${n}` : `${n} or ${cmp === "gte" ? "higher" : "lower"}`;

function trackerName(s: GameSystem, id: string): string {
  return s.trackers.find((t) => t.id === id)?.name ?? "?";
}

export function conditionText(c: Condition, s: GameSystem): string {
  switch (c.on) {
    case "tracker": {
      const name = trackerName(s, c.tracker);
      const max = s.trackers.find((t) => t.id === c.tracker)?.max ?? 0;
      if (max === 1 && c.value === 1 && c.cmp !== "lte") return `${name} is on`;
      if (max === 1 && c.value === 0 && c.cmp !== "gte") return `${name} is off`;
      return `${name} is ${cmpText(c.cmp, c.value)}`;
    }
    case "faces":
      return c.times === 1
        ? `a die shows ${cmpText(c.cmp, c.value)}`
        : `at least ${c.times} dice show ${cmpText(c.cmp, c.value)}`;
    case "match":
      return `at least ${c.times} dice match`;
    case "total":
      return `the total is ${cmpText(c.cmp, c.value)}`;
    case "pass":
      return c.by === 0 ? "the roll passes" : `the roll passes by ${c.by} or more`;
    case "miss":
      return c.by <= 1 ? "the roll fails" : `the roll fails by ${c.by} or more`;
  }
}

export function effectText(e: Effect, s: GameSystem): string {
  switch (e.do) {
    case "add": {
      const n = e.amount >= 0 ? `add ${e.amount}` : `subtract ${-e.amount}`;
      return e.per === null ? n : `${n} per level of ${trackerName(s, e.per)}`;
    }
    case "twice":
      return `roll twice and keep the ${e.keep}`;
    case "repeat":
      return e.as === "max"
        ? "add the same dice again at their highest"
        : "roll the same dice again and add them";
    case "extra":
      return `roll ${e.count}d${e.sides} more`;
    case "explode":
      return `dice showing ${e.from} or higher roll again and add`;
    case "result":
      return `the result is “${e.text}”`;
    case "note":
      return `say “${e.text}”`;
    case "tracker": {
      const name = trackerName(s, e.tracker);
      const max = s.trackers.find((t) => t.id === e.tracker)?.max ?? 0;
      if (e.op === "set" && max === 1) return `turn ${name} ${e.amount > 0 ? "on" : "off"}`;
      if (e.op === "set") return `set ${name} to ${e.amount}`;
      return e.amount >= 0 ? `raise ${name} by ${e.amount}` : `lower ${name} by ${-e.amount}`;
    }
  }
}

export function ruleText(r: Pick<Rule, "rolls" | "when" | "effects">, s: GameSystem): string {
  const names = s.rolls.filter((x) => r.rolls.includes(x.id)).map((x) => x.name);
  const on = r.rolls.length === 0 ? "every roll" : names.join(", ");
  const when = r.when.map((c) => conditionText(c, s)).join(" and ");
  const what = r.effects.map((e) => effectText(e, s)).join(", then ");
  return `${on}${when ? `, when ${when}` : ""}: ${what}.`.replace(/^./, (c) => c.toUpperCase());
}
