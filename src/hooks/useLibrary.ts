"use client";
import { useEffect, useRef, useState } from "react";
import { cards, setCards } from "../data/cards";
import { presetDecks } from "../data/decks";
import type { Deck } from "../engine/types";
import { useT } from "../i18n/react";
import * as cloud from "../lib/library";
import type { Library } from "../lib/library";
import { withoutMissing } from "../lib/deckEdit";

// The player's cards, decks, and sleeves plus the deck edits the deck screens make.
// Edits update local state right away; signed-in players' edits are also written to Supabase, guests' decks to sessionStorage.
export interface LibraryHandle extends Library {
  saveDeck(d: Deck): void;
  deleteDeck(id: string): void;
}

// Bundled default set with no persistence (tests, or a build without Supabase)
export const offlineLibrary: LibraryHandle = {
  cards, decks: presetDecks, sleeves: [],
  saveDeck() {}, deleteDeck() {},
};

const upsert = (decks: Deck[], d: Deck) => (decks.some((x) => x.id === d.id) ? decks.map((x) => (x.id === d.id ? d : x)) : [...decks, d]);

// Guests' decks live in this browser session only (gone once the browser is closed); unreadable storage = the default decks
const GUEST_DECKS = "vanguard.guestDecks";
function loadGuestDecks(): Deck[] | undefined {
  try {
    const raw = sessionStorage.getItem(GUEST_DECKS);
    return raw ? (JSON.parse(raw) as Deck[]) : undefined;
  } catch {
    return undefined;
  }
}
function saveGuestDecks(decks: Deck[]) {
  try { sessionStorage.setItem(GUEST_DECKS, JSON.stringify(decks)); } catch { /* keep going without remembering */ }
}

// Loads the library once auth is known and again on sign-in/out; onLoaded runs after each load (not after edits)
export function useLibrary(ready: boolean, userId: string | undefined, onLoaded: (l: Library) => void) {
  const t = useT();
  const [lib, setLib] = useState<Library | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  const latest = useRef(lib);
  latest.current = lib;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    setFailed(false);
    cloud.loadLibrary(userId).then((fetched) => {
      if (!live) return;
      const guestDecks = userId ? undefined : loadGuestDecks();
      const known = new Set(fetched.cards.map((c) => c.key));
      const l = { ...fetched, decks: (guestDecks?.length ? guestDecks : fetched.decks).map((d) => withoutMissing(d, (k) => known.has(k))) };
      if (!l.decks.length) throw new Error("library has no decks");
      setCards(l.cards);
      setLib(l);
      loaded.current(l);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [ready, userId, attempt]);

  const warn = () => alert(t("library.saveFailed"));
  const update = (f: (l: Library) => Library) => setLib((l) => l && f(l));
  const updateDecks = (f: (decks: Deck[]) => Deck[]) => {
    if (!userId && latest.current) {
      latest.current = { ...latest.current, decks: f(latest.current.decks) };   // a second edit before the next render builds on this one
      saveGuestDecks(latest.current.decks);
    }
    update((l) => ({ ...l, decks: f(l.decks) }));
  };

  const handle: LibraryHandle | null = lib && {
    ...lib,
    saveDeck(d) {
      updateDecks((decks) => upsert(decks, d));
      if (userId) cloud.saveDeck(d).catch(warn);
    },
    deleteDeck(id) {
      updateDecks((decks) => decks.filter((x) => x.id !== id));
      if (userId) cloud.deleteDeck(id).catch(warn);
    },
  };

  return { library: handle, failed, retry: () => setAttempt((n) => n + 1) };
}
