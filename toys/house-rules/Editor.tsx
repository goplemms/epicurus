import { useState } from "react";
import { ruleText } from "./describe";
import { Check, DicePicker, Pick, PickNumber, TextField } from "./fields";
import { RuleForm } from "./RuleForm";
import { LIMITS, shareUrl } from "./share";
import { HOUSE_PRESETS, STARTERS } from "./starters";
import {
  type GameSystem,
  newId,
  type RollType,
  type Rule,
  type Tracker,
  trackerInUse,
} from "./system";

/** Puts `item` in place of the one with its id, or at the end if it's new. */
function put<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((x) => x.id === item.id)
    ? items.map((x) => (x.id === item.id ? item : x))
    : [...items, item];
}

export function Editor(props: {
  system: GameSystem;
  onChange: (s: GameSystem, swapped?: boolean) => void;
}) {
  const { system, onChange } = props;
  const change = (over: Partial<GameSystem>) => onChange({ ...system, ...over });
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);

  const onShare = async () => {
    const url = await shareUrl(system, location.href);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", url);
    }
  };

  const swapTo = (id: string | null) => {
    const starter = STARTERS.find((s) => s.id === id);
    if (starter && window.confirm(`Replace everything here with “${starter.label}”?`)) {
      onChange(starter.make(), true);
    }
  };

  const deleteRoll = (id: string) => {
    // A rule left with no rolls would mean "every roll", so it goes with its last one.
    const rules = system.rules
      .filter((r) => !(r.rolls.length === 1 && r.rolls[0] === id))
      .map((r) => ({ ...r, rolls: r.rolls.filter((x) => x !== id) }));
    change({ rolls: system.rolls.filter((r) => r.id !== id), rules });
    setEditing(null);
  };

  const presets = HOUSE_PRESETS.filter(({ rule }) => {
    const uses = [...rule.when, ...rule.effects].flatMap((x) =>
      "tracker" in x ? [x.tracker] : [],
    );
    return (
      rule.rolls.every((id) => system.rolls.some((r) => r.id === id)) &&
      uses.every((id) => system.trackers.some((t) => t.id === id))
    );
  });

  return (
    <>
      <section className="hr-card">
        <div className="hr-row">
          <TextField
            label="Name"
            value={system.name}
            max={LIMITS.name}
            onText={(name) => change({ name })}
          />
          <button type="button" onClick={onShare}>
            {copied ? "Link copied" : "Copy share link"}
          </button>
        </div>
        <div className="hr-row">
          <Pick
            label="Start from"
            value={null as string | null}
            options={[[null, "pick a system…"], ...STARTERS.map((s) => [s.id, s.label] as const)]}
            onPick={swapTo}
          />
        </div>
      </section>

      <section className="hr-card">
        <h2>Trackers</h2>
        <p className="hr-muted">
          Numbers and switches your rules can read and change: conditions, luck points, resources.
        </p>
        {system.trackers.map((t) => (
          <TrackerRow
            key={t.id}
            tracker={t}
            inUse={trackerInUse(system, t.id)}
            onSave={(next) => change({ trackers: put(system.trackers, next) })}
            onDelete={() => change({ trackers: system.trackers.filter((x) => x.id !== t.id) })}
          />
        ))}
        <div className="hr-row">
          <button
            type="button"
            disabled={system.trackers.length >= LIMITS.trackers}
            onClick={() =>
              change({
                trackers: [
                  ...system.trackers,
                  { id: newId(), name: "New tracker", max: 1, scope: "character" },
                ],
              })
            }
          >
            Add tracker
          </button>
          <Pick
            label="Reroll a die by spending"
            value={system.rerollWith}
            options={[
              [null, "nothing (no rerolls)"],
              ...system.trackers.map((t) => [t.id, `1 ${t.name}`] as const),
            ]}
            onPick={(rerollWith) => change({ rerollWith })}
          />
        </div>
      </section>

      <section className="hr-card">
        <h2>Kinds of roll</h2>
        {system.rolls.map((r) => (
          <RollEditor
            key={r.id}
            type={r}
            onSave={(next) => change({ rolls: put(system.rolls, next) })}
            onDelete={system.rolls.length > 1 ? () => deleteRoll(r.id) : null}
          />
        ))}
        <button
          type="button"
          disabled={system.rolls.length >= LIMITS.rolls}
          onClick={() =>
            change({
              rolls: [
                ...system.rolls,
                {
                  id: newId(),
                  name: "New roll",
                  dice: [{ count: 1, sides: 20 }],
                  pickDice: false,
                  read: "sum",
                  countFrom: 5,
                  target: { from: "none", label: "Target", value: 10 },
                  pass: "gte",
                  passText: "Success",
                  failText: "Failure",
                },
              ],
            })
          }
        >
          Add roll
        </button>
      </section>

      <section className="hr-card">
        <h2>Rules</h2>
        <p className="hr-muted">When two rules set the result, the lower one in the list wins.</p>
        <ol className="hr-rules">
          {system.rules.map((r, i) => (
            <li key={r.id} className={r.enabled ? "" : "off"}>
              <Check
                label={ruleText(r, system)}
                on={r.enabled}
                onCheck={(enabled) => change({ rules: put(system.rules, { ...r, enabled }) })}
              />
              <button type="button" className="hr-x" onClick={() => setEditing(r)}>
                edit
              </button>
              <button
                type="button"
                className="hr-x"
                aria-label="Move up"
                disabled={i === 0}
                onClick={() => {
                  const rules = system.rules.filter((x) => x.id !== r.id);
                  rules.splice(i - 1, 0, r);
                  change({ rules });
                }}
              >
                ↑
              </button>
              <button
                type="button"
                className="hr-x"
                aria-label="Delete rule"
                onClick={() => {
                  change({ rules: system.rules.filter((x) => x.id !== r.id) });
                  if (editing?.id === r.id) setEditing(null);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ol>
        {presets.length > 0 && (
          <Pick
            label="Add a common house rule"
            value={null as string | null}
            options={[[null, "pick one…"], ...presets.map((p) => [p.label, p.label] as const)]}
            onPick={(label) => {
              const p = presets.find((x) => x.label === label);
              if (p && system.rules.length < LIMITS.rules) {
                change({ rules: [...system.rules, { ...p.rule, id: newId() }] });
              }
            }}
          />
        )}
      </section>

      <RuleForm
        key={`${editing?.id}-${system.rules.length}-${system.trackers.length}-${system.rolls.length}`}
        system={system}
        editing={editing}
        onSave={(rule) => {
          change({ rules: put(system.rules, rule) });
          setEditing(null);
        }}
        onCancel={() => setEditing(null)}
      />
    </>
  );
}

function TrackerRow(props: {
  tracker: Tracker;
  inUse: boolean;
  onSave: (t: Tracker) => void;
  onDelete: () => void;
}) {
  const { tracker: t, onSave } = props;
  return (
    <div className="hr-row hr-item">
      <TextField
        label="Name"
        value={t.name}
        max={LIMITS.name}
        onText={(name) => onSave({ ...t, name })}
      />
      <Pick
        label="Kind"
        value={t.max}
        options={[
          [1, "on/off"],
          ...[2, 3, 4, 5, 6, 8, 10, 12, 20, 50, 100].map((n) => [n, `0 to ${n}`] as const),
        ]}
        onPick={(max) => onSave({ ...t, max })}
      />
      <Pick
        label="Shown"
        value={t.scope}
        options={[
          ["character", "on the character"],
          ["roll", "beside rolls it affects"],
        ]}
        onPick={(scope) => onSave({ ...t, scope })}
      />
      {props.inUse ? (
        <span className="hr-muted">in use</span>
      ) : (
        <button type="button" className="hr-x" aria-label="Delete tracker" onClick={props.onDelete}>
          ×
        </button>
      )}
    </div>
  );
}

function RollEditor(props: {
  type: RollType;
  onSave: (r: RollType) => void;
  onDelete: (() => void) | null;
}) {
  const { type: r } = props;
  const save = (over: Partial<RollType>) => props.onSave({ ...r, ...over });
  const target = (over: Partial<RollType["target"]>) => save({ target: { ...r.target, ...over } });
  return (
    <details className="hr-item">
      <summary>{r.name}</summary>
      <div className="hr-row">
        <TextField
          label="Name"
          value={r.name}
          max={LIMITS.name}
          onText={(name) => save({ name })}
        />
        <Check
          label="Player picks the dice"
          on={r.pickDice}
          onCheck={(pickDice) => save({ pickDice })}
        />
      </div>
      <DicePicker dice={r.dice} onDice={(dice) => save({ dice })} />
      <div className="hr-row">
        <Pick
          label="Read the dice by"
          value={r.read}
          options={[
            ["sum", "adding them up"],
            ["count", "counting dice that show"],
          ]}
          onPick={(read) => save({ read })}
        />
        {r.read === "count" && (
          <PickNumber
            bare
            label="Count from"
            value={r.countFrom}
            from={1}
            to={Math.max(...r.dice.map((d) => d.sides))}
            text={(n) => `${n} or higher`}
            onPick={(countFrom) => save({ countFrom })}
          />
        )}
      </div>
      <div className="hr-row">
        <Pick
          label="Target"
          value={r.target.from}
          options={[
            ["none", "none"],
            ["player", "picked on each roll"],
            ["fixed", "always the same"],
          ]}
          onPick={(from) => target({ from })}
        />
        {r.target.from === "fixed" && (
          <PickNumber
            bare
            label="Target number"
            value={r.target.value}
            from={1}
            to={100}
            onPick={(value) => target({ value })}
          />
        )}
        {r.target.from !== "none" && (
          <Pick
            label="Pass by rolling"
            value={r.pass}
            options={[
              ["gte", "the target or higher"],
              ["lte", "the target or lower"],
            ]}
            onPick={(pass) => save({ pass })}
          />
        )}
      </div>
      {r.target.from !== "none" && (
        <div className="hr-row">
          <TextField
            label="Call it"
            value={r.target.label}
            max={LIMITS.name}
            onText={(label) => target({ label })}
          />
          <TextField
            label="Pass says"
            value={r.passText}
            max={LIMITS.name}
            onText={(passText) => save({ passText })}
          />
          <TextField
            label="Fail says"
            value={r.failText}
            max={LIMITS.name}
            onText={(failText) => save({ failText })}
          />
        </div>
      )}
      {props.onDelete && (
        <button type="button" onClick={props.onDelete}>
          Delete this roll
        </button>
      )}
    </details>
  );
}
