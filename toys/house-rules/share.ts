import {
  type Cmp,
  type Condition,
  coherent,
  DIE_SIDES,
  type DiceTerm,
  type Effect,
  type GameSystem,
  type RollType,
  type Rule,
  type Tone,
  type Tracker,
} from "./system";

/**
 * A system travels in the link's #hash as compressed JSON, so a DM can share it with no server.
 * Links come from anyone, so parsing checks every field and drops what it doesn't understand.
 */

const VERSION = 2;
/** Far above any real system; stops a tiny link from unpacking into something huge. */
const MAX_JSON = 200_000;

export const LIMITS = {
  name: 40,
  text: 80,
  trackers: 20,
  rolls: 12,
  rules: 60,
  parts: 4,
  tracker: 100,
  number: 1000,
} as const;

export function toJson(s: GameSystem): string {
  return JSON.stringify({ v: VERSION, ...s });
}

export function fromJson(text: string): GameSystem | null {
  try {
    return parseSystem(JSON.parse(text));
  } catch {
    return null;
  }
}

export async function encodeSystem(s: GameSystem): Promise<string> {
  const packed = new Blob([toJson(s)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  let bin = "";
  for (const b of new Uint8Array(await new Response(packed).arrayBuffer())) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Returns null when the code isn't a system this version can read. */
export async function decodeSystem(code: string): Promise<GameSystem | null> {
  try {
    const bin = atob(code.replaceAll("-", "+").replaceAll("_", "/"));
    const reader = new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"))
      .getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.length > MAX_JSON) {
        await reader.cancel();
        return null;
      }
    }
    return fromJson(text + decoder.decode());
  } catch {
    return null;
  }
}

export async function shareUrl(s: GameSystem, base: string): Promise<string> {
  return `${base.split("#")[0]}#rules=${await encodeSystem(s)}`;
}

export function codeInHash(hash: string): string | null {
  return /^#rules=(.+)$/.exec(hash)?.[1] ?? null;
}

type Raw = Record<string, unknown>;

function isRecord(v: unknown): v is Raw {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function int(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

function str(v: unknown, max: number): string | null {
  return typeof v === "string" && v.trim() ? v.slice(0, max) : null;
}

function oneOf<T extends string | number>(v: unknown, all: readonly T[]): T | null {
  return all.find((x) => x === v) ?? null;
}

/** Parses each entry, dropping bad ones and repeated ids. */
function list<T>(v: unknown, max: number, parse: (x: Raw) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, max).flatMap((x: unknown) => {
    const parsed = isRecord(x) ? parse(x) : null;
    return parsed === null ? [] : [parsed];
  });
}

function unique<T extends { id: string }>(items: T[]): T[] {
  return items.filter((x, i) => items.findIndex((y) => y.id === x.id) === i);
}

const CMPS: readonly Cmp[] = ["eq", "gte", "lte"];
const TONES: readonly Tone[] = ["great", "good", "mixed", "bad", "awful"];

function parseTracker(v: Raw): Tracker | null {
  const id = str(v["id"], LIMITS.name);
  // A blank name can be saved mid-edit; losing the tracker would take its rules too.
  const name = str(v["name"], LIMITS.name) ?? "Unnamed";
  const max = int(v["max"], 1, LIMITS.tracker);
  if (!id || max === null) return null;
  return { id, name, max, scope: v["scope"] === "roll" ? "roll" : "character" };
}

function parseTerm(v: Raw): DiceTerm | null {
  const count = int(v["count"], 1, 20);
  const sides = oneOf(v["sides"], DIE_SIDES);
  return count && sides ? { count, sides } : null;
}

function parseRoll(v: Raw): RollType | null {
  const id = str(v["id"], LIMITS.name);
  const name = str(v["name"], LIMITS.name) ?? "Unnamed";
  const dice = list(v["dice"], LIMITS.parts, parseTerm);
  const t = isRecord(v["target"]) ? v["target"] : {};
  if (!id || dice.length === 0) return null;
  return {
    id,
    name,
    dice,
    pickDice: v["pickDice"] === true,
    read: v["read"] === "count" ? "count" : "sum",
    countFrom: int(v["countFrom"], 1, 100) ?? 1,
    target: {
      from: oneOf(t["from"], ["none", "player", "fixed"] as const) ?? "none",
      label: str(t["label"], LIMITS.name) ?? "Target",
      value: int(t["value"], 0, LIMITS.number) ?? 10,
    },
    pass: v["pass"] === "lte" ? "lte" : "gte",
    passText: str(v["passText"], LIMITS.name) ?? "Success",
    failText: str(v["failText"], LIMITS.name) ?? "Failure",
  };
}

function parseCondition(v: Raw, trackers: string[]): Condition | null {
  const cmp = oneOf(v["cmp"], CMPS);
  const value = int(v["value"], 0, LIMITS.number);
  const times = int(v["times"], 1, 20);
  const by = int(v["by"], 0, LIMITS.number);
  switch (v["on"]) {
    case "tracker": {
      const tracker = oneOf(v["tracker"], trackers);
      return tracker && cmp && value !== null ? { on: "tracker", tracker, cmp, value } : null;
    }
    case "faces":
      return cmp && value !== null && times ? { on: "faces", cmp, value, times } : null;
    case "match":
      return times ? { on: "match", times } : null;
    case "total":
      return cmp && value !== null ? { on: "total", cmp, value } : null;
    case "pass":
    case "miss":
      return by === null ? null : { on: v["on"], by };
    default:
      return null;
  }
}

function parseEffect(v: Raw, trackers: string[]): Effect | null {
  const amount = int(v["amount"], -LIMITS.tracker, LIMITS.tracker);
  switch (v["do"]) {
    case "add": {
      const per = v["per"] === null ? null : oneOf(v["per"], trackers);
      if (amount === null || (per === null && v["per"] !== null)) return null;
      return { do: "add", amount, per };
    }
    case "twice": {
      const keep = oneOf(v["keep"], ["highest", "lowest"] as const);
      return keep && { do: "twice", keep };
    }
    case "repeat": {
      const as = oneOf(v["as"], ["rolled", "max"] as const);
      return as && { do: "repeat", as };
    }
    case "extra": {
      const term = parseTerm(v);
      return term && { do: "extra", ...term };
    }
    case "explode": {
      const from = int(v["from"], 1, 100);
      return from ? { do: "explode", from } : null;
    }
    case "result": {
      const text = str(v["text"], LIMITS.text);
      const tone = oneOf(v["tone"], TONES);
      return text && tone ? { do: "result", text, tone } : null;
    }
    case "note": {
      const text = str(v["text"], LIMITS.text);
      return text ? { do: "note", text } : null;
    }
    case "tracker": {
      const tracker = oneOf(v["tracker"], trackers);
      const op = oneOf(v["op"], ["add", "set"] as const);
      return tracker && op && amount !== null ? { do: "tracker", tracker, op, amount } : null;
    }
    default:
      return null;
  }
}

function parseRule(v: Raw, trackers: string[], rollIds: string[]): Rule | null {
  const { id: rawId, rolls: rawRolls, when: rawWhen, effects: rawEffects } = v;
  const id = str(rawId, LIMITS.name);
  if (!id || !Array.isArray(rawRolls) || !Array.isArray(rawWhen) || !Array.isArray(rawEffects)) {
    return null;
  }
  const rolls = rollIds.filter((r) => rawRolls.includes(r));
  const when = list(rawWhen, LIMITS.parts, (x) => parseCondition(x, trackers));
  const effects = list(rawEffects, LIMITS.parts, (x) => parseEffect(x, trackers));
  // Losing a condition or its rolls would make a rule fire more often, so drop it whole.
  if (when.length !== rawWhen.length || effects.length === 0) return null;
  if ((rolls.length === 0 && rawRolls.length > 0) || !coherent(when, effects)) return null;
  return { id, rolls, when, effects, enabled: v["enabled"] !== false };
}

export function parseSystem(v: unknown): GameSystem | null {
  if (!isRecord(v) || v["v"] !== VERSION) return null;
  const trackers = unique(list(v["trackers"], LIMITS.trackers, parseTracker));
  const rolls = unique(list(v["rolls"], LIMITS.rolls, parseRoll));
  if (rolls.length === 0) return null;
  const ids = trackers.map((t) => t.id);
  const rollIds = rolls.map((r) => r.id);
  return {
    name: str(v["name"], LIMITS.name) ?? "Shared rules",
    trackers,
    rolls,
    rules: unique(list(v["rules"], LIMITS.rules, (x) => parseRule(x, ids, rollIds))),
    rerollWith: oneOf(v["rerollWith"], ids),
  };
}
