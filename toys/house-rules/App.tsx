import { useState } from "react";
import { Editor } from "./Editor";
import { loadSaved, save } from "./storage";
import type { GameSystem } from "./system";
import { Table } from "./Table";

export function App(props: { shared: GameSystem | null; badLink: boolean }) {
  // A shared system is only borrowed: yours stays saved until you change the borrowed one.
  const [borrowed, setBorrowed] = useState(props.shared !== null);
  const [system, setSystem] = useState<GameSystem>(() => props.shared ?? loadSaved());
  const [tab, setTab] = useState<"table" | "rules">("table");
  // Bumped when the whole system is swapped, so rolls and trackers start fresh.
  const [epoch, setEpoch] = useState(0);

  const leaveLink = () => {
    setBorrowed(false);
    history.replaceState(null, "", location.pathname);
  };

  const onChange = (next: GameSystem, swapped = false) => {
    setSystem(next);
    save(next);
    if (borrowed) leaveLink();
    if (swapped) setEpoch((e) => e + 1);
  };

  return (
    <div className="hr">
      {props.badLink && (
        <p className="hr-banner">That share link couldn’t be read, so these are your own rules.</p>
      )}
      {borrowed && (
        <p className="hr-banner">
          Using “{system.name}” from a shared link. Changing it replaces your saved rules.{" "}
          <button
            type="button"
            onClick={() => {
              setSystem(loadSaved());
              setEpoch((e) => e + 1);
              leaveLink();
            }}
          >
            Back to my rules
          </button>
        </p>
      )}
      <nav className="hr-tabs" aria-label="Views">
        <button type="button" aria-pressed={tab === "table"} onClick={() => setTab("table")}>
          Roll
        </button>
        <button type="button" aria-pressed={tab === "rules"} onClick={() => setTab("rules")}>
          Rules ({system.rules.filter((r) => r.enabled).length})
        </button>
        <span className="hr-setname">{system.name}</span>
      </nav>
      <div hidden={tab !== "table"}>
        <Table key={epoch} system={system} />
      </div>
      {tab === "rules" && <Editor key={epoch} system={system} onChange={onChange} />}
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
