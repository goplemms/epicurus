import { useState } from "react";
import { ruleText } from "./describe";
import { type Option, Pick, PickCmp, PickNumber, signed, TextField } from "./fields";
import { LIMITS } from "./share";
import {
  type Condition,
  coherent,
  DIE_SIDES,
  type Effect,
  type GameSystem,
  newId,
  type Rule,
  shapesThrow,
  type Tone,
} from "./system";

function newCondition(on: Condition["on"], s: GameSystem): Condition {
  switch (on) {
    case "tracker":
      return { on, tracker: s.trackers[0]?.id ?? "", cmp: "gte", value: 1 };
    case "faces":
      return { on, cmp: "eq", value: s.rolls[0]?.dice[0]?.sides ?? 6, times: 1 };
    case "match":
      return { on, times: 2 };
    case "total":
      return { on, cmp: "gte", value: 10 };
    case "pass":
      return { on, by: 0 };
    case "miss":
      return { on, by: 1 };
  }
}

function newEffect(kind: Effect["do"], s: GameSystem): Effect {
  switch (kind) {
    case "add":
      return { do: kind, amount: 1, per: null };
    case "twice":
      return { do: kind, keep: "highest" };
    case "repeat":
      return { do: kind, as: "rolled" };
    case "extra":
      return { do: kind, count: 1, sides: 6 };
    case "explode":
      return { do: kind, from: 6 };
    case "result":
      return { do: kind, text: "Critical success", tone: "great" };
    case "note":
      return { do: kind, text: "Something happens!" };
    case "tracker":
      return { do: kind, tracker: s.trackers[0]?.id ?? "", op: "add", amount: 1 };
  }
}

const CONDITIONS: readonly Option<Condition["on"]>[] = [
  ["faces", "dice show…"],
  ["total", "the total is…"],
  ["pass", "the roll passes"],
  ["miss", "the roll fails"],
  ["match", "dice match"],
  ["tracker", "a tracker is…"],
];

const EFFECTS: readonly Option<Effect["do"]>[] = [
  ["result", "set the result"],
  ["note", "show a note"],
  ["tracker", "change a tracker"],
  ["add", "add or subtract"],
  ["twice", "roll twice, keep one"],
  ["repeat", "repeat the dice"],
  ["extra", "roll extra dice"],
  ["explode", "explode dice"],
];

const TONES: readonly Option<Tone>[] = [
  ["great", "great"],
  ["good", "good"],
  ["mixed", "mixed"],
  ["bad", "bad"],
  ["awful", "awful"],
];

