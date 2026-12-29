import { useState } from "react";
import { ruleText } from "./describe";
import {
  cryptoRng,
  type Roll,
  type RollRequest,
  reroll,
  roll,
  type Trackers,
  trackersAfter,
} from "./engine";
import { Check, DicePicker, Pick, PickNumber, range, signed } from "./fields";
import { appliesTo, type DiceTerm, type GameSystem, type RollType, type Tracker } from "./system";

/** What the player last picked for one kind of roll. */
interface Picks {
  modifier: number;
  target: number | null;
  dice: DiceTerm[] | null;
}
const NO_PICKS: Picks = { modifier: 0, target: null, dice: null };

function highestTarget(type: RollType, dice: DiceTerm[]): number {
  const count = dice.reduce((n, d) => n + d.count, 0);
  const max = dice.reduce((n, d) => n + d.count * d.sides, 0);
  return type.read === "count" ? count : max + 10;
}

/** Whether a tracker matters to a roll, so the player only sees the switches that do something. */
function matters(system: GameSystem, t: Tracker, rollId: string): boolean {
  return system.rules.some(
    (r) =>
      appliesTo(r, rollId) &&
      (r.when.some((c) => c.on === "tracker" && c.tracker === t.id) ||
        r.effects.some((e) => e.do === "add" && e.per === t.id)),
  );
}

