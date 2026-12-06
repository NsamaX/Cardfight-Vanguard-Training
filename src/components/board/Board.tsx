import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { VanguardBot } from "../../bot";
import { cardByKey as db, cards as registry } from "../../data/cards";
import { DEFAULT_SLEEVES } from "../../data/sleeves";
import { canIntercept, generationBreak, other, powerOf } from "../../engine/rules";
import { gGuardianBlocked } from "../../engine/game";
import type { Circle, Deck, GameState, PlayerId } from "../../engine/types";
import { useBoard, type BoardView, type OnlineSeat, type QuestionButton } from "../../hooks/useBoard";
import { MOVE_MS, useCardFlight } from "../../hooks/useCardFlight";
import { useScreen } from "../../hooks/useFitScreen";
import { useBattlePops } from "../../hooks/useBattlePops";
import { useLongPress } from "../../hooks/useLongPress";
import { offlineLibrary, type LibraryHandle } from "../../hooks/useLibrary";
import type { MsgKey } from "../../i18n/msg";
import { useT } from "../../i18n/react";
import { battleSummary, findCard, nextLabel, PHASES, phaseIndex, stepText, undealt, type LogEntry, type Zone } from "../../lib/board";
import { moveG } from "../../lib/deckEdit";
import { fmt } from "../../lib/format";
import { publicUrl } from "../../lib/library";
import { snapshot, type OnlineStart } from "../../lib/online";
import { DEFAULT_BOT, type GameSettings } from "../../lib/settings";
import type { RecordedAction, Replay, ReplaySource } from "../../replay/types";
import { DeckPanel } from "../deck/DeckPanel";
import { CardHover, CardView } from "../CardView";
import { CardPeek, Inspector } from "../Inspector";
import { OnlineDialog } from "../OnlineDialog";
import { BattleNum, BattleSide } from "./BattleBar";
import { CursorTip } from "./CursorTip";
import { CardMenu } from "./CardMenu";
import { ChoicePanel, PileModal } from "./CardModals";
import { FieldSide } from "./FieldSide";
import { Hand } from "./Hand";
import { LogPanel } from "./LogPanel";
import { PhaseDots, Rail, type MenuItem } from "./Rail";
import { ReplayModal } from "./ReplayModal";
import { SettingsDialog } from "./SettingsDialog";
import { ColorsDialog, TipRow, useTip } from "./Tips";
import { DamageSlot, GZoneSlot, PileSlot, PlayedG } from "./ZoneRow";

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// An online game on this board. ready: who pressed Start (before the game) or Ready (after it, for the next game);
// abandoned: a player left the room; problem: a connection problem to show
export interface OnlineBoard extends OnlineSeat {
  opponent: string;
  ready: Record<PlayerId, boolean>;
  abandoned: boolean;
  problem?: MsgKey;
  onReady: () => void;
  onLeave: () => void;
  onFinished: () => void;
}

