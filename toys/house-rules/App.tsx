import { useEffect, useState } from "react";
import { KIND_GROUPS, KIND_LABEL, ruleSentence } from "./describe";
import {
  cryptoRng,
  DIE_SIDES,
  type DiceTerm,
  type DieSides,
  type Hero,
  type Lean,
  outcomeLabel,
  type Roll,
  type RollRequest,
  reroll,
  roll,
} from "./engine";
import {
  type Cmp,
  type Effect,
  effectsFor,
  HOUSE_PRESETS,
  MAX_EXHAUSTION,
  MAX_NOTE,
  newRuleId,
  type Outcome,
  ROLL_KINDS,
  type RollKind,
  type Rule,
  type RuleSet,
  srdRuleSet,
  type Trigger,
} from "./rules";
import { fromHash, loadSaved, save, shareUrl } from "./storage";

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

type Tab = "table" | "rules";

export function App() {
  const [shared] = useState(() => fromHash(location.hash));
  const [set, setSet] = useState<RuleSet>(() => shared ?? loadSaved());
  const [tab, setTab] = useState<Tab>("table");

  useEffect(() => save(set), [set]);
  useEffect(() => {
    // Drop the code from the address bar once loaded, so edits don't look like the shared set.
    if (shared) history.replaceState(null, "", location.pathname);
  }, [shared]);

  return (
    <div className="hr">
      {shared && <p className="hr-banner">Loaded “{shared.name}” from a shared link.</p>}
      <nav className="hr-tabs" aria-label="Views">
        <button type="button" aria-pressed={tab === "table"} onClick={() => setTab("table")}>
          Roll
        </button>
        <button type="button" aria-pressed={tab === "rules"} onClick={() => setTab("rules")}>
          Rules ({set.rules.filter((r) => r.enabled).length})
        </button>
        <span className="hr-setname">{set.name}</span>
      </nav>
      {tab === "table" ? <Table set={set} /> : <Rules set={set} onChange={setSet} />}
      <footer className="hr-credit">
        This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by
        Wizards of the Coast LLC, available at{" "}
        <a href="https://www.dndbeyond.com/srd">https://www.dndbeyond.com/srd</a>. The SRD 5.2.1 is
        licensed under the Creative Commons Attribution 4.0 International License, available at{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/legalcode">
          https://creativecommons.org/licenses/by/4.0/legalcode
        </a>
        .
      </footer>
    </div>
  );
}

/* ---------- Rolling ---------- */

const KIND_BUTTON: Record<RollKind, string> = {
  attack: "Attack",
  check: "Check",
  save: "Save",
  death: "Death save",
  damage: "Damage",
};

function Table({ set }: { set: RuleSet }) {
  const [hero, setHero] = useState<Hero>({ exhaustion: 0, inspiration: false });
  const [kind, setKind] = useState<RollKind>("attack");
  const [modifier, setModifier] = useState(0);
  const [lean, setLean] = useState<Lean>("normal");
  const [target, setTarget] = useState<number | null>(null);
  const [dice, setDice] = useState<DiceTerm[]>([{ count: 1, sides: 8 }]);
  const [afterCritical, setAfterCritical] = useState(false);
  const [current, setCurrent] = useState<Roll | null>(null);
  const [log, setLog] = useState<Roll[]>([]);

  const onRoll = () => {
    const req: RollRequest = { kind, modifier, lean, target, dice, afterCritical };
    const r = roll(req, set, hero, cryptoRng);
    setCurrent(r);
    setLog((l) => [r, ...l].slice(0, 12));
    // A critical hit sets up the damage roll that follows it.
    if (kind === "attack") setAfterCritical(r.result.outcome === "critical");
    if (kind === "damage") setAfterCritical(false);
  };

  const onReroll = (index: number) => {
    if (!current || !hero.inspiration) return;
    const r = reroll(current, set, index, cryptoRng);
    setCurrent(r);
    setLog((l) => [r, ...l.slice(1)]);
    setHero((h) => ({ ...h, inspiration: false }));
    if (kind === "attack") setAfterCritical(r.result.outcome === "critical");
  };

  const dead = hero.exhaustion >= MAX_EXHAUSTION;

  return (
    <>
      <section className="hr-card">
        <h2>You</h2>
        <div className="hr-row">
          <label>
            Exhaustion{" "}
            <select
              value={hero.exhaustion}
              onChange={(e) => setHero((h) => ({ ...h, exhaustion: Number(e.target.value) }))}
            >
              {range(0, MAX_EXHAUSTION).map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "none" : `level ${n}`}
                </option>
              ))}
            </select>
          </label>
          {set.heroicInspiration && (
            <label>
              <input
                type="checkbox"
                checked={hero.inspiration}
                onChange={(e) => setHero((h) => ({ ...h, inspiration: e.target.checked }))}
              />{" "}
              Heroic Inspiration
            </label>
          )}
        </div>
        {dead && <p className="hr-warn">Exhaustion level 6: the character dies.</p>}
      </section>

      <section className="hr-card">
        <fieldset className="hr-kinds" aria-label="Kind of roll">
          {ROLL_KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {KIND_BUTTON[k]}
            </button>
          ))}
        </fieldset>

        {kind === "damage" ? (
          <div className="hr-row">
            {dice.map((t, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: terms have no identity beyond their slot
              <span key={i} className="hr-term">
                <select
                  aria-label="Number of dice"
                  value={t.count}
                  onChange={(e) =>
                    setDice(
                      dice.map((d, j) => (j === i ? { ...d, count: Number(e.target.value) } : d)),
                    )
                  }
                >
                  {range(1, 12).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Die"
                  value={t.sides}
                  onChange={(e) =>
                    setDice(
                      dice.map((d, j) =>
                        j === i ? { ...d, sides: Number(e.target.value) as DieSides } : d,
                      ),
                    )
                  }
                >
                  {DIE_SIDES.map((s) => (
                    <option key={s} value={s}>
                      d{s}
                    </option>
                  ))}
                </select>
                {dice.length > 1 && (
                  <button
                    type="button"
                    className="hr-x"
                    aria-label="Remove dice"
                    onClick={() => setDice(dice.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
            {dice.length < 4 && (
              <button type="button" onClick={() => setDice([...dice, { count: 1, sides: 6 }])}>
                + dice
              </button>
            )}
          </div>
        ) : null}

        <div className="hr-row">
          <label>
            Modifier{" "}
            <select value={modifier} onChange={(e) => setModifier(Number(e.target.value))}>
              {range(-5, 20).map((n) => (
                <option key={n} value={n}>
                  {signed(n)}
                </option>
              ))}
            </select>
          </label>
          {kind !== "damage" && (
            <label>
              Roll{" "}
              <select value={lean} onChange={(e) => setLean(e.target.value as Lean)}>
                <option value="normal">normally</option>
                <option value="advantage">with advantage</option>
                <option value="disadvantage">with disadvantage</option>
              </select>
            </label>
          )}
          {(kind === "attack" || kind === "check" || kind === "save") && (
            <label>
              {kind === "attack" ? "Target AC" : "DC"}{" "}
              <select
                value={target ?? ""}
                onChange={(e) => setTarget(e.target.value === "" ? null : Number(e.target.value))}
              >
                <option value="">not set</option>
                {range(5, 30).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === "death" && <span className="hr-muted">DC {set.deathSaveDc}</span>}
          {kind === "damage" && (
            <label>
              <input
                type="checkbox"
                checked={afterCritical}
                onChange={(e) => setAfterCritical(e.target.checked)}
              />{" "}
              Critical hit
            </label>
          )}
        </div>

        <button type="button" className="hr-roll" onClick={onRoll}>
          Roll {KIND_LABEL[kind]}
        </button>
      </section>

      {current && (
        <Result roll={current} set={set} canReroll={hero.inspiration} onReroll={onReroll} />
      )}

      {log.length > 1 && (
        <section className="hr-log">
          <h2>Earlier</h2>
          <ol>
            {log.slice(1).map((r, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the log only grows at the front
              <li key={log.length - i}>{summary(r)}</li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function summary(r: Roll): string {
  const res = r.result;
  const what = KIND_LABEL[res.request.kind];
  const out = res.outcome ? ` · ${outcomeLabel(res.request.kind, res.outcome)}` : "";
  return `${what}: ${res.total}${out}${res.rerolled ? " (rerolled)" : ""}`;
}

function Result(props: {
  roll: Roll;
  set: RuleSet;
  canReroll: boolean;
  onReroll: (i: number) => void;
}) {
  const res = props.roll.result;
  const kind = res.request.kind;
  const fired = props.set.rules.filter((r) => res.fired.includes(r.id));
  return (
    <section className={`hr-card hr-result hr-${res.outcome ?? "plain"}`} aria-live="polite">
      <div className="hr-dice">
        {res.dice.map((d, i) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: dice keep their order
            key={i}
            type="button"
            className={`hr-die${d.dropped ? " dropped" : ""}${d.fixed ? " fixed" : ""}`}
            disabled={!props.canReroll || d.fixed}
            title={
              props.canReroll && !d.fixed ? "Spend Heroic Inspiration to reroll" : `d${d.sides}`
            }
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
        {res.target !== null && <span className="hr-muted"> vs {res.target}</span>}
      </p>
      {res.outcome && <p className="hr-outcome">{outcomeLabel(kind, res.outcome)}</p>}
      {res.notes.map((n) => (
        <p key={n} className="hr-note">
          {n}
        </p>
      ))}
      {props.canReroll && (
        <p className="hr-muted">Tap a die to spend Heroic Inspiration and reroll it.</p>
      )}
      {res.rerolled && <p className="hr-muted">Rerolled with Heroic Inspiration.</p>}
      {fired.length > 0 && (
        <ul className="hr-fired">
          {fired.map((r) => (
            <li key={r.id}>{ruleSentence(r.kinds, r.when, r.effect)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- The DM's rules ---------- */

function Rules({ set, onChange }: { set: RuleSet; onChange: (s: RuleSet) => void }) {
  const [copied, setCopied] = useState(false);
  const update = (rules: Rule[]) => onChange({ ...set, rules });

  const onShare = async () => {
    const url = shareUrl(set, location.href);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", url);
    }
  };

  const addPreset = (i: number) => {
    const p = HOUSE_PRESETS[i];
    if (p) update([...set.rules, { ...p.rule, id: newRuleId(), enabled: true, source: "house" }]);
  };

  return (
    <>
      <section className="hr-card">
        <div className="hr-row">
          <label>
            Name{" "}
            <input
              value={set.name}
              maxLength={60}
              onChange={(e) => onChange({ ...set, name: e.target.value })}
            />
          </label>
          <button type="button" onClick={onShare}>
            {copied ? "Link copied" : "Copy share link"}
          </button>
        </div>
        <div className="hr-row">
          <label>
            <input
              type="checkbox"
              checked={set.heroicInspiration}
              onChange={(e) => onChange({ ...set, heroicInspiration: e.target.checked })}
            />{" "}
            Heroic Inspiration rerolls
          </label>
          <label>
            Death save DC{" "}
            <select
              value={set.deathSaveDc}
              onChange={(e) => onChange({ ...set, deathSaveDc: Number(e.target.value) })}
            >
              {range(5, 20).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="hr-card">
        <h2>Rules</h2>
        <p className="hr-muted">
          Advantage and disadvantage are picked on each roll; they cancel each other out. Later
          rules win when two decide the outcome.
        </p>
        <ol className="hr-rules">
          {set.rules.map((r, i) => (
            <li key={r.id} className={r.enabled ? "" : "off"}>
              <label>
                <input
                  type="checkbox"
                  checked={r.enabled}
                  onChange={(e) =>
                    update(
                      set.rules.map((x) =>
                        x.id === r.id ? { ...x, enabled: e.target.checked } : x,
                      ),
                    )
                  }
                />{" "}
                {ruleSentence(r.kinds, r.when, r.effect)}
              </label>
              <span className="hr-tag">{r.source === "srd" ? "SRD" : "house"}</span>
              <button
                type="button"
                className="hr-x"
                aria-label="Move up"
                disabled={i === 0}
                onClick={() => {
                  const next = [...set.rules];
                  const [moved] = next.splice(i, 1);
                  if (moved) next.splice(i - 1, 0, moved);
                  update(next);
                }}
              >
                ↑
              </button>
              <button
                type="button"
                className="hr-x"
                aria-label="Delete rule"
                onClick={() => update(set.rules.filter((x) => x.id !== r.id))}
              >
                ×
              </button>
            </li>
          ))}
        </ol>
        <div className="hr-row">
          <label>
            Add a common house rule{" "}
            <select
              value=""
              onChange={(e) => {
                if (e.target.value !== "") addPreset(Number(e.target.value));
              }}
            >
              <option value="">pick one…</option>
              {HOUSE_PRESETS.map((p, i) => (
                <option key={p.label} value={i}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Replace these rules with the SRD 5.2.1 core rules?")) {
                onChange(srdRuleSet());
              }
            }}
          >
            Reset to SRD core
          </button>
        </div>
      </section>

      <Builder onAdd={(r) => update([...set.rules, r])} />
    </>
  );
}

type TriggerOn = Trigger["on"];
const TRIGGER_CHOICES: { on: TriggerOn; label: string; d20: boolean; damage: boolean }[] = [
  { on: "natural", label: "the d20 shows…", d20: true, damage: false },
  { on: "meets-target", label: "the total meets the AC or DC", d20: true, damage: false },
  { on: "misses-target", label: "the total falls short", d20: true, damage: false },
  { on: "exhaustion", label: "exhaustion is…", d20: true, damage: true },
  { on: "critical-hit", label: "it follows a critical hit", d20: false, damage: true },
  { on: "always", label: "always", d20: true, damage: true },
];

const EFFECT_CHOICES: { do: Effect["do"]; label: string; d20: boolean; damage: boolean }[] = [
  { do: "outcome", label: "set the result to…", d20: true, damage: false },
  { do: "modifier", label: "add a bonus or penalty", d20: true, damage: true },
  { do: "advantage", label: "give advantage", d20: true, damage: false },
  { do: "disadvantage", label: "give disadvantage", d20: true, damage: false },
  { do: "double-dice", label: "roll the dice twice", d20: false, damage: true },
  { do: "max-dice", label: "add the dice at max", d20: false, damage: true },
  { do: "note", label: "show a note", d20: true, damage: true },
];

const CMP_CHOICES: { cmp: Cmp; label: string }[] = [
  { cmp: "eq", label: "exactly" },
  { cmp: "gte", label: "or higher" },
  { cmp: "lte", label: "or lower" },
];

const OUTCOME_CHOICES: { o: Outcome; label: string }[] = [
  { o: "critical", label: "critical success / critical hit" },
  { o: "success", label: "success / hit" },
  { o: "failure", label: "failure / miss" },
  { o: "fumble", label: "critical failure / fumble" },
];

function Builder({ onAdd }: { onAdd: (r: Rule) => void }) {
  const [group, setGroup] = useState("attack");
  const [on, setOn] = useState<TriggerOn>("natural");
  const [cmp, setCmp] = useState<Cmp>("eq");
  const [value, setValue] = useState(20);
  const [effect, setEffect] = useState<Effect["do"]>("outcome");
  const [amount, setAmount] = useState(1);
  const [perExhaustion, setPerExhaustion] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>("critical");
  const [note, setNote] = useState("");

  const kinds = KIND_GROUPS.find((g) => g.id === group)?.kinds ?? ["attack"];
  const isDamage = kinds.every((k) => k === "damage");
  const triggers = TRIGGER_CHOICES.filter((t) => (isDamage ? t.damage : t.d20));
  const safeOn = triggers.some((t) => t.on === on) ? on : (triggers[0]?.on ?? "always");
  const valueRange = safeOn === "exhaustion" ? range(0, MAX_EXHAUSTION) : range(1, 20);
  const safeValue = Math.min(value, valueRange[valueRange.length - 1] ?? value);
  const trigger: Trigger =
    safeOn === "natural" || safeOn === "exhaustion"
      ? { on: safeOn, cmp, value: safeValue }
      : { on: safeOn };
  const allowed = effectsFor(trigger);
  const effects = EFFECT_CHOICES.filter(
    (e) => allowed.includes(e.do) && (isDamage ? e.damage : e.d20),
  );
  const safeEffect = effects.some((e) => e.do === effect) ? effect : (effects[0]?.do ?? "note");

  const built: Effect | null = (() => {
    switch (safeEffect) {
      case "modifier":
        return { do: "modifier", amount, perExhaustion };
      case "outcome":
        return { do: "outcome", outcome };
      case "note":
        return note.trim() ? { do: "note", text: note.trim() } : null;
      default:
        return { do: safeEffect };
    }
  })();

  return (
    <section className="hr-card">
      <h2>New rule</h2>
      <div className="hr-row">
        <label>
          On{" "}
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            {KIND_GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          when{" "}
          <select value={safeOn} onChange={(e) => setOn(e.target.value as TriggerOn)}>
            {triggers.map((t) => (
              <option key={t.on} value={t.on}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        {(safeOn === "natural" || safeOn === "exhaustion") && (
          <>
            <select
              aria-label="Value"
              value={safeValue}
              onChange={(e) => setValue(Number(e.target.value))}
            >
              {valueRange.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <select
              aria-label="Compare"
              value={cmp}
              onChange={(e) => setCmp(e.target.value as Cmp)}
            >
              {CMP_CHOICES.map((c) => (
                <option key={c.cmp} value={c.cmp}>
                  {c.label}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      <div className="hr-row">
        <label>
          then{" "}
          <select value={safeEffect} onChange={(e) => setEffect(e.target.value as Effect["do"])}>
            {effects.map((e) => (
              <option key={e.do} value={e.do}>
                {e.label}
              </option>
            ))}
          </select>
        </label>
        {safeEffect === "modifier" && (
          <>
            <select
              aria-label="Amount"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
            >
              {range(-10, 10)
                .filter((n) => n !== 0)
                .map((n) => (
                  <option key={n} value={n}>
                    {signed(n)}
                  </option>
                ))}
            </select>
            <select
              aria-label="Scale"
              value={perExhaustion ? "per" : "flat"}
              onChange={(e) => setPerExhaustion(e.target.value === "per")}
            >
              <option value="flat">once</option>
              <option value="per">per exhaustion level</option>
            </select>
          </>
        )}
        {safeEffect === "outcome" && (
          <select
            aria-label="Result"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as Outcome)}
          >
            {OUTCOME_CHOICES.map((o) => (
              <option key={o.o} value={o.o}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {safeEffect === "note" && (
          <input
            aria-label="Note"
            placeholder="Your weapon slips!"
            maxLength={MAX_NOTE}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
      </div>
      {built && <p className="hr-preview">{ruleSentence(kinds, trigger, built)}</p>}
      <button
        type="button"
        disabled={!built}
        onClick={() => {
          if (!built) return;
          onAdd({
            id: newRuleId(),
            kinds,
            when: trigger,
            effect: built,
            enabled: true,
            source: "house",
          });
          setNote("");
        }}
      >
        Add rule
      </button>
    </section>
  );
}
