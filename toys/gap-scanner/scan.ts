import {
  type Net,
  type Review,
  realNet,
  recentReviews,
  type StoreApp,
  searchApps,
} from "./apple.ts";
import type { Category } from "./categories.ts";
import { type Gap, rank, scoreTerm } from "./score.ts";

export interface Scan {
  category: string;
  country: string;
  /** ISO timestamp. */
  at: string;
  gaps: Gap[];
  /** Searches Apple never answered. */
  failed: string[];
}

export interface Progress {
  done: number;
  total: number;
  term: string;
}

/** Apple allows about 20 searches a minute. */
const SEARCH_GAP_MS = 3_200;
const REVIEW_GAP_MS = 500;
const APPS_READ_PER_TERM = 3;
/** Smaller apps than this rarely have enough written reviews to be worth a request. */
const MIN_RATINGS_TO_READ = 200;

/** The best-known apps in the results: their unhappy users are the ones to win over. */
export function appsToRead(apps: readonly StoreApp[]): StoreApp[] {
  return apps
    .slice(0, 10)
    .filter((a) => a.relevant && a.ratings >= MIN_RATINGS_TO_READ)
    .sort((a, b) => b.ratings - a.ratings)
    .slice(0, APPS_READ_PER_TERM);
}

export async function runScan(
  category: Category,
  country: string,
  opts: { net?: Net; signal?: AbortSignal; onProgress?: (p: Progress) => void } = {},
): Promise<Scan> {
  const { net = realNet, signal, onProgress } = opts;
  const reviews = new Map<number, Review[]>();
  const gaps: Gap[] = [];
  const failed: string[] = [];
  const total = category.terms.length;

  for (const [i, term] of category.terms.entries()) {
    onProgress?.({ done: i, total, term });
    if (i > 0) await net.sleep(SEARCH_GAP_MS, signal);

    let apps: StoreApp[];
    try {
      apps = await searchApps(term, country, net, signal);
    } catch {
      signal?.throwIfAborted();
      failed.push(term);
      continue;
    }

    for (const app of appsToRead(apps)) {
      if (reviews.has(app.id)) continue;
      await net.sleep(REVIEW_GAP_MS, signal);
      try {
        reviews.set(app.id, await recentReviews(app.id, country, net, signal));
      } catch {
        // Scored without this app; too few reviews overall shows up as "can't judge".
        signal?.throwIfAborted();
      }
    }
    gaps.push(scoreTerm(term, apps, reviews));
  }
  onProgress?.({ done: total, total, term: "" });

  return {
    category: category.id,
    country,
    at: new Date().toISOString(),
    gaps: rank(gaps),
    failed,
  };
}