export function Board({ initial, started, onStart, settings, decks, deckOpen, onDeckOpen, onNewGame, onApplySettings, onSwapDecks, onPickDeck, onDeckChanged, onDeckUpdated, base, view, onOpenReplay, library = offlineLibrary, openSettings, online, onOnline }: {
  initial: GameState;          // board after dealing
  started: boolean;            // false = waiting for Start (shows the board before dealing)
  onStart: () => void;
  settings: GameSettings;
  decks: Record<PlayerId, Deck>;
  deckOpen: boolean;           // deck pick screen for both sides (kept outside the board, so it stays open after picking a deck starts a new game)
  onDeckOpen: (open: boolean) => void;
  onNewGame: () => void;
  onApplySettings: (s: GameSettings) => void;
  onSwapDecks: () => void;
  onPickDeck: (p: PlayerId, d: Deck) => void;
  onDeckChanged: (d: Deck) => void;      // the deck's cards changed: the side using it restarts with the new version
  onDeckUpdated?: (d: Deck) => void;     // only the G zone order or sleeves changed: update the deck without restarting
  base?: { start?: GameState; actions: RecordedAction[] };   // a game continued from a replay: earlier steps to include in this game's replay
  view?: BoardView & { action: ReactNode; foot: ReactNode; onClose: () => void };   // replay viewer: board only; action = right slot of the middle bar, foot = bottom of the left panel; onClose leaves the replay; the rest: see useBoard
  onOpenReplay?: (src: ReplaySource) => void;
  library?: LibraryHandle;
  openSettings?: boolean;   // start with the settings dialog open (first board after entering the site)
  online?: OnlineBoard;     // playing an online match (no bot, replays, settings or undo; only our own deck can be picked, before Start)
  onOnline?: (o: OnlineStart) => void;   // an online match was created/joined from the Online dialog
}) {
  // The bot starts thinking after Start (the board is recreated every game, so the bot's memory resets every game)
  const bot = useMemo(() => (started && !view && !online ? new VanguardBot(db, settings.bot ?? DEFAULT_BOT, decks) : undefined), [started, view, settings.bot]);   // a G zone reorder doesn't need a new bot (a real deck change restarts the board anyway)
  const board = useBoard(started ? initial : undealt(initial, false), bot, view && { log: view.log, questions: view.questions, play: view.play, onBusy: view.onBusy }, online && { seat: online.seat, actions: online.actions, send: online.send, outOfSync: online.outOfSync });
  const t = useT();
  const [showSettings, setShowSettings] = useState(!!openSettings);
  const screen = useScreen();   // laptops and tablets held sideways get the right panel; narrower screens show cards and the history in sheets
  const narrow = screen !== "wide";
  const [showLog, setShowLog] = useState(false);
  const [tab, setTab] = useState<"card" | "log">("card");   // the right panel shows a card or the history
  // A menu item opens its dialog in place of any other: one dialog at a time, the latest one chosen
  const closeDialogs = () => { setShowSettings(false); setShowLog(false); setShowColors(false); setShowOnline(false); setShowReplays(false); };
  const item = (icon: MenuItem["icon"], label: MsgKey, onClick: () => void, alert = false, disabled = false): MenuItem => ({ icon, label: t(label), onClick: () => { closeDialogs(); onClick(); }, alert, disabled });
  const [showColors, setShowColors] = useState(false);
  const [deckSide, setDeckSide] = useState<PlayerId>("me");   // Decks: the side whose deck panel is shown
  const settingsItem = item("settings", "btn.settings", () => setShowSettings(true));
  const colorsItem = item("colors", "btn.colors", () => setShowColors(true));
  const logItem = narrow ? [item("log", "tab.log", () => setShowLog(true))] : [];
  // The menu has the same slots in the same order in every mode, so each item is always where it was: one that doesn't apply
  // here is greyed out, not removed. 1 end this game (Reset / Close / Leave), 2 Decks, 3 Replays, 4 online (Online / Reload),
  // then Log (screens without the right panel), Settings, Colors
  const decksItem = (off: boolean) => item(deckOpen ? "close" : "decks", deckOpen ? "btn.close" : "btn.decks", () => onDeckOpen(!deckOpen), false, off);
  const replaysItem = (off: boolean) => item("replays", "btn.replays", () => setShowReplays(true), false, off);
  const reloadNeeded = !!online && (board.desync || (!!online.problem && online.problem !== "online.otherOutOfSync"));
  const menuItems: MenuItem[] = [
    ...(online ? [
      item("leave", "btn.leave", () => { if (online.abandoned || winner || confirm(t("online.leaveConfirm"))) online.onLeave(); }),
      decksItem(started),
      replaysItem(!started || !online.actions.length),
      item("reload", "btn.reload", () => location.reload(), reloadNeeded, !reloadNeeded),
    ] : view ? [
      item("close", "replay.close", view.onClose),
      decksItem(true),
      replaysItem(!onOpenReplay),
      item("online", "btn.online", () => {}, false, true),
    ] : [
      item("reset", "btn.reset", onNewGame),
      decksItem(false),
      replaysItem(false),
      item("online", "btn.online", () => setShowOnline(true), false, !onOnline),
    ]),
    ...logItem, settingsItem, colorsItem,
  ];
  const [showOnline, setShowOnline] = useState(false);
  // Our side is always at the bottom: the CSS classes "me"/"bot" name the bottom/top position, so online the guest's sides swap places
  const bottom: PlayerId = online?.seat ?? "me";
  const pos = (p: PlayerId): PlayerId => (p === bottom ? "me" : "bot");
  const winner = board.s.winner;
  useEffect(() => { if (online && winner) online.onFinished(); }, [winner]);
  // Online before Start: the opponent may switch decks, so show the new decks undealt
  useEffect(() => { if (online && !started) board.setState(undealt(initial, false)); }, [initial]);
  const [showReplays, setShowReplays] = useState(false);
  const [deckCard, setDeckCard] = useState<string>();   // Decks open: the library/deck card under the mouse, shown in the whole right panel
  // The decks as the game was dealt: reordering the G zone mid-game edits the deck, but the replay must rebuild the same starting board (same card uids)
  const [record] = useState(() => ({ id: newId(), createdAt: new Date().toISOString(), decks }));

  // This game's replay as of now (saved only via the button in Replays; undone actions aren't in the replay).
  // Online: every action of the match (the board's own list starts where a resumed match picked up) and the match's cards
  const replay = (): Replay => ({
    version: 1, ...record, title: `${decks.me.name} vs ${decks.bot.name}`,
    seed: initial.seed, firstPlayer: initial.firstPlayer, start: base?.start,
    ...(online
      ? { actions: online.actions, seat: online.seat, cards: [...snapshot(decks.me, registry), ...snapshot(decks.bot, registry)].filter((c, i, all) => all.findIndex((o) => o.key === c.key) === i) }
      : { actions: [...(base?.actions ?? []), ...board.actions], bot: settings.bot }),
    winner: board.s.winner, turn: board.s.turn,
  });
  const signedIn = !!library.userId;
  function saveDeck(d: Deck) {
    library.saveDeck(d);
    onDeckChanged(d);
  }
  // Guests may reorder the G zone too; it lasts for this session only
  function reorderG(p: PlayerId, from: string, to: string) {
    const d = moveG(decks[p], from, to);
    if (d === decks[p]) return;
    library.saveDeck(d);
    onDeckUpdated?.(d);
  }
  async function deleteSleeve(path: string) {
    for (const d of await library.deleteSleeve(path)) onDeckUpdated?.(d);
  }

  const { s, actor, mode, selUid, picks } = board;
  const mainRef = useRef<HTMLElement>(null);
  const seen = useCardFlight(mainRef, s, board.moves);
  useBattlePops(mainRef, board.log, board.shownLog, s, board.popsFrom);
  // Compact board (touch screens: no hover, no side panels): press and hold a card to see its details
  const [peek, setPeek] = useState<string>();
  // Touch screens (no hover) and screens without the right panel: press and hold a card to see its details
  const touch = narrow || (typeof matchMedia === "function" && matchMedia("(hover: none)").matches);
  const tip = useTip(mainRef, touch);
  const showTip = !!tip && !deckOpen && !view?.questions;   // the sandbox: nothing covers the question
  useLongPress(mainRef, touch, setPeek);
  const peeked = peek ? findCard(s, peek) : undefined;
  // Press Start: the starting vanguard leaves the deck for VC first, then 5 cards are drawn (no timer to cancel, since the board only waits for Start once)
  const dealPending = useRef(!started);
  useEffect(() => {
    if (!started || !dealPending.current) return;
    dealPending.current = false;
    board.setState(undealt(initial, true));
    setTimeout(() => board.setState(initial), MOVE_MS);
  }, [started]);
  const next = nextLabel(s, db);
  const question = board.question();
  const ours = started && !deckOpen && !board.mulligan && !board.botTurn && (!view || !!view.questions) && !(online && s.winner);
  const showNext = ours && !question;
  const step = showNext ? stepText(s) : undefined;
  const sleeveVars = Object.fromEntries((["me", "bot"] as const).flatMap((p) => [
    [`--sleeve-${pos(p)}`, publicUrl(decks[p].sleeve ?? DEFAULT_SLEEVES[pos(p)].sleeve)], [`--g-sleeve-${pos(p)}`, publicUrl(decks[p].g_sleeve ?? DEFAULT_SLEEVES[pos(p)].g_sleeve)],
  ]).filter(([, u]) => u).map(([k, u]) => [k, `url(${u})`])) as CSSProperties;

  // What each unit is doing now, as a word above its circle (the color says it too; the word helps where colors are hard to tell apart).
  // brief: news (just rode / called, has an ACT) fades after a moment; what still waits on the player stays
  const guardNow = board.guarding && !board.botTurn && !view && s.awaiting?.kind === "guard" && mode?.kind !== "gguard";
  const tagsOf = (p: PlayerId) => {
    const out: Partial<Record<Circle, { text: string; kind: string; uid: string; brief?: boolean }>> = {};
    for (const [c, u] of Object.entries(s.players[p].circles) as [Circle, GameState["players"]["me"]["circles"]["vc"]][]) {
      if (!u) continue;
      const light = board.lightOf(u.uid), moved = board.latest.find((m) => m.uid === u.uid);
      const tag = (key: MsgKey, kind: string, brief = false) => { out[c] = { text: t(key), kind, uid: u.uid, brief }; };
      if (light === "active") tag("tag.resolving", "active");
      else if (guardNow && p === actor && (c === "front_left" || c === "front_right") && c !== s.battle?.target && canIntercept(db[u.key], u)) tag("tag.intercept", board.interceptPicks.includes(c) ? "guard" : "can");
      else if (light === "source") { if (board.actUids.includes(u.uid)) tag("tag.act", "source", true); else tag("tag.waiting", "source"); }
      else if (moved) tag(moved.to === "VC" ? "tag.justRode" : "tag.justCalled", "latest", true);
    }
    return out;
  };
  // The G zone during our guard step, when a G guardian can be called: green
  const gGuard = (p: PlayerId) => guardNow && p === actor && s.players[p].gZone.some((g) => !g.faceUp && db[g.key].type === "g-guardian") && !gGuardianBlocked(db, s, p);
  // Board sides: on our side played G, the G zone and damage are on the left, deck, drop and bind on the right; the bot side is upside down
  const open = (p: PlayerId, zone: Zone) => () => board.setPile({ player: p, zone });
  const side = (p: PlayerId) => (
    <FieldSide
      p={pos(p)} ps={s.players[p]} selUid={selUid}
      piles={{
        playedG: <PlayedG ps={s.players[p]} gb={generationBreak(db, s.players[p])} onInspect={board.setInspect} />,
        gZone: <GZoneSlot ps={s.players[p]} light={board.pileLight(p, "gZone") ?? (gGuard(p) ? "can" : undefined)} onOpen={open(p, "gZone")} />,
        damage: <DamageSlot ps={s.players[p]} light={board.pileLight(p, "damage")} onOpen={open(p, "damage")} />,
        deck: <PileSlot ps={s.players[p]} zone="deck" light={board.pileLight(p, "deck")} shuffling={board.shuffling[p]} onOpen={open(p, "deck")} />,
        drop: <PileSlot ps={s.players[p]} zone="drop" light={board.pileLight(p, "drop")} onOpen={open(p, "drop")} />,
        bind: <PileSlot ps={s.players[p]} zone="bind" light={board.pileLight(p, "bind")} onOpen={open(p, "bind")} />,
      }}
      pickedCircle={mode?.kind === "trigger" && p === actor ? mode.powerTo : undefined}
      lightOf={board.lightOf} soulLight={board.pileLight(p, "soul")}
      atkCircles={board.attackPick?.player === p ? board.attackPick.circles : board.battleMarks?.[p].atk ?? []}
      aimedCircles={board.battleMarks?.[p].aimed ?? []}
      guardCircles={p === actor ? board.interceptPicks : []}
      canCircles={(Object.entries(tagsOf(p)) as [Circle, { kind: string }][]).filter(([, g]) => g.kind === "can").map(([c]) => c)}
      latestCircles={board.latest.flatMap((m) => { const f = findCard(s, m.uid); return f?.player === p && f.circle ? [f.circle] : []; })}
      tags={tagsOf(p)}
      bonus={board.attackPick?.player === p ? board.attackPick.bonus : board.trigBonus?.player === p ? board.trigBonus.bonus : {}}
      isTarget={(c) => board.isTarget(p, c)}
      onCircle={(c) => board.clickCircle(p, c)}
      onPile={(zone, circle) => board.setPile({ player: p, zone, circle })}
      onCard={board.setInspect}
    />
  );
  const hand = (p: PlayerId) => (
    <Hand p={pos(p)} hidden={p === board.hiddenHand} cards={s.players[p].hand} seen={seen} selUid={selUid} lightOf={board.lightOf} picks={picks} guards={p === actor ? board.guardPicks : []} guardStep={p === actor && board.guarding && !board.botTurn && !view && s.awaiting?.kind === "guard" && board.mode?.kind !== "gguard"} onClick={(h) => board.clickHand(p, h)} onHover={board.setHover} />
  );

  const defender: PlayerId = s.turnPlayer === "me" ? "bot" : "me";
  // Undo/redo in the rail under the phases (a replay's controls sit in the top-right corner instead, on phones in the menu); phones have none
  const undoable = started && !deckOpen && !view && !online;
  const railHistory: MenuItem[] = undoable && screen !== "phone" ? [
    { icon: "undo", label: t("btn.undo"), onClick: () => board.undo?.(), disabled: !board.undo },
    { icon: "redo", label: t("btn.redo"), onClick: () => board.redo?.(), disabled: !board.redo },
  ] : [];
  const shownCard = deckOpen ? undefined : board.inspected();
  const menu = board.cardMenu();
  // The right panel shows the card that matters now: one under the mouse, else the ability resolving, else the attacker while
  // its target's side guards, else the card last clicked; a line above it says why
  const resolving = s.resolving && board.choice ? findCard(s, s.resolving.uid) : undefined;
  const atkCard = s.battle && s.step === "guard" ? findCard(s, s.players[s.turnPlayer].circles[s.battle.attacker]?.uid ?? "") : undefined;
  const panelCard = board.hovered() ?? (resolving && { ...resolving, power: undefined }) ?? (atkCard && { ...atkCard, power: atkPowerOf() }) ?? shownCard;
  function atkPowerOf() { return battleSummary(db, s)?.attack; }
  const context = panelCard && (
    resolving && panelCard.inst.uid === resolving.inst.uid ? t("insp.resolving")
    : atkCard && panelCard.inst.uid === atkCard.inst.uid ? t(s.turnPlayer === bottom ? "insp.attacking" : "insp.attackingYou", { power: fmt(atkPowerOf() ?? 0) })
    : panelCard.inst.uid === selUid && panelCard.player === bottom ? t("insp.selected", { where: t(panelCard.where) })
    : `${t(panelCard.player === bottom ? "insp.yours" : "insp.theirs")} · ${t(panelCard.where)}`);
  // The question under the battle numbers: what to do now, naming the color it refers to with a swatch ([[kind]] in the text).
  // While it is the other side's move, which phase they are in
  const selCard = board.selUid && sel_hand() ? db[findCard(s, board.selUid)!.inst.key].name : undefined;
  function sel_hand() { const f = board.selUid ? findCard(s, board.selUid) : undefined; return f && !f.circle && f.player === actor; }
  const target = s.battle && s.players[defender].circles[s.battle.target];
  const prompt = !started || deckOpen ? undefined
    : board.mulligan ? t("prompt.mulligan")
    : question?.prompt && !board.mulligan ? `${resolving ? "[[active]] " : ""}${t(question.prompt)}`
    : !ours ? (board.botTurn && !s.winner ? t("ui.oppPhase", { phase: t(PHASES[phaseIndex(s)]?.label ?? "phase.main") }) : undefined)
    : selCard && s.phase === "main" ? t("ui.placeCard", { card: selCard })
    : selCard && s.phase === "ride" ? t("ui.rideCard", { card: selCard })
    : guardNow && target && atkCard ? t(s.battle!.target === "vc" ? "ui.guardVc" : "ui.guardRc", { card: db[atkCard.inst.key].name, power: fmt(atkPowerOf() ?? 0) })
    : board.attackPick ? t("ui.pickTarget")
    : board.ordering && s.awaiting?.prompt ? `[[source]] ${t(s.awaiting.prompt)}`
    : step ? t(step)
    : s.awaiting?.prompt ? t(s.awaiting.prompt) : undefined;

  // The dock right of our hand: a secondary and a primary button in fixed places, so the buttons never move between steps.
  // The primary does the step's main thing and says what it does; the secondary is the other answer (decline, cancel, don't guard).
  // While nothing is ours to answer the primary shows Waiting, disabled; an empty secondary keeps its place
  const label = (l: QuestionButton["label"]) => (typeof l === "string" ? l : t(l));
  const declines = (b: QuestionButton) => typeof b.label !== "string" && ["btn.no", "btn.none", "btn.cancel", "btn.chooseNone"].includes(b.label.key);
  const guardStep = board.guarding && !board.botTurn && !view && s.awaiting?.kind === "guard";
  const nextBtn = (showNext || (guardStep && ours)) && (next || board.canNext || !s.battle) && (   /* during a battle, a plain Next that can't be pressed isn't shown */
    <button className="btn" disabled={!board.canNext} onClick={board.next}>
      {t(guardStep && s.players[s.awaiting!.player].guardian.length ? "next.guardDone" : next ?? "btn.next")}
    </button>
  );
  let primary: ReactNode, secondary: ReactNode, more: ReactNode, row: ReactNode[] | undefined;
  const q = started && !deckOpen && !board.mulligan ? question : undefined;
  if (view && !(view.questions && q?.buttons.length)) primary = view.action;
  else if (online && winner && !online.abandoned) primary = <button className="btn primary" disabled={online.ready[online.seat]} onClick={online.onReady}>{t("btn.ready")}</button>;
  else if (!started && !deckOpen) primary = <button className="btn primary" disabled={online?.ready[online.seat]} onClick={onStart}>{t("btn.start")}</button>;
  else if (started && !deckOpen && board.mulligan) primary = <button className="btn primary" onClick={board.mulligan.confirm}>{t(board.mulligan.picks ? "btn.change" : "btn.confirm")}</button>;
  else if (q?.buttons.length) {
    const btn = (b: QuestionButton, i: number, cls = "") => <button key={i} className={`btn ${cls}`} disabled={b.disabled} onClick={b.onClick} title={b.title ?? label(b.label)}>{label(b.label)}</button>;
    const yes = q.buttons.filter((b) => !declines(b)), no = q.buttons.filter(declines);
    // Two answers and nothing to decline take the dock's two buttons (CC or SC; +1 or put them into the drop).
    // Phones: more choices, up to four answers in all, share the bottom bar side by side, the decline first
    if (yes.length === 2 && !no.length && !guardStep) { secondary = btn(yes[0], 0); primary = btn(yes[1], 1); }
    else if (yes.length > 1 && yes.length + no.length <= 4 && !guardStep && screen === "phone") row = [...no.slice(0, 1), ...yes].map((b, i) => btn(b, i));
    else if (yes.length > 1) more = yes.map((b, i) => btn(b, i));   // several choices (abilities, options): a column above the dock
    else if (yes.length) primary = btn(yes[0], 0, "primary");
    if (no.length && !row) secondary = btn(no[0], 0);
    if (guardStep && !no.length) secondary = nextBtn;
  } else if (guardStep) {
    primary = <button className="btn primary" disabled>{t("btn.guard")}</button>;
    secondary = nextBtn;
  } else if (nextBtn) {
    primary = <button className="btn primary" disabled={!board.canNext} onClick={board.next}>{t(next ?? "btn.next")}</button>;
    if (board.deselect) secondary = <button className="btn" onClick={board.deselect}>{t("btn.cancel")}</button>;
  } else if (started && !deckOpen && !winner) primary = <button className="btn primary" disabled>{t("ui.waiting")}</button>;
  const dock = !deckOpen && (
    <div className="dock">
      {more && <div className="dock-more">{more}</div>}
      {row ? row.map((b, i) => <div key={i} className="dock-slot">{b}</div>) : <>
        <div className="dock-slot">{secondary}</div>
        <div className="dock-slot primary">{primary}</div>
      </>}
    </div>
  );
  return (
    <div className={`app ${screen}`}>
      <Rail s={s} turn={started ? pos(s.turnPlayer) : undefined} history={railHistory} items={menuItems} extra={view && screen === "phone" && <div className="replay-foot">{view.foot}</div>} />
      <CardHover.Provider value={board.setHover}>
      <main ref={mainRef} style={sleeveVars} className={[started && `turn-${pos(s.turnPlayer)}`, deckOpen && "decks"].filter(Boolean).join(" ") || undefined}>
        {hand(other(bottom))}
        {side(other(bottom))}
        {started && !deckOpen && board.botTurn && !online && <span className="thinking bot-thinking">{t("ui.botThinking")}</span>}
        {online && !deckOpen && <OnlineStatus online={online} desync={board.desync} waiting={board.botTurn} between={!started || !!winner} />}
        {board.shownAbility && !board.reveal?.cards.length && (
          <div className={`ability-shown ${pos(other(bottom))}`} key={board.shownAbility.inst.uid + board.shownAbility.tag}>
            <CardView inst={board.shownAbility.inst} plain noRotate />
            <div className="ability-text">
              <span className="tag">{board.shownAbility.tag}{(board.shownAbility.times ?? 1) > 1 && ` ×${board.shownAbility.times}`}</span>
              <span className="nm">{db[board.shownAbility.inst.key].name}</span>
              {board.shownAbility.text && <p>{board.shownAbility.text}</p>}
            </div>
          </div>
        )}
        {!!board.reveal?.cards.length && (
          <div className={`reveal ${pos(board.reveal.player)}`}>
            {board.reveal.cards.map((c) => <CardView key={c.uid} inst={c} plain noRotate />)}
          </div>
        )}
        {deckOpen && !online && (
          <div className="deck-switch">
            {(["bot", "me"] as const).map((p) => (
              <button key={p} className={`btn ${deckSide === p ? "on" : ""}`} onClick={() => setDeckSide(p)}>
                <b>{t(p === "me" ? "deck.sideMe" : "deck.sideBot")}</b><span>{decks[p].name}</span>
              </button>
            ))}
            <button className="btn" onClick={onSwapDecks}>{t("btn.swap")}</button>
          </div>
        )}
        {deckOpen && <CardHover.Provider value={setDeckCard}>{(online ? [bottom] : (["bot", "me"] as const)).map((p) => <DeckPanel key={p} p={pos(p)} away={!online && p !== deckSide} current={decks[p]} decks={library.decks} editable={signedIn && !online} sleeves={library.sleeves} onAddSleeve={library.addSleeve} onDeleteSleeve={deleteSleeve} onSaveDeck={saveDeck} onSaveCard={library.saveCard} onDeleteCard={library.deleteCard} onDeleteDeck={library.deleteDeck} onPick={(d) => onPickDeck(p, d)} />)}</CardHover.Provider>}
        <div className="mid">
          {/* Screens without the right panel: a tip covers the battle bar until Got it */}
          {showTip && narrow && <TipRow tip={tip} />}
          {/* Far left: undo/redo | middle: attacker (power + drive check) | question or step text, plus Start/mulligan/swap | defender (power + guard cards) | far right: answer and phase buttons */}
          <div className="mid-main">
            {deckOpen ? <div /> : <BattleSide p={s.turnPlayer} s={s} lightOf={board.lightOf} onInspect={board.setInspect} onCheck={board.clickCheck} onGuardian={board.unguard} drive={board.reveal?.drive} />}
            <div className="mid-center">
              {!deckOpen && <BattleNum p={s.turnPlayer} s={s} preview={board.guardPreview} />}
              {prompt && <PromptText text={prompt} onClick={board.choiceMin ? () => board.setChoiceMin(false) : board.shownMin ? () => board.setShownMin(false) : undefined} />}
              {!deckOpen && <BattleNum p={defender} s={s} preview={board.guardPreview} />}
              {deckOpen && !online && <div className="steps"><button className="btn" onClick={onSwapDecks}>{t("btn.swap")}</button></div>}
            </div>
            {deckOpen ? <div /> : <BattleSide p={defender} s={s} lightOf={board.lightOf} onInspect={board.setInspect} onCheck={board.clickCheck} onGuardian={board.unguard} damage={board.reveal?.damage} />}
          </div>
        </div>
        {side(bottom)}
        {view && screen !== "phone" && <div className="top-replay replay-foot">{view.foot}</div>}
        {screen === "phone" && <PhaseDots s={s} turn={started ? pos(s.turnPlayer) : undefined} />}
        <div className="foot">{hand(bottom)}{dock}</div>
        <PileModal board={board} started={started} decks={decks} onMoveG={online ? undefined : onDeckUpdated && reorderG} opponent={online && other(online.seat)} />
        <ChoicePanel board={board} side={pos(other(actor ?? bottom))} />
        {menu && <CardMenu key={menu.uid} menu={menu} board={mainRef} />}
        {showReplays && <ReplayModal signedIn={signedIn} saveOnly={!!online} current={started && board.actions.length ? replay : undefined} onOpen={(src) => { setShowReplays(false); onOpenReplay?.(src); }} onClose={() => setShowReplays(false)} />}
        {showOnline && onOnline && <OnlineDialog library={library} deck={decks.me} onReady={(m) => { setShowOnline(false); onOnline(m); }} onClose={() => setShowOnline(false)} />}
        {showSettings && <SettingsDialog settings={settings} current={{ seed: s.seed, firstPlayer: s.firstPlayer }} onApply={(next) => { setShowSettings(false); onApplySettings(next); }} onClose={() => setShowSettings(false)}
          viewOnly={!!(online || view)} />}
        {showColors && <ColorsDialog onClose={() => setShowColors(false)} />}
        {showLog && (
          <div className="veil sheet" onClick={() => setShowLog(false)}>
            <div className="dialog sheet-box log-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="dialog-head"><span>{t("tab.log")}</span><button className="btn" onClick={() => setShowLog(false)} aria-label={t("btn.close")}>×</button></div>
              <LogPanel log={board.log} bottom={bottom} onInspect={(uid) => { setShowLog(false); setPeek(uid); }} />
            </div>
          </div>
        )}
        {peeked && <CardPeek cardKey={peeked.inst.key} power={peeked.circle && powerOf(db, s.players[peeked.player], peeked.circle)} onClose={() => setPeek(undefined)} />}
        {board.error && <div className="toast">{t(board.error)}</div>}
        {(board.trigTip ?? board.choiceTip) && <CursorTip text={t((board.trigTip ?? board.choiceTip)!.text)} kind={(board.trigTip ?? board.choiceTip)!.kind} />}
      </main>
      </CardHover.Provider>
      <aside className="right">
        <div className="tabs" role="tablist">
          {(["card", "log"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t(`tab.${k}`)}</button>)}
        </div>
        {/* The history stays mounted while the Card tab is open, so the turns opened or closed by hand stay that way */}
        <LogPanel log={board.log} bottom={bottom} hidden={tab !== "log"} onInspect={(uid) => { board.setInspect(uid); setTab("card"); }} />
        {showTip && !narrow && <TipRow tip={tip} />}
        {tab === "card" && (deckOpen ? <Inspector cardKey={deckCard} /> : <Inspector cardKey={panelCard?.inst.key} power={panelCard?.power} context={context} resolving={!!resolving && panelCard?.inst.uid === resolving.inst.uid} />)}
      </aside>
    </div>
  );
}

