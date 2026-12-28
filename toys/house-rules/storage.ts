import { type RuleSet, srdRuleSet } from "./rules";
import { decodeRuleSet, encodeRuleSet } from "./share";

const KEY = "epicurus.house-rules.v1";

export function loadSaved(): RuleSet {
  try {
    const code = localStorage.getItem(KEY);
    return (code && decodeRuleSet(code)) || srdRuleSet();
  } catch {
    return srdRuleSet();
  }
}

export function save(set: RuleSet): void {
  try {
    localStorage.setItem(KEY, encodeRuleSet(set));
  } catch {
    // Private mode or full storage: the rules still work for this visit.
  }
}

/** The rule set in the page's #hash, if any. */
export function fromHash(hash: string): RuleSet | null {
  const code = hash.replace(/^#/, "").replace(/^rules=/, "");
  return code ? decodeRuleSet(code) : null;
}

export function shareUrl(set: RuleSet, base: string): string {
  return `${base.split("#")[0]}#rules=${encodeRuleSet(set)}`;
}
