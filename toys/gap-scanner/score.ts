import type { Review, StoreApp } from "./apple.ts";

/** At or under this many ratings, an app has yet to find an audience. */
export const TINY = 10;
/** Over this many ratings, an app is very hard to displace. */
export const GIANT = 50_000;
/** Below this many written reviews we can't say how unhappy people are. */
export const MIN_REVIEWS = 20;
export const LOW_STARS = 3;

export interface Theme {
  label: string;
  count: number;
}

export interface Quote {
  app: string;
  stars: number;
  title: string;
  text: string;
}

export interface Gap {
  term: string;
  /** 0-100, or null when too few written reviews came back to judge. */
  score: number | null;
  /** Each part is 0-1; unhappy is null when unknown. */
  demand: number;
  unhappy: number | null;
  room: number;
  /** How many of the top apps are really about this search. The rest is not scored. */
  matching: number;
  tiny: number;
  giants: number;
  lowReviews: number;
  totalReviews: number;
  themes: Theme[];
  quotes: Quote[];
  apps: StoreApp[];
}

const THEMES: readonly (readonly [string, RegExp])[] = [
  [
    "price and subscriptions",
    /\b(subscri\w*|pay(ing|wall)?|paid|price[ds]?|pric(ey|ing)|expensive|money|premium|free trial)\b/i,
  ],
  [
    "billing and cancelling",
    /\b(cancel\w*|refund\w*|scam\w*|charged|unsubscrib\w*|auto.?renew\w*)\b/i,
  ],
  [
    "bugs and crashes",
    /\b(bugs?|buggy|crash\w*|glitch\w*|freez\w*|froze|broken|won'?t (open|load|work)|(not|stopped) working)\b/i,
  ],
  [
    "too complicated",
    /\b(bloat\w*|complicated|confus\w*|clutter\w*|overwhelm\w*|too (many|much)|unintuitive|not intuitive|hard to use)\b/i,
  ],
  ["sign-up hassle", /\b(sign.?up|log.?in|onboarding|survey|questionnaire|create an account)\b/i],
  ["ads", /\b(ads|adverts?|advertis\w*|pop.?ups?)\b/i],
  ["sync and lost data", /\b(sync\w*|lost (all|my|every)\w*|back.?up|data loss|disappeared)\b/i],
  ["missing features", /\b(wish|please add|would be nice|needs? (a|an|to|more)|missing|lacks?)\b/i],
];

/** How many low reviews mention each theme, most common first. One review can count for several. */
export function findThemes(reviews: readonly Review[]): Theme[] {
  return THEMES.map(([label, re]) => ({
    label,
    count: reviews.filter((r) => re.test(`${r.title} ${r.text}`.replaceAll("’", "'"))).length,
  }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count);
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Rates one search. A gap needs demand AND unhappy users AND room, so the parts are
 * multiplied (geometric mean): one near-zero part sinks the score.
 */
export function scoreTerm(
  term: string,
  apps: readonly StoreApp[],
  reviews: ReadonlyMap<number, readonly Review[]>,
): Gap {
  const top = apps.slice(0, 10);
  const matching = top.filter((a) => a.relevant);
  const counts = matching.map((a) => a.ratings).sort((a, b) => b - a);
  // The third-biggest app, so one loosely related giant can't fake demand on its own.
  const demand = clamp(Math.log10(1 + (counts[2] ?? 0)) / 5);

  const tiny = matching.filter((a) => a.ratings <= TINY).length;
  const giants = matching.filter((a) => a.ratings > GIANT).length;
  // Mid-sized apps are the proof that a small maker can get a foothold here.
  const room = matching.length === 0 ? 0 : (matching.length - tiny - giants) / matching.length;

  const read = matching.flatMap((app) => (reviews.get(app.id) ?? []).map((r) => ({ app, r })));
  const low = read.filter(({ r }) => r.stars <= LOW_STARS);
  const unhappy = read.length < MIN_REVIEWS ? null : low.length / read.length;

  const score =
    unhappy === null ? null : Math.round(100 * Math.cbrt(demand * clamp(unhappy / 0.6) * room));

  return {
    term,
    score,
    demand,
    unhappy,
    room,
    matching: matching.length,
    tiny,
    giants,
    lowReviews: low.length,
    totalReviews: read.length,
    themes: findThemes(low.map(({ r }) => r)),
    quotes: pickQuotes(low),
    apps: top,
  };
}

/** Up to three low reviews with something to say, from different apps where possible. */
function pickQuotes(low: readonly { app: StoreApp; r: Review }[]): Quote[] {
  const useful = low
    .filter(({ r }) => r.text.length >= 60)
    .map(({ app, r }) => ({ app, r, themes: findThemes([r]).length }))
    .sort((a, b) => b.themes - a.themes);
  const firstPerApp = useful.filter((q, i) => useful.findIndex((o) => o.app.id === q.app.id) === i);
  const rest = useful.filter((q) => !firstPerApp.includes(q));
  return [...firstPerApp, ...rest].slice(0, 3).map(({ app, r }) => ({
    app: app.name,
    stars: r.stars,
    title: r.title,
    text: r.text.length > 240 ? `${r.text.slice(0, 240).trimEnd()}…` : r.text,
  }));
}

/** Best gap first; searches we couldn't judge go last. */
export function rank(gaps: readonly Gap[]): Gap[] {
  return [...gaps].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
