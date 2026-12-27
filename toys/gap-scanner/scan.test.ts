import { describe, expect, it } from "vitest";
import {
  isRelevant,
  type Net,
  parseReviews,
  parseSearch,
  type Review,
  type StoreApp,
} from "./apple.ts";
import { next } from "./history.ts";
import { appsToRead, runScan } from "./scan.ts";
import { findThemes, rank, scoreTerm } from "./score.ts";

const app = (id: number, ratings: number): StoreApp => ({
  id,
  name: `App ${id}`,
  ratings,
  stars: 4.8,
  updated: "2026-12-01",
  url: "",
  relevant: true,
});
const reviews = (low: number, high: number): Review[] => [
  ...Array.from({ length: low }, () => ({ stars: 1, title: "Bad", text: "It keeps crashing" })),
  ...Array.from({ length: high }, () => ({ stars: 5, title: "Good", text: "Love it" })),
];
const midSized = [app(1, 9_000), app(2, 8_000), app(3, 7_000), app(4, 6_000)];

describe("scoreTerm", () => {
  it("scores unhappy users above happy ones", () => {
    const sad = scoreTerm("a", midSized, new Map([[1, reviews(25, 25)]]));
    const glad = scoreTerm("a", midSized, new Map([[1, reviews(2, 48)]]));
    expect(sad.score).toBeGreaterThan(glad.score ?? 100);
  });

  it("does not call missing reviews happy", () => {
    const g = scoreTerm("a", midSized, new Map([[1, []]]));
    expect(g.unhappy).toBeNull();
    expect(g.score).toBeNull();
  });

  it("is not fooled by one giant among apps nobody uses", () => {
    const g = scoreTerm(
      "a",
      [app(1, 270_000), app(2, 3), app(3, 0)],
      new Map([[1, reviews(40, 10)]]),
    );
    expect(g.score).toBe(0);
  });

  it("counts tiny and giant apps against the room left", () => {
    const g = scoreTerm("a", [app(1, 90_000), app(2, 5_000), app(3, 900), app(4, 2)], new Map());
    expect(g).toMatchObject({ tiny: 1, giants: 1, room: 0.5 });
  });

  it("copes with no results", () => {
    expect(scoreTerm("a", [], new Map())).toMatchObject({ score: null, demand: 0, room: 0 });
  });
});

it("ranks unjudged searches last", () => {
  const good = scoreTerm("good", midSized, new Map([[1, reviews(25, 25)]]));
  const unknown = scoreTerm("unknown", midSized, new Map());
  expect(rank([unknown, good]).map((g) => g.term)).toEqual(["good", "unknown"]);
});

it("finds complaint themes, including curly apostrophes", () => {
  const themes = findThemes([
    { stars: 1, title: "Broken", text: "It won’t open, and I want a refund" },
    { stars: 2, title: "Meh", text: "Crashes daily" },
  ]);
  expect(themes[0]).toEqual({ label: "bugs and crashes", count: 2 });
  expect(themes).toContainEqual({ label: "billing and cancelling", count: 1 });
});

describe("parsing Apple's answers", () => {
  it("fills in missing ratings and drops unsafe links", () => {
    const json = { results: [{ trackId: 1, trackName: "New", trackViewUrl: "javascript:x" }, {}] };
    expect(parseSearch(json, "chore chart")).toEqual([
      { id: 1, name: "New", ratings: 0, stars: 0, updated: "", url: "", relevant: false },
    ]);
  });

  it("rejects an answer without results", () => {
    expect(() => parseSearch({}, "x")).toThrow();
  });

  it("reads one review, many, or none", () => {
    const entry = {
      "im:rating": { label: "2" },
      title: { label: "T" },
      content: { label: "a\n b" },
    };
    const parsed = { stars: 2, title: "T", text: "a b" };
    expect(parseReviews({ feed: { entry } })).toEqual([parsed]);
    expect(parseReviews({ feed: { entry: [entry, entry] } })).toEqual([parsed, parsed]);
    expect(parseReviews({ feed: {} })).toEqual([]);
  });
});

it("reads the three biggest apps that have enough ratings", () => {
  const ids = appsToRead([app(1, 50), app(2, 300), app(3, 900), app(4, 5_000), app(5, 400)]);
  expect(ids.map((a) => a.id)).toEqual([4, 3, 5]);
});

describe("isRelevant", () => {
  it("rejects apps that share one word with the search", () => {
    expect(isRelevant("game night planner", "Planner 5D: Home Design", "Plan your home")).toBe(
      false,
    );
    expect(isRelevant("game night planner", "Games Night Planner", "")).toBe(true);
  });

  it("accepts apps that only cover the search in their description", () => {
    const text = "Courses, coaching and live body doubling sessions";
    expect(isRelevant("body doubling", "Inflow - Manage Your ADHD", text)).toBe(true);
  });

  it("does not let unrelated apps affect the score", () => {
    const other = { ...app(9, 40_000), relevant: false };
    const g = scoreTerm("a", [...midSized, other], new Map([[9, reviews(50, 0)]]));
    expect(g).toMatchObject({ matching: 4, totalReviews: 0, score: null });
    expect(appsToRead([other])).toEqual([]);
  });
});

describe("runScan", () => {
  const found = JSON.stringify({
    results: [
      { trackId: 1, trackName: "One bad two", userRatingCount: 5_000, averageUserRating: 4.5 },
    ],
  });
  const category = { id: "x", label: "X", terms: ["one", "two"] };

  it("retries empty answers, reports failures and reads each app once", async () => {
    let first = true;
    const urls: string[] = [];
    const net: Net = {
      sleep: async () => {},
      fetch: async (url) => {
        urls.push(url);
        if (url.includes("customerreviews")) return new Response('{"feed":{}}');
        if (url.includes("term=bad")) return new Response("", { status: 403 });
        if (first) {
          first = false;
          return new Response("");
        }
        return new Response(found);
      },
    };
    const scan = await runScan({ ...category, terms: ["one", "bad", "two"] }, "us", { net });
    expect(scan.failed).toEqual(["bad"]);
    expect(scan.gaps.map((g) => g.term)).toEqual(["one", "two"]);
    expect(urls.filter((u) => u.includes("customerreviews"))).toHaveLength(1);
  });

  it("stops when cancelled instead of counting it as a failure", async () => {
    const abort = new AbortController();
    const net: Net = {
      sleep: async (_ms, signal) => signal?.throwIfAborted(),
      fetch: async () => {
        abort.abort();
        throw new Error("aborted");
      },
    };
    await expect(runScan(category, "us", { net, signal: abort.signal })).rejects.toThrow();
  });
});

it("remembers the previous scores for comparison", () => {
  const scan = (low: number) => ({
    category: "x",
    country: "us",
    at: "2026-12-27T00:00:00Z",
    gaps: [scoreTerm("a", midSized, new Map([[1, reviews(low, 50 - low)]]))],
    failed: [],
  });
  const one = next(null, scan(10));
  const two = next(one, scan(30));
  expect(one.before).toEqual({});
  expect(two.before).toEqual({ a: one.scan.gaps[0]?.score });
});
