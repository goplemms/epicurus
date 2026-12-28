import {
  type Cmp,
  type Effect,
  effectsFor,
  MAX_EXHAUSTION,
  MAX_NOTE,
  type Outcome,
  ROLL_KINDS,
  type RollKind,
  type Rule,
  type RuleSet,
  type Trigger,
} from "./rules";

/**
 * A rule set travels in the link's #hash as base64url JSON, so a DM can share it with no server.
 * Links come from anyone, so decoding checks every field and drops what it doesn't understand.
 */

const VERSION = 1;
const MAX_RULES = 50;
const MAX_NAME = 60;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): string {
  const b64 = s.replaceAll("-", "+").replaceAll("_", "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodeRuleSet(set: RuleSet): string {
  return toBase64Url(JSON.stringify({ v: VERSION, ...set }));
}

/** Returns null when the text isn't a rule set this version can read. */
export function decodeRuleSet(code: string): RuleSet | null {
  try {
    return parseRuleSet(JSON.parse(fromBase64Url(code)));
  } catch {
    return null;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function int(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

function text(v: unknown, max: number): string | null {
  return typeof v === "string" ? v.slice(0, max) : null;
}

function cmp(v: unknown): Cmp | null {
  return v === "eq" || v === "gte" || v === "lte" ? v : null;
}

function parseTrigger(v: unknown): Trigger | null {
  if (!isRecord(v)) return null;
  switch (v["on"]) {
    case "always":
    case "critical-hit":
    case "meets-target":
    case "misses-target":
      return { on: v["on"] };
    case "exhaustion": {
      const c = cmp(v["cmp"]);
      const value = int(v["value"], 0, MAX_EXHAUSTION);
      return c && value !== null ? { on: "exhaustion", cmp: c, value } : null;
    }
    case "natural": {
      const c = cmp(v["cmp"]);
      const value = int(v["value"], 1, 20);
      return c && value !== null ? { on: "natural", cmp: c, value } : null;
    }
    default:
      return null;
  }
}

const OUTCOMES: readonly Outcome[] = ["critical", "success", "failure", "fumble"];

function parseEffect(v: unknown): Effect | null {
  if (!isRecord(v)) return null;
  switch (v["do"]) {
    case "advantage":
    case "disadvantage":
    case "double-dice":
    case "max-dice":
      return { do: v["do"] };
    case "modifier": {
      const amount = int(v["amount"], -20, 20);
      return amount === null
        ? null
        : { do: "modifier", amount, perExhaustion: v["perExhaustion"] === true };
    }
    case "outcome": {
      const o = OUTCOMES.find((x) => x === v["outcome"]);
      return o ? { do: "outcome", outcome: o } : null;
    }
    case "note": {
      const t = text(v["text"], MAX_NOTE);
      return t ? { do: "note", text: t } : null;
    }
    default:
      return null;
  }
}

function parseRule(v: unknown, i: number): Rule | null {
  if (!isRecord(v)) return null;
  const when = parseTrigger(v["when"]);
  const effect = parseEffect(v["effect"]);
  if (!when || !effect || !effectsFor(when).includes(effect.do)) return null;
  const kinds = Array.isArray(v["kinds"])
    ? ROLL_KINDS.filter((k: RollKind) => (v["kinds"] as unknown[]).includes(k))
    : [];
  if (kinds.length === 0) return null;
  return {
    id: text(v["id"], 40) || `shared-${i}`,
    kinds,
    when,
    effect,
    enabled: v["enabled"] !== false,
    source: v["source"] === "srd" ? "srd" : "house",
  };
}

export function parseRuleSet(v: unknown): RuleSet | null {
  if (!isRecord(v) || v["v"] !== VERSION || !Array.isArray(v["rules"])) return null;
  const rules = v["rules"]
    .slice(0, MAX_RULES)
    .map(parseRule)
    .filter((r): r is Rule => r !== null);
  return {
    name: text(v["name"], MAX_NAME) || "Shared rules",
    heroicInspiration: v["heroicInspiration"] !== false,
    deathSaveDc: int(v["deathSaveDc"], 1, 30) ?? 10,
    rules,
  };
}