// Online: whose move it is, or why the match can't go on
// between: before Start or after the game, when both players have to press Start/Ready
function OnlineStatus({ online, desync, waiting, between }: { online: OnlineBoard; desync: boolean; waiting: boolean; between: boolean }) {
  const t = useT();
  const name = online.opponent;
  const mine = online.ready[online.seat], theirs = online.ready[other(online.seat)];
  const text = online.problem ? t(online.problem, { name }) : desync ? t("online.desync") : online.abandoned ? t("online.left", { name })
    : between ? (mine && !theirs ? t("online.waitingFor", { name }) : theirs && !mine ? t("online.isReady", { name }) : undefined)
    : waiting ? t("online.waiting", { name }) : undefined;
  return text ? <span className="thinking">{text}</span> : null;
}

// Question text in the middle of the bar: wraps into two balanced centered lines when it doesn't fit (CSS);
// [[kind]] in the text becomes a small swatch of that mark (can, source, active, guard, atk)
// onClick: the question can be clicked (hidden choices come back)
function PromptText({ text, onClick }: { text: string; onClick?: () => void }) {
  const parts = text.split(/\[\[(\w+)\]\]/);
  return <span className={`prompt ${onClick ? "link" : ""}`} onClick={onClick} title={parts.filter((_, i) => i % 2 === 0).join("")}>{parts.map((x, i) => (i % 2 ? <i key={i} className={`swatch ${x}`} /> : x))}</span>;
}
