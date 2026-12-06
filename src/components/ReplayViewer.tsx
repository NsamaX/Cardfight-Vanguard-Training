import { useEffect, useRef, useState } from "react";
import type { Deck, PlayerId } from "../engine/types";
import { useT } from "../i18n/react";
import type { Timeline } from "../replay/play";
import { Board } from "./board/Board";
import type { GameSettings } from "../lib/settings";
import type { LibraryHandle } from "../hooks/useLibrary";
import type { ReplaySource } from "../replay/types";

const PLAY_MS = 700;
const SPEEDS = [0.5, 1, 2, 4];
const noop = () => {};

// Step through a past game, see both hands, and continue playing from the step being viewed; another replay can be opened from the menu.
// follow: a game still being played (the sandbox): starts at the last step, and new steps are shown as they arrive while viewing the
// last one, with the question waiting shown as the player answering sees it
export function ReplayViewer({ tl, decks, settings, library, onContinue, onOpen, onClose, follow }: {
  tl: Timeline;
  decks: Record<PlayerId, Deck>;
  settings: GameSettings;
  library?: LibraryHandle;
  onContinue?: (step: number) => void;
  onOpen?: (src: ReplaySource) => void;
  onClose: () => void;
  follow?: boolean;
}) {
  const t = useT();
  const last = tl.states.length - 1;
  const [step, setStep] = useState(follow ? last : 0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const s = tl.states[step];
  const lastSeen = useRef(last);
  const [busy, setBusy] = useState(false);   // the board is still showing this step (revealed cards, a battle's result)
  // One step forward plays as it did in the game; the step it came from, remembered when the step changes
  const from = useRef(step);
  const prev = useRef(step);
  if (prev.current !== step) { from.current = prev.current; prev.current = step; }
  const k = from.current;
  const play = step === k + 1 && tl.steps?.[k]
    ? { prev: tl.states[k], entries: tl.log.slice(tl.logAt[k], tl.logAt[step]), moves: tl.steps[k].moves, done: tl.steps[k].done }
    : undefined;

  useEffect(() => {
    if (follow && step === lastSeen.current) setStep(last);
    lastSeen.current = last;
  }, [last]);

  // Playing: the next step once the board has finished showing this one
  useEffect(() => {
    if (!playing || busy) return;
    const id = setTimeout(() => setStep((i) => Math.min(last, i + 1)), PLAY_MS / SPEEDS[speed]);
    return () => clearTimeout(id);
  }, [playing, busy, step, last, speed]);
  useEffect(() => { if (step >= last) setPlaying(false); }, [step, last]);

  const go = (i: number) => { setPlaying(false); setStep(Math.max(0, Math.min(last, i))); };

  const foot = <>
    <div className="replay-status">
      <span className="pos" title={tl.brokenAt !== undefined ? t("replay.broken") : undefined}>
        {t("replay.pos", { i: step, n: last, turn: s.turn })}{tl.brokenAt !== undefined ? " ⚠" : ""}
      </span>
    </div>
    <div className="replay-bar">
      <button className="btn" onClick={() => go(0)} title={t("replay.first")} aria-label={t("replay.first")}>⏮</button>
      <button className="btn" onClick={() => go(step - 1)} title={t("replay.prev")} aria-label={t("replay.prev")}>‹</button>
      <button className="btn" onClick={() => setPlaying(!playing)} disabled={step >= last} title={t(playing ? "replay.pause" : "replay.play")} aria-label={t(playing ? "replay.pause" : "replay.play")}>{playing ? "❚❚" : "▶"}</button>
      <button className="btn" onClick={() => go(step + 1)} title={t("replay.next")} aria-label={t("replay.next")}>›</button>
      <button className="btn" onClick={() => go(last)} title={t("replay.last")} aria-label={t("replay.last")}>⏭</button>
      <button className="btn" onClick={() => setSpeed(speed - 1)} disabled={speed === 0} title={t("replay.slower")} aria-label={t("replay.slower")}>−</button>
      <span className="speed">{SPEEDS[speed]}x</span>
      <button className="btn" onClick={() => setSpeed(speed + 1)} disabled={speed === SPEEDS.length - 1} title={t("replay.faster")} aria-label={t("replay.faster")}>+</button>
    </div>
  </>;
  const action = onContinue && <button className="btn primary" disabled={!!s.winner} onClick={() => onContinue(step)}>{t("replay.continue")}</button>;

  return (
    <Board
      initial={s} started settings={settings} library={library} onOpenReplay={onOpen} decks={decks} deckOpen={false} onDeckOpen={noop}
      onStart={noop} onNewGame={noop} onApplySettings={noop} onSwapDecks={noop} onPickDeck={noop} onDeckChanged={noop}
      view={{ log: tl.log.slice(0, tl.logAt[step]), action, foot, onClose, questions: follow, play, onBusy: setBusy }}
    />
  );
}
