import { useState } from "react";
import type { PlayerId } from "../../engine/types";
import type { MsgKey } from "../../i18n/msg";
import { useT } from "../../i18n/react";
import { groupByTurn, type LogEntry } from "../../lib/board";

// Lines the game does by itself or that are just steps aren't shown in the history (keep only what the player did and its results)
const HIDDEN = new Set<MsgKey>([
  "log.turnStart", "log.standUp", "log.battlePhase", "log.battleEnd", "log.gReturn",
  "log.abilityStart", "log.skip", "log.blocked", "log.shuffle",
]);

// The history in the right panel's Log tab: one block per turn, newest first. The newest turn is open, the older ones show a
// one-line summary (calls, attacks, damage dealt) and open on a click; the newest line is marked.
// bottom: the side shown at the bottom of this screen ("you")
export function LogPanel({ log, bottom, hidden, onInspect }: { log: LogEntry[]; bottom: PlayerId; hidden?: boolean; onInspect: (uid: string) => void }) {
  const t = useT();
  const [opened, setOpened] = useState<Record<number, boolean>>({});
  const turns = groupByTurn(log);
  const newest = turns.at(-1)?.turn;
  return (
    <div className="log" hidden={hidden}>
      {turns.slice().reverse().map(({ turn, items }) => {
        const who = items.find((e) => e.text.key === "log.turnStart")?.player;
        const shown = items.filter((e) => !HIDDEN.has(e.text.key));
        const open = opened[turn] ?? turn === newest;
        const count = (key: MsgKey, p?: PlayerId) => items.filter((e) => e.text.key === key && (!p || e.player === p)).length;
        const summary = who && t("log.summary", { calls: count("log.call", who), attacks: count("log.attack"), damage: count("log.damage", who === "me" ? "bot" : "me") });
        return (
          <section key={turn} className={`turn ${open ? "open" : ""}`}>
            <button className="turn-head" onClick={() => setOpened({ ...opened, [turn]: !open })} aria-expanded={open}>
              {who && <span className={`dot ${who === bottom ? "me" : "bot"}`} />}
              <span>{turn === 0 ? t("log.setupTurn") : t("log.turnLabel", { n: turn })}{who && ` · ${t(who === bottom ? "log.you" : "log.opponent")}`}</span>
            </button>
            {open ? shown.map((e, j) => (
              <div key={j} className={`e ${turn === newest && j === shown.length - 1 ? "now" : ""}`} onClick={() => e.cardUid && onInspect(e.cardUid)} style={{ cursor: e.cardUid ? "pointer" : undefined }}>
                <span>{t(e.text)}</span>
              </div>
            )) : summary && <div className="e sum">{summary}</div>}
          </section>
        );
      })}
    </div>
  );
}
