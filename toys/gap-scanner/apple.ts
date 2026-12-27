/** Apple's public search API and review feed. Both allow calls straight from the browser. */

export interface StoreApp {
  id: number;
  name: string;
  ratings: number;
  stars: number;
  updated: string;
  url: string;
  /** False when Apple padded the results with an app about something else. */
  relevant: boolean;
}

export interface Review {
  stars: number;
  title: string;
  text: string;
}

export interface Net {
  fetch: (url: string, init: { signal?: AbortSignal }) => Promise<Response>;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export const realNet: Net = {
  fetch: (url, init) => fetch(url, init),
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const onAbort = () => {
        clearTimeout(timer);
        reject(signal?.reason);
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal?.addEventListener("abort", onAbort, { once: true });
    }),
};

const RETRY_WAITS = [5_000, 15_000];

/** Apple sometimes answers with an empty body or a 403 when busy, so wait and try again. */
async function getJson(url: string, net: Net, signal?: AbortSignal): Promise<unknown> {
  let problem = "";
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await net.fetch(url, signal ? { signal } : {});
      const body = await res.text();
      if (res.ok && body.trim()) return JSON.parse(body);
      problem = res.ok ? "empty answer" : `HTTP ${res.status}`;
    } catch (err) {
      signal?.throwIfAborted();
      problem = err instanceof Error ? err.message : String(err);
    }
    const wait = RETRY_WAITS[attempt];
    if (wait === undefined) throw new Error(`Apple didn't answer (${problem})`);
    await net.sleep(wait, signal);
  }
}

export async function searchApps(
  term: string,
  country: string,
  net: Net = realNet,
  signal?: AbortSignal,
): Promise<StoreApp[]> {
  const query = new URLSearchParams({ term, country, entity: "software", limit: "10" });
  return parseSearch(await getJson(`https://itunes.apple.com/search?${query}`, net, signal), term);
}

/** The latest 50 written reviews. An empty list means "no data", not "no complaints". */
export async function recentReviews(
  id: number,
  country: string,
  net: Net = realNet,
  signal?: AbortSignal,
): Promise<Review[]> {
  const url = `https://itunes.apple.com/${country}/rss/customerreviews/page=1/id=${id}/sortby=mostrecent/json`;
  return parseReviews(await getJson(url, net, signal));
}

interface RawApp {
  trackId?: unknown;
  trackName?: unknown;
  userRatingCount?: unknown;
  averageUserRating?: unknown;
  currentVersionReleaseDate?: unknown;
  trackViewUrl?: unknown;
  description?: unknown;
}

const num = (v: unknown) => (typeof v === "number" ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2);

/** "planner", "planning" and "plans" should all match, so compare the start of each word. */
const stem = (w: string) => w.slice(0, Math.max(4, w.length - 3));

/** Most of the search is in the app's name, or all of it is in its name and description. */
export function isRelevant(term: string, name: string, description: string): boolean {
  const wanted = words(term).map(stem);
  const hits = (text: string) => {
    const have = words(text);
    return wanted.filter((w) => have.some((h) => h.startsWith(w))).length;
  };
  return hits(name) > wanted.length / 2 || hits(`${name} ${description}`) === wanted.length;
}

export function parseSearch(json: unknown, term: string): StoreApp[] {
  const results = (json as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) throw new Error("Apple sent a search answer I can't read");
  return (results as RawApp[])
    .filter((a) => typeof a.trackId === "number" && typeof a.trackName === "string")
    .map((a) => ({
      id: num(a.trackId),
      name: str(a.trackName),
      ratings: num(a.userRatingCount),
      stars: num(a.averageUserRating),
      updated: str(a.currentVersionReleaseDate).slice(0, 10),
      url: str(a.trackViewUrl).startsWith("https://") ? str(a.trackViewUrl) : "",
      relevant: isRelevant(term, str(a.trackName), str(a.description)),
    }));
}

interface Label {
  label?: unknown;
}
interface RawReview {
  "im:rating"?: Label;
  title?: Label;
  content?: Label;
}

export function parseReviews(json: unknown): Review[] {
  const entry = (json as { feed?: { entry?: unknown } } | null)?.feed?.entry;
  // The feed gives a bare object instead of a list when there is one entry.
  const list = (Array.isArray(entry) ? entry : entry ? [entry] : []) as RawReview[];
  return list
    .map((r) => ({
      stars: Number(str(r["im:rating"]?.label)),
      title: str(r.title?.label),
      text: str(r.content?.label).replace(/\s+/g, " ").trim(),
    }))
    .filter((r) => r.stars >= 1 && r.stars <= 5);
}
