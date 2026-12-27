import type { Scan } from "./scan.ts";

/** The latest scan for a category, plus the scores from the one before it. */
export interface Saved {
  scan: Scan;
  before: Record<string, number>;
}

const key = (category: string, country: string) => `gap-scanner:v1:${category}:${country}`;

export function load(category: string, country: string): Saved | null {
  try {
    const raw = localStorage.getItem(key(category, country));
    const saved = raw ? (JSON.parse(raw) as Partial<Saved>) : null;
    return saved && Array.isArray(saved.scan?.gaps) && saved.before ? (saved as Saved) : null;
  } catch {
    return null;
  }
}

/** Makes `scan` the latest, keeping the last known score of each search for comparison. */
export function next(previous: Saved | null, scan: Scan): Saved {
  const before = { ...previous?.before };
  for (const g of previous?.scan.gaps ?? []) if (g.score !== null) before[g.term] = g.score;
  return { scan, before };
}

export function save(saved: Saved): void {
  try {
    localStorage.setItem(key(saved.scan.category, saved.scan.country), JSON.stringify(saved));
  } catch {
    // Storage full or blocked: the scan still shows, it just won't be remembered.
  }
}
