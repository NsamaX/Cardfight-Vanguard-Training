import { useState } from "react";
import type { Sleeve } from "../../data/sleeves";
import type { Card, Deck, PlayerId } from "../../engine/types";
import type { MsgKey } from "../../i18n/msg";
import { useT } from "../../i18n/react";
import { duplicateDeck, newDeck } from "../../lib/deckEdit";
import { DeckBuilder } from "./DeckBuilder";
import { DeckList } from "./DeckList";
import { DeckView } from "./DeckView";

// Replaces each side's half of the board when Decks is open: deck list, deck view, or the deck create/edit screen
// Guests (editable = false) can only view and use decks
export function DeckPanel({ p, away, current, decks, editable, sleeves, onAddSleeve, onDeleteSleeve, onSaveDeck, onSaveCard, onDeleteCard, onDeleteDeck, onPick }: {
  p: PlayerId;
  away?: boolean;                    // one side shows at a time: the other side's panel stays mounted (keeps its screen) but hidden
  current: Deck;
  decks: Deck[];                     // shared by both sides
  editable: boolean;
  sleeves: Sleeve[];
  onAddSleeve: (name: string, image: string) => Promise<void>;
  onDeleteSleeve: (path: string) => Promise<void>;
  onSaveDeck: (d: Deck) => void;
  onSaveCard: (c: Card) => Promise<MsgKey | null>;
  onDeleteCard: (key: string) => Promise<MsgKey | null>;
  onDeleteDeck: (id: string) => void;
  onPick: (d: Deck) => void;
}) {
  const [editing, setEditing] = useState<Deck | null>(null);
  const [viewing, setViewing] = useState<Deck | null>(null);
  const t = useT();

  function save(d: Deck) {
    onSaveDeck(d);
    setEditing(null);
    if (viewing) setViewing(d);
  }

  function remove(d: Deck) {
    if (!confirm(t("deck.confirmDelete", { name: d.name }))) return;
    onDeleteDeck(d.id);
    setViewing(null);
  }

  return (
    <section className={`deck-panel ${p} ${away ? "away" : ""}`}>
      {editing
        ? <DeckBuilder p={p} initial={editing} onDone={save} onCancel={() => setEditing(null)}
            onDelete={decks.length > 1 && decks.some((d) => d.id === editing.id) ? () => { onDeleteDeck(editing.id); setEditing(null); setViewing(null); } : undefined} onSaveCard={onSaveCard} onDeleteCard={onDeleteCard} decks={decks} sleeves={sleeves} onAddSleeve={onAddSleeve} onDeleteSleeve={onDeleteSleeve} />
        : viewing
          ? <DeckView deck={viewing} current={viewing.id === current.id} onBack={() => setViewing(null)}
              onEdit={editable ? () => setEditing(viewing) : undefined} onUse={() => onPick(viewing)}
              removeLabel={editable && decks.length > 1 ? t("deck.delete") : undefined} onRemove={() => remove(viewing)} />
          : <DeckList decks={decks} currentId={current.id} onOpen={setViewing} onUse={onPick}
              onEdit={editable ? setEditing : undefined}
              onDuplicate={editable ? (d) => onSaveDeck(duplicateDeck(d, t("deck.copyName", { name: d.name }))) : undefined}
              onNew={editable ? () => setEditing(newDeck(t("deck.newName"))) : undefined} />}
    </section>
  );
}
