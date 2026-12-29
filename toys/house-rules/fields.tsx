import type { ReactNode } from "react";
import { type Cmp, DIE_SIDES, type DiceTerm } from "./system";

export const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

export type Option<T> = readonly [value: T, label: string];

/** A dropdown over any values. A current value that isn't listed stays selectable. */
export function Pick<T extends string | number | null>(props: {
  label: ReactNode;
  /** Hide the label on screen but keep it for screen readers. */
  bare?: boolean;
  value: T;
  options: readonly Option<T>[];
  onPick: (v: T) => void;
}) {
  const options = props.options.some(([v]) => v === props.value)
    ? props.options
    : [[props.value, String(props.value)] as const, ...props.options];
  return (
    <label>
      <span className={props.bare ? "hr-sr" : ""}>{props.label} </span>
      <select
        value={options.findIndex(([v]) => v === props.value)}
        onChange={(e) => {
          const picked = options[Number(e.target.value)];
          if (picked) props.onPick(picked[0]);
        }}
      >
        {options.map(([v, text], i) => (
          <option key={String(v)} value={i}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PickNumber(props: {
  label: string;
  bare?: boolean;
  value: number;
  from: number;
  to: number;
  text?: (n: number) => string;
  onPick: (n: number) => void;
}) {
  const options = range(props.from, props.to).map((n) => [n, props.text?.(n) ?? `${n}`] as const);
  return (
    <Pick
      label={props.label}
      bare={props.bare ?? false}
      value={props.value}
      options={options}
      onPick={props.onPick}
    />
  );
}

export function PickCmp(props: { value: Cmp; onPick: (c: Cmp) => void }) {
  return (
    <Pick
      bare
      label="Compare"
      value={props.value}
      options={[
        ["eq", "exactly"],
        ["gte", "or higher"],
        ["lte", "or lower"],
      ]}
      onPick={props.onPick}
    />
  );
}

export function TextField(props: {
  label: string;
  value: string;
  max: number;
  onText: (s: string) => void;
}) {
  return (
    <label>
      {props.label}{" "}
      <input
        value={props.value}
        maxLength={props.max}
        onChange={(e) => props.onText(e.target.value)}
      />
    </label>
  );
}

export function Check(props: { label: string; on: boolean; onCheck: (on: boolean) => void }) {
  return (
    <label>
      <input type="checkbox" checked={props.on} onChange={(e) => props.onCheck(e.target.checked)} />{" "}
      {props.label}
    </label>
  );
}

export function DicePicker(props: { dice: DiceTerm[]; onDice: (d: DiceTerm[]) => void }) {
  const { dice, onDice } = props;
  const change = (i: number, over: Partial<DiceTerm>) =>
    onDice(dice.map((d, j) => (j === i ? { ...d, ...over } : d)));
  return (
    <div className="hr-row">
      {dice.map((t, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: terms have no identity beyond their slot
        <span key={i} className="hr-term">
          <PickNumber
            bare
            label="Number of dice"
            value={t.count}
            from={1}
            to={20}
            onPick={(count) => change(i, { count })}
          />
          <Pick
            bare
            label="Die"
            value={t.sides}
            options={DIE_SIDES.map((s) => [s, `d${s}`] as const)}
            onPick={(sides) => change(i, { sides })}
          />
          {dice.length > 1 && (
            <button
              type="button"
              className="hr-x"
              aria-label="Remove dice"
              onClick={() => onDice(dice.filter((_, j) => j !== i))}
            >
              ×
            </button>
          )}
        </span>
      ))}
      {dice.length < 4 && (
        <button type="button" onClick={() => onDice([...dice, { count: 1, sides: 6 }])}>
          + dice
        </button>
      )}
    </div>
  );
}
