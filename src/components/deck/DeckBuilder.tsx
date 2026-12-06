import { useContext, useState } from "react";
import { cardByKey as db, cards, fitsClan } from "../../data/cards";
import { countCards, validateDeck } from "../../data/decks";
import { DEFAULT_SLEEVES, type Sleeve } from "../../data/sleeves";
import type { Card, CardType, Deck, PlayerId } from "../../engine/types";
import { useT } from "../../i18n/react";
import { publicUrl } from "../../lib/library";
import { G_ZONE_SIZE, MAIN_SIZE, addCard, byGradeThenName, canAdd, copiesIn, coverCard, deckClan, displayInstance, removeCard, setStarter } from "../../lib/deckEdit";
import { isSentinel } from "../../engine/rules";
import { CardHover, CardView } from "../CardView";
import { CardEditor } from "./CardEditor";

const TYPES: CardType[] = ["normal", "trigger", "g-unit", "g-guardian"];
// Slots above the deck list: Deck shows the starting vanguard; Main / G are the sleeves
const SLOTS = ["starter", "sleeve", "g_sleeve"] as const;
type Slot = (typeof SLOTS)[number];
type SleeveSlot = Exclude<Slot, "starter">;

function ListIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5 4h9M5 8h9M5 12h9M2 4h.01M2 8h.01M2 12h.01" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function MagnifierIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="6.5" cy="6.5" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 10l4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

// Key order ignored: removing a card's last copy and adding it back is no change
const snapshot = (d: Deck) => JSON.stringify(d, (_, v) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);

