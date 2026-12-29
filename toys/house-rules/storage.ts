import { fromJson, toJson } from "./share";
import { srd } from "./starters";
import type { GameSystem } from "./system";

const KEY = "epicurus.house-rules.v2";

export function loadSaved(): GameSystem {
  try {
    return fromJson(localStorage.getItem(KEY) ?? "") ?? srd();
  } catch {
    return srd();
  }
}

export function save(system: GameSystem): void {
  try {
    localStorage.setItem(KEY, toJson(system));
  } catch {
    // Private mode or full storage: the rules still work for this visit.
  }
}