export function Table({ system }: { system: GameSystem }) {
  const [trackers, setTrackers] = useState<Trackers>({});
  // Trackers without the current roll's changes, so a reroll can replace those changes.
  const [base, setBase] = useState<Trackers>({});
  const [rollId, setRollId] = useState("");
  const [picks, setPicks] = useState<Record<string, Picks>>({});
  const [log, setLog] = useState<{ n: number; roll: Roll }[]>([]);

  const type = system.rolls.find((r) => r.id === rollId) ?? system.rolls[0];
  if (!type) return <p>Add a kind of roll on the Rules tab first.</p>;

  const mine = picks[type.id] ?? NO_PICKS;
  const setMine = (over: Partial<Picks>) =>
    setPicks((p) => ({ ...p, [type.id]: { ...mine, ...over } }));
  const dice = (type.pickDice && mine.dice) || type.dice;
  const current = log[0]?.roll;
  const spend = system.trackers.find((t) => t.id === system.rerollWith);
  const canReroll = spend !== undefined && (trackers[spend.id] ?? 0) > 0;

  const setTracker = (id: string, value: number) => {
    setTrackers((t) => ({ ...t, [id]: value }));
    setBase((t) => ({ ...t, [id]: value }));
  };

  const onRoll = () => {
    const req: RollRequest = { type, modifier: mine.modifier, target: mine.target, dice };
    const r = roll(req, system, trackers, cryptoRng);
    setBase(trackers);
    setTrackers(trackersAfter(r, system, trackers));
    setLog((l) => [{ n: (l[0]?.n ?? 0) + 1, roll: r }, ...l].slice(0, 12));
  };

  const onReroll = (index: number) => {
    if (!current || !canReroll) return;
    const r = reroll(current, system, index, cryptoRng);
    if (r === current) return;
    // Pay from what the player has now, which may include a point this roll just gave.
    const from = { ...base, [spend.id]: (trackers[spend.id] ?? 0) - 1 };
    setBase(from);
    const after = trackersAfter(r, system, from);
    setTrackers({ ...after, [spend.id]: from[spend.id] ?? 0 });
    setLog((l) => l.map((x, i) => (i === 0 ? { ...x, roll: r } : x)));
  };

  const control = (t: Tracker) =>
    t.max === 1 ? (
      <Check
        key={t.id}
        label={t.name}
        on={(trackers[t.id] ?? 0) > 0}
        onCheck={(on) => setTracker(t.id, on ? 1 : 0)}
      />
    ) : (
      <PickNumber
        key={t.id}
        label={t.name}
        value={Math.min(t.max, trackers[t.id] ?? 0)}
        from={0}
        to={t.max}
        onPick={(n) => setTracker(t.id, n)}
      />
    );

  const character = system.trackers.filter((t) => t.scope === "character");
  const beside = system.trackers.filter((t) => t.scope === "roll" && matters(system, t, type.id));

  return (
    <>
      {character.length > 0 && (
        <section className="hr-card">
          <h2>You</h2>
          <div className="hr-row">{character.map(control)}</div>
        </section>
      )}

      <section className="hr-card">
        {system.rolls.length > 1 && (
          <fieldset className="hr-kinds" aria-label="Kind of roll">
            {system.rolls.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={r.id === type.id}
                onClick={() => setRollId(r.id)}
              >
                {r.name}
              </button>
            ))}
          </fieldset>
        )}
        {type.pickDice && <DicePicker dice={dice} onDice={(d) => setMine({ dice: d })} />}
        <div className="hr-row">
          <PickNumber
            label="Modifier"
            value={mine.modifier}
            from={-10}
            to={20}
            text={signed}
            onPick={(modifier) => setMine({ modifier })}
          />
          {type.target.from === "player" && (
            <Pick
              label={type.target.label}
              value={mine.target}
              options={[
                [null, "not set"],
                ...range(1, highestTarget(type, dice)).map((n) => [n, `${n}`] as const),
              ]}
              onPick={(target) => setMine({ target })}
            />
          )}
          {type.target.from === "fixed" && (
            <span className="hr-muted">
              {type.target.label} {type.target.value}
            </span>
          )}
          {beside.map(control)}
        </div>
        <button type="button" className="hr-roll" onClick={onRoll}>
          Roll {type.name}
        </button>
      </section>

      {current && (
        <Result
          roll={current}
          system={system}
          spend={canReroll ? spend.name : null}
          onReroll={onReroll}
        />
      )}

      {log.length > 1 && (
        <section className="hr-log">
          <h2>Earlier</h2>
          <ul>
            {log.slice(1).map(({ n, roll: r }) => (
              <li key={n}>
                {r.request.type.name}: {r.result.total}
                {r.result.outcome && ` · ${r.result.outcome.text}`}
                {r.rerolled && " (rerolled)"}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Result(props: {
  roll: Roll;
  system: GameSystem;
  /** The tracker that pays for a reroll, when there is some to spend. */
  spend: string | null;
  onReroll: (i: number) => void;
}) {
  const { roll: r, system, spend } = props;
  const res = r.result;
  const { type } = r.request;
  const fired = res.applied.flatMap((a) => {
    const rule = system.rules.find((x) => x.id === a.rule);
    // Setting a tracker to what it already was is housekeeping, not news.
    const effects = a.effects.filter(
      (e) => !(e.do === "tracker" && e.op === "set" && e.amount === (r.before[e.tracker] ?? 0)),
    );
    return rule && effects.length > 0
      ? [{ id: a.rule, text: ruleText({ ...rule, effects }, system) }]
      : [];
  });
  return (
    <section className={`hr-card hr-result hr-${res.outcome?.tone ?? "plain"}`} aria-live="polite">
      <div className="hr-dice">
        {res.dice.map((d, i) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: dice keep their order
            key={i}
            type="button"
            className={`hr-die${d.dropped ? " dropped" : ""}${d.fixed ? " fixed" : ""}${
              type.read === "count" && d.value >= type.countFrom ? " counted" : ""
            }`}
            disabled={spend === null || d.fixed}
            onClick={() => props.onReroll(i)}
          >
            <small>d{d.sides}</small>
            {d.value}
          </button>
        ))}
        {res.modifier !== 0 && <span className="hr-mod">{signed(res.modifier)}</span>}
      </div>
      <p className="hr-total">
        {res.total}
        {res.target !== null && (
          <span className="hr-muted">
            {" "}
            {type.target.label} {res.target}
          </span>
        )}
      </p>
      {res.outcome && <p className="hr-outcome">{res.outcome.text}</p>}
      {res.notes.map((n) => (
        <p key={n} className="hr-note">
          {n}
        </p>
      ))}
      {spend !== null && <p className="hr-muted">Tap a die to reroll it with {spend}.</p>}
      {r.rerolled && <p className="hr-muted">Rerolled.</p>}
      {fired.length > 0 && (
        <ul className="hr-fired">
          {fired.map((f) => (
            <li key={f.id}>{f.text}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