export function RuleForm(props: {
  system: GameSystem;
  editing: Rule | null;
  onSave: (r: Rule) => void;
  onCancel: () => void;
}) {
  const { system, editing } = props;
  const [rolls, setRolls] = useState<string[]>(editing?.rolls ?? []);
  const [when, setWhen] = useState<Condition[]>(
    () => editing?.when ?? [newCondition("faces", system)],
  );
  const [effects, setEffects] = useState<Effect[]>(
    () => editing?.effects ?? [newEffect("result", system)],
  );

  const hasTrackers = system.trackers.length > 0;
  const ok =
    coherent(when, effects) &&
    effects.length > 0 &&
    effects.every((e) => !("text" in e) || e.text.trim() !== "");
  const full = !editing && system.rules.length >= LIMITS.rules;

  return (
    <section className="hr-card">
      <h2>{editing ? "Edit rule" : "New rule"}</h2>
      <fieldset className="hr-kinds" aria-label="Rolls this rule applies to">
        <span>On</span>
        <button type="button" aria-pressed={rolls.length === 0} onClick={() => setRolls([])}>
          every roll
        </button>
        {system.rolls.length > 1 &&
          system.rolls.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={rolls.includes(r.id)}
              onClick={() =>
                setRolls(rolls.includes(r.id) ? rolls.filter((x) => x !== r.id) : [...rolls, r.id])
              }
            >
              {r.name}
            </button>
          ))}
      </fieldset>

      {when.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no identity beyond their slot
        <div key={i} className="hr-row">
          <Pick
            label={i === 0 ? "when" : "and"}
            value={c.on}
            options={CONDITIONS.filter(([on]) => on !== "tracker" || hasTrackers)}
            onPick={(on) => setWhen(when.with(i, newCondition(on, system)))}
          />
          <ConditionFields
            condition={c}
            system={system}
            onChange={(next) => setWhen(when.with(i, next))}
          />
          <button
            type="button"
            className="hr-x"
            aria-label="Remove condition"
            onClick={() => setWhen(when.toSpliced(i, 1))}
          >
            ×
          </button>
        </div>
      ))}
      {when.length < LIMITS.parts && (
        <button
          type="button"
          onClick={() =>
            setWhen([...when, newCondition(hasTrackers ? "tracker" : "total", system)])
          }
        >
          {when.length === 0 ? "+ when (now: always)" : "+ and"}
        </button>
      )}

      {effects.map((e, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: effects have no identity beyond their slot
        <div key={i} className="hr-row">
          <Pick
            label={i === 0 ? "do this:" : "then"}
            value={e.do}
            options={EFFECTS.filter(([kind]) => kind !== "tracker" || hasTrackers)}
            onPick={(kind) => setEffects(effects.with(i, newEffect(kind, system)))}
          />
          <EffectFields
            effect={e}
            system={system}
            onChange={(next) => setEffects(effects.with(i, next))}
          />
          {effects.length > 1 && (
            <button
              type="button"
              className="hr-x"
              aria-label="Remove effect"
              onClick={() => setEffects(effects.toSpliced(i, 1))}
            >
              ×
            </button>
          )}
        </div>
      ))}
      {effects.length < LIMITS.parts && (
        <button type="button" onClick={() => setEffects([...effects, newEffect("note", system)])}>
          + then
        </button>
      )}

      <p className="hr-preview">{ruleText({ rolls, when, effects }, system)}</p>
      {!coherent(when, effects) && (
        <p className="hr-warn">
          “{EFFECTS.find(([k]) => effects.some((e) => e.do === k && shapesThrow(k)))?.[1]}” happens
          before the dice land, so this rule can only check trackers.
        </p>
      )}
      <div className="hr-row">
        <button
          type="button"
          disabled={!ok || full}
          onClick={() =>
            props.onSave({
              id: editing?.id ?? newId(),
              rolls,
              when,
              effects,
              enabled: editing?.enabled ?? true,
            })
          }
        >
          {editing ? "Save rule" : "Add rule"}
        </button>
        {editing && (
          <button type="button" onClick={props.onCancel}>
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}

function PickTracker(props: { system: GameSystem; value: string; onPick: (id: string) => void }) {
  return (
    <Pick
      bare
      label="Tracker"
      value={props.value}
      options={props.system.trackers.map((t) => [t.id, t.name] as const)}
      onPick={props.onPick}
    />
  );
}

function ConditionFields(props: {
  condition: Condition;
  system: GameSystem;
  onChange: (c: Condition) => void;
}) {
  const { condition: c, system, onChange } = props;
  switch (c.on) {
    case "tracker": {
      const max = system.trackers.find((t) => t.id === c.tracker)?.max ?? 1;
      return (
        <>
          <PickTracker
            system={system}
            value={c.tracker}
            onPick={(tracker) => onChange({ on: "tracker", tracker, cmp: "gte", value: 1 })}
          />
          {max === 1 ? (
            <Pick
              bare
              label="State"
              value={c.value}
              options={[
                [1, "on"],
                [0, "off"],
              ]}
              onPick={(value) => onChange({ ...c, cmp: "eq", value })}
            />
          ) : (
            <>
              <PickNumber
                bare
                label="Value"
                value={c.value}
                from={0}
                to={max}
                onPick={(value) => onChange({ ...c, value })}
              />
              <PickCmp value={c.cmp} onPick={(cmp) => onChange({ ...c, cmp })} />
            </>
          )}
        </>
      );
    }
    case "faces":
      return (
        <>
          <PickNumber
            bare
            label="Face"
            value={c.value}
            from={1}
            to={Math.max(...system.rolls.flatMap((r) => r.dice.map((d) => d.sides)), 20)}
            onPick={(value) => onChange({ ...c, value })}
          />
          <PickCmp value={c.cmp} onPick={(cmp) => onChange({ ...c, cmp })} />
          <PickNumber
            label="on"
            value={c.times}
            from={1}
            to={10}
            text={(n) => (n === 1 ? "any die" : `${n}+ dice`)}
            onPick={(times) => onChange({ ...c, times })}
          />
        </>
      );
    case "match":
      return (
        <PickNumber
          bare
          label="How many"
          value={c.times}
          from={2}
          to={10}
          text={(n) => `${n}+ the same`}
          onPick={(times) => onChange({ ...c, times })}
        />
      );
    case "total":
      return (
        <>
          <PickNumber
            bare
            label="Total"
            value={c.value}
            from={0}
            to={120}
            onPick={(value) => onChange({ ...c, value })}
          />
          <PickCmp value={c.cmp} onPick={(cmp) => onChange({ ...c, cmp })} />
        </>
      );
    case "pass":
    case "miss": {
      const least = c.on === "pass" ? 0 : 1;
      return (
        <PickNumber
          bare
          label="By"
          value={c.by}
          from={least}
          to={50}
          text={(n) => (n === least ? "by any amount" : `by ${n} or more`)}
          onPick={(by) => onChange({ ...c, by })}
        />
      );
    }
  }
}

function EffectFields(props: {
  effect: Effect;
  system: GameSystem;
  onChange: (e: Effect) => void;
}) {
  const { effect: e, system, onChange } = props;
  switch (e.do) {
    case "add":
      return (
        <>
          <PickNumber
            bare
            label="Amount"
            value={e.amount}
            from={-20}
            to={20}
            text={signed}
            onPick={(amount) => onChange({ ...e, amount })}
          />
          <Pick
            bare
            label="Scale"
            value={e.per}
            options={[
              [null, "once"],
              ...system.trackers.map((t) => [t.id, `per level of ${t.name}`] as const),
            ]}
            onPick={(per) => onChange({ ...e, per })}
          />
        </>
      );
    case "twice":
      return (
        <Pick
          bare
          label="Keep"
          value={e.keep}
          options={[
            ["highest", "keep the highest"],
            ["lowest", "keep the lowest"],
          ]}
          onPick={(keep) => onChange({ ...e, keep })}
        />
      );
    case "repeat":
      return (
        <Pick
          bare
          label="As"
          value={e.as}
          options={[
            ["rolled", "roll them again and add"],
            ["max", "add them again at their highest"],
          ]}
          onPick={(as) => onChange({ ...e, as })}
        />
      );
    case "extra":
      return (
        <>
          <PickNumber
            bare
            label="Number of dice"
            value={e.count}
            from={1}
            to={20}
            onPick={(count) => onChange({ ...e, count })}
          />
          <Pick
            bare
            label="Die"
            value={e.sides}
            options={DIE_SIDES.map((s) => [s, `d${s}`] as const)}
            onPick={(sides) => onChange({ ...e, sides })}
          />
        </>
      );
    case "explode":
      return (
        <PickNumber
          bare
          label="From"
          value={e.from}
          from={2}
          to={20}
          text={(n) => `on ${n} or higher`}
          onPick={(from) => onChange({ ...e, from })}
        />
      );
    case "result":
      return (
        <>
          <TextField
            label="to"
            value={e.text}
            max={LIMITS.text}
            onText={(text) => onChange({ ...e, text })}
          />
          <Pick
            label="which is"
            value={e.tone}
            options={TONES}
            onPick={(tone) => onChange({ ...e, tone })}
          />
        </>
      );
    case "note":
      return (
        <TextField
          label="saying"
          value={e.text}
          max={LIMITS.text}
          onText={(text) => onChange({ ...e, text })}
        />
      );
    case "tracker": {
      const max = system.trackers.find((t) => t.id === e.tracker)?.max ?? 1;
      return (
        <>
          <PickTracker
            system={system}
            value={e.tracker}
            onPick={(tracker) => onChange({ do: "tracker", tracker, op: "set", amount: 1 })}
          />
          <Pick
            bare
            label="How"
            value={e.op}
            options={[
              ["add", "change by"],
              ["set", "set to"],
            ]}
            onPick={(op) => onChange({ ...e, op, amount: 1 })}
          />
          <PickNumber
            bare
            label="Amount"
            value={e.amount}
            from={e.op === "set" ? 0 : -max}
            to={max}
            text={e.op === "set" ? String : signed}
            onPick={(amount) => onChange({ ...e, amount })}
          />
        </>
      );
    }
  }
}