// Create/edit a deck. Left: the card library (click to add) or the sleeve list. Right: the Deck/Main/G slots and the deck list
// (click to remove, ★ sets the starting vanguard). The first grade 0 added is the starting vanguard, the first card added is the cover.
// Sleeves: click a Main/G slot to empty it, then click a sleeve in the list to fill the empty slot (Main first).
// A slot still empty on Done saves as unset = this side's default sleeve.
export function DeckBuilder({ p, initial, decks, onDone, onCancel, onDelete, sleeves }: {
  p: PlayerId;
  initial: Deck; decks: Deck[]; onDone: (d: Deck) => void; onCancel: () => void;
  onDelete?: () => void;   // unset = no Delete button (a new deck not saved yet, or the last deck)
  sleeves: Sleeve[];
}) {
  const [deck, setDeck] = useState<Deck>(() => ({ ...initial, cover: initial.cover ?? coverCard(initial) ?? "" }));   // older decks: pin the automatic cover so adding a card doesn't replace it
  const [baseline] = useState(() => snapshot(deck));
  const [tab, setTab] = useState<"cards" | "sleeves">("cards");
  const [listOpen, setListOpen] = useState(false);   // phones and tablets: the deck list slides over the cards and stays open while adding
  const [emptied, setEmptied] = useState<SleeveSlot[]>([]);
  const [type, setType] = useState("");
  const [grade, setGrade] = useState("");
  const [query, setQuery] = useState("");
  const [clan, setClan] = useState("");
  const [viewCard, setViewCard] = useState<Card | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const hover = useContext(CardHover);
  const t = useT();

  // A deck without its own sleeve uses this side's default, so the slot and the sleeve list show that one
  const sleeveOf = (slot: SleeveSlot) => (emptied.includes(slot) ? undefined : deck[slot] ?? DEFAULT_SLEEVES[p][slot]);
  function clickSlot(slot: Slot) {
    if (slot === "starter") { setTab("cards"); return; }
    setTab("sleeves");
    if (emptied.includes(slot)) return;
    setDeck({ ...deck, [slot]: undefined });
    setEmptied([...emptied, slot]);
  }
  function pickSleeve(path: string) {
    const slot = (["sleeve", "g_sleeve"] as const).find((s) => emptied.includes(s));
    if (!slot) return;
    setDeck({ ...deck, [slot]: path });
    setEmptied(emptied.filter((s) => s !== slot));
  }

  // Once the deck has a clan, the library shows only cards that fit it; the clan, type and grade filters narrow further
  // (each lists only what the library holds; "" = all)
  const own = deckClan(deck);
  const allowed = cards.filter((c) => !own || fitsClan(c, own));
  const clans = [...new Set(allowed.map((c) => c.clan).filter(Boolean))].sort();
  const types = TYPES.filter((x) => allowed.some((c) => c.type === x));
  const grades = [...new Set(allowed.map((c) => String(c.grade)))].sort();
  const pool = allowed
    .filter((c) => !clans.includes(clan) || c.clan === clan)
    .filter((c) => !types.includes(type as CardType) || c.type === type)
    .filter((c) => !grades.includes(grade) || String(c.grade) === grade)
    .filter((c) => !query || c.name.includes(query))
    .sort((a, b) => byGradeThenName(a.key, b.key));
  const errors = validateDeck(deck).filter((e) => e.key !== "deck.err.mainSize");
  const triggers = Object.entries(deck.main).reduce((n, [k, v]) => n + (db[k].type === "trigger" ? v : 0), 0);

  // The main deck is sorted by grade, the G zone keeps the order dragged on the board
  const rows = (zone: Record<string, number>) => (zone === deck.main ? Object.keys(zone).sort(byGradeThenName) : Object.keys(zone)).map((k) => (
    <div key={k} className={`deck-row ${isSentinel(db[k]) ? "sentinel" : db[k].type === "trigger" ? "trigger" : ""}`} style={db[k].image ? { backgroundImage: `url(${db[k].image})` } : undefined} onMouseEnter={() => hover?.(k)} onMouseLeave={() => hover?.(undefined)} onClick={() => { hover?.(k); setDeck(removeCard(deck, k)); }}>
      <span className="g">{db[k].type.startsWith("g-") ? "G" : db[k].grade}</span>
      <span className="n">{db[k].name}</span>
      {db[k].grade === 0 && zone === deck.main && (
        <button className={`star ${deck.starter === k ? "on" : ""}`} title={t("deck.starter")}
          onClick={(e) => { e.stopPropagation(); setDeck(setStarter(deck, k)); }}>★</button>
      )}
      <span className="c">{zone[k]}</span>
    </div>
  ));

  return (
    <div className="deck-builder">
      <div className="collection-pane">
        <div className="collection-bar">
          {tab === "cards" && <>
            <select className="card-filter" value={clans.includes(clan) ? clan : ""} onChange={(e) => setClan(e.target.value)} aria-label={t("cardEd.clan")}>
              <option value="">{t("deck.allClans")}</option>
              {clans.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select className="card-filter" value={types.includes(type as CardType) ? type : ""} onChange={(e) => setType(e.target.value)} aria-label={t("cardEd.type")}>
              <option value="">{t("deck.allTypes")}</option>
              {types.map((x) => <option key={x} value={x}>{t(`type.${x}`)}</option>)}
            </select>
            <select className="card-filter" value={grades.includes(grade) ? grade : ""} onChange={(e) => setGrade(e.target.value)} aria-label={t("insp.grade")}>
              <option value="">{t("deck.allGrades")}</option>
              {grades.map((g) => <option key={g} value={g}>{t("deck.grade", { n: g })}</option>)}
            </select>
            <input className="search" placeholder={t("deck.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </>}
          <div className="tabs">
            {(["cards", "sleeves"] as const).map((x) => (
              <button key={x} className={`btn chip ${tab === x ? "on" : ""}`} onClick={() => setTab(x)}>{t(x === "cards" ? "deck.tabCards" : "deck.tabSleeves")}</button>
            ))}
          </div>
        </div>
        {tab === "sleeves" && (
          <div className="collection">
            {sleeves.map((sl) => (
              <div key={sl.path} className={`collect sleeve-tile ${sleeveOf("sleeve") === sl.path || sleeveOf("g_sleeve") === sl.path ? "full" : ""} ${emptied.length ? "pickable" : ""}`} onClick={() => pickSleeve(sl.path)}>
                <div className="card">
                  <img src={publicUrl(sl.path)} alt="" draggable={false} />
                  <span className="strip"><span className="nm">{sl.name}</span></span>
                </div>
              </div>
            ))}
          </div>
        )}
        {tab === "cards" && <div className="collection">
          {pool.map((c) => {
            const n = copiesIn(deck, c.key);
            return (
              <div key={c.key} className={`collect ${canAdd(deck, c.key) ? "" : "full"}`}>
                <CardView inst={displayInstance(c.key)} mark onClick={() => { hover?.(c.key); setDeck(addCard(deck, c.key)); }} />
                <span className="copies">{n > 0 ? `x${n}` : ""}</span>
                <button className="btn edit-card" title={t("cardEd.view")} aria-label={t("cardEd.view")} onClick={() => setViewCard(c)}><MagnifierIcon /></button>
              </div>
            );
          })}
        </div>}
      </div>
      <button className={`btn list-btn ${listOpen ? "on" : ""}`} aria-pressed={listOpen} onClick={() => setListOpen(!listOpen)}
        title={t(listOpen ? "deck.hideList" : "deck.showList")} aria-label={t(listOpen ? "deck.hideList" : "deck.showList")}>
        <ListIcon /><span className="mono">{countCards(deck.main)}/{MAIN_SIZE}</span>
      </button>
      <div className={`deck-side ${listOpen ? "open" : ""}`}>
        <div className="deck-head">
          <input className="deck-title" value={deck.name} onChange={(e) => setDeck({ ...deck, name: e.target.value })} />
        </div>
        <div className="deck-rows">
          <div className="deck-slots">
            {SLOTS.map((slot) => {
              const sleeve = slot === "starter" ? undefined : sleeveOf(slot);
              const img = slot === "starter" ? (deck.main[deck.starter] ? db[deck.starter].image : undefined) : sleeve && publicUrl(sleeve);
              const label = t(slot === "starter" ? "deck.slotDeck" : slot === "sleeve" ? "deck.sleeveMain" : "sleeve.g");
              return (
                <div key={slot} className={`deck-slot ${slot} ${img ? "" : "empty"}`} title={label}
                  onClick={() => clickSlot(slot)}>
                  {img ? <img src={img} alt="" draggable={false} /> : <span>{label}</span>}
                </div>
              );
            })}
          </div>
          {rows(deck.main)}
          {Object.keys(deck.g_zone).length > 0 && <div className="deck-sep">{t("deck.gZone")}</div>}
          {rows(deck.g_zone)}
        </div>
      </div>
      <div className="deck-foot">
        {/* a main deck short of or over 50 shows as its count in red */}
        <span className="mono count"><span className={countCards(deck.main) !== MAIN_SIZE ? "err" : undefined}>{t("deck.builderMain", { main: countCards(deck.main), mainMax: MAIN_SIZE })}</span>{t("deck.builderRest", { trig: triggers, g: countCards(deck.g_zone), gMax: G_ZONE_SIZE })}</span>
        {errors[0] && <span className="err">{t(errors[0])}</span>}
        <div className="deck-actions">
          {onDelete && <button className="btn delete" onClick={() => setConfirmDelete(true)}>{t("deck.delete")}</button>}
          <button className="btn" onClick={onCancel}>{t("deck.cancel")}</button>
          <button className="btn primary" disabled={countCards(deck.main) !== MAIN_SIZE || snapshot(deck) === baseline} onClick={() => onDone(deck)}>{t("deck.done")}</button>
        </div>
      </div>
      {viewCard && <CardEditor initial={viewCard} onClose={() => setViewCard(null)} />}
      {confirmDelete && onDelete && <DeleteDeckDialog name={initial.name} onDelete={onDelete} onClose={() => setConfirmDelete(false)} />}
    </div>
  );
}

// Deleting a deck asks again: type the deck's saved name to enable Delete; close with X or by clicking outside
function DeleteDeckDialog({ name, onDelete, onClose }: { name: string; onDelete: () => void; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const t = useT();
  return (
    <div className="veil top-veil" onClick={onClose}>
      <form className="dialog" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (typed === name) onDelete(); }}>
        <div className="dialog-head"><span>{t("deck.confirmDelete", { name })}</span><button type="button" className="btn" onClick={onClose}>×</button></div>
        <label>{t("deck.typeName", { name })}
          <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={name} />
        </label>
        <button className="btn primary" type="submit" disabled={typed !== name}>{t("deck.delete")}</button>
      </form>
    </div>
  );
}
