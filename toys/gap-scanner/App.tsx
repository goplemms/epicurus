import { useEffect, useRef, useState } from "react";
import { CATEGORIES } from "./categories.ts";
import { load, next, type Saved, save } from "./history.ts";
import { type Progress, runScan, type Scan } from "./scan.ts";
import type { Gap } from "./score.ts";
import "./gaps.css";

const COUNTRIES = [
  ["us", "United States"],
  ["gb", "United Kingdom"],
  ["ca", "Canada"],
  ["au", "Australia"],
] as const;

const FIRST = CATEGORIES[0]?.id ?? "";

export function App() {
  const [categoryId, setCategoryId] = useState(FIRST);
  const [country, setCountry] = useState("us");
  const [saved, setSaved] = useState<Saved | null>(() => load(FIRST, "us"));
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  const choose = (category: string, where: string) => {
    setCategoryId(category);
    setCountry(where);
    setSaved(load(category, where));
    setError("");
  };

  const scan = async () => {
    const category = CATEGORIES.find((c) => c.id === categoryId);
    if (!category) return;
    const abort = new AbortController();
    running.current = abort;
    setError("");
    setProgress({ done: 0, total: category.terms.length, term: "" });
    try {
      const result = await runScan(category, country, {
        signal: abort.signal,
        onProgress: setProgress,
      });
      if (result.gaps.length === 0) {
        setError("Apple didn't answer any of the searches. Try again in a few minutes.");
      } else {
        const latest = next(saved, result);
        save(latest);
        setSaved(latest);
      }
    } catch {
      if (!abort.signal.aborted) setError("The scan stopped unexpectedly. Try again.");
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  return (
    <>
      <div className="gap-controls">
        <label>
          Category
          <select
            value={categoryId}
            disabled={busy}
            onChange={(e) => choose(e.target.value, country)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Store
          <select
            value={country}
            disabled={busy}
            onChange={(e) => choose(categoryId, e.target.value)}
          >
            {COUNTRIES.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {busy ? (
          <button type="button" onClick={() => running.current?.abort()}>
            Stop
          </button>
        ) : (
          <button type="button" onClick={scan}>
            {saved ? "Scan again" : "Scan"}
          </button>
        )}
      </div>

      <div aria-live="polite">
        {progress && (
          <p className="gap-note">
            {progress.term ? `Checking “${progress.term}”` : "Starting"} ({progress.done} of{" "}
            {progress.total} done). A scan takes about 40 seconds, longer if Apple is busy.
          </p>
        )}
        {error && <p className="gap-error">{error}</p>}
      </div>

      {saved ? (
        <Results saved={saved} />
      ) : (
        !busy && (
          <p className="gap-note">
            Runs eight App Store searches and reads recent reviews of the biggest apps in each.
          </p>
        )
      )}
    </>
  );
}

function Results({ saved }: { saved: Saved }) {
  const { scan, before } = saved;
  return (
    <>
      <p className="gap-note">
        Scanned {new Date(scan.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.{" "}
        <button type="button" className="gap-link" onClick={() => download(scan)}>
          Download the data
        </button>
      </p>
      <ol className="gaps">
        {scan.gaps.map((g) => (
          <GapRow key={g.term} gap={g} before={before[g.term]} />
        ))}
      </ol>
      {scan.failed.length > 0 && (
        <p className="gap-error">Apple didn't answer for: {scan.failed.join(", ")}.</p>
      )}
      <p className="gap-note">
        A high score means people want this, many recent reviews are unhappy, and mid-sized apps
        have found room. It's a lead to look into, not proof. Apple doesn't share downloads, so
        ratings stand in for demand.
      </p>
    </>
  );
}

function GapRow({ gap, before }: { gap: Gap; before: number | undefined }) {
  const change = gap.score !== null && before !== undefined ? gap.score - before : 0;
  return (
    <li>
      <details>
        <summary>
          <span className="gap-score">{gap.score ?? "?"}</span>
          <span className="gap-main">
            <strong>{gap.term}</strong>
            {change !== 0 && (
              <span className="gap-change">
                {change > 0 ? `up ${change}` : `down ${-change}`} since last scan
              </span>
            )}
            <span className="gap-why">{explain(gap)}</span>
          </span>
        </summary>
        {gap.themes.length > 0 && (
          <>
            <h3>What unhappy reviews mention</h3>
            <ul className="gap-themes">
              {gap.themes.slice(0, 5).map((t) => (
                <li key={t.label}>
                  {t.label} <b>{t.count}</b>
                </li>
              ))}
            </ul>
          </>
        )}
        {gap.quotes.map((q) => (
          <blockquote key={`${q.app}${q.title}${q.text}`}>
            <b>{q.title}</b> {q.text}
            <cite>
              {q.stars} of 5 stars, {q.app}
            </cite>
          </blockquote>
        ))}
        <h3>Top apps</h3>
        <ul className="gap-apps">
          {gap.apps.map((a) => (
            <li key={a.id} className={a.relevant ? undefined : "gap-other"}>
              {a.url ? (
                <a href={a.url} target="_blank" rel="noreferrer">
                  {a.name}
                </a>
              ) : (
                a.name
              )}
              <span>
                {a.ratings === 0
                  ? "no ratings"
                  : `${a.ratings.toLocaleString()} ratings, ${a.stars.toFixed(1)} stars`}
                {!a.relevant && ", not counted"}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

function explain(g: Gap): string {
  const mood =
    g.unhappy === null
      ? "Too few written reviews to judge"
      : `${Math.round(g.unhappy * 100)}% of ${g.totalReviews} recent reviews are 3 stars or lower`;
  const crowd = [
    g.matching < 5 ? `only ${g.matching} of ${g.apps.length} top apps match this search` : "",
    g.tiny > 0
      ? `${g.tiny} of ${g.matching} matching apps ${g.tiny === 1 ? "has" : "have"} almost no ratings`
      : "",
    g.giants > 0 ? `${g.giants} ${g.giants === 1 ? "is a giant" : "are giants"}` : "",
  ].filter(Boolean);
  return `${[mood, ...crowd].join("; ")}.`;
}

function download(scan: Scan) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(scan, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `gaps-${scan.category}-${scan.country}-${scan.at.slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
