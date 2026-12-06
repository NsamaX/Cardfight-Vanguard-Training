import { cards as bundledCards } from "../data/cards";
import { presetDecks } from "../data/decks";
import type { Sleeve } from "../data/sleeves";
import type { Card, Deck } from "../engine/types";
import type { Replay } from "../replay/types";
import { fromStoredDeck, toStoredDeck, type StoredDeck } from "./deckEdit";
import { supabase } from "./supabase";

// Everyone plays the default cards. Guest: the default decks, edited for this browser session only (useLibrary), bot games only.
// Signed in: the player's own decks (default decks copied in by claim_defaults).
export interface Library {
  cards: Card[];
  decks: Deck[];
  sleeves: Sleeve[];    // default set, plus sleeves the player uploaded before uploads were closed
  userId?: string;      // set = signed in, decks are saved to Supabase
}

const BUCKET = "card-images";

interface CardRow { key: string; data: Omit<Card, "key" | "image">; image_path: string | null }
interface DeckRow { id: string; name: string; data: Omit<StoredDeck, "id" | "name"> }

// Public URL of a card image or sleeve in the bucket (undefined without Supabase)
export const publicUrl = (path?: string | null) => (path && supabase ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : undefined);

const toCard = (r: CardRow): Card => ({ ...r.data, key: r.key, image: publicUrl(r.image_path) });
const toDeck = (r: DeckRow): Deck => fromStoredDeck({ ...r.data, id: r.id, name: r.name });
const toDefaultSleeve = (r: { id: string; image_path: string }): Sleeve => ({ path: r.image_path, name: r.id });

function must<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

export async function loadLibrary(userId?: string): Promise<Library> {
  if (!supabase) return { cards: [...bundledCards], decks: presetDecks, sleeves: [] };
  const defaultCards = supabase.from("default_cards").select("key, data, image_path");
  const defaultSleeves = supabase.from("default_sleeves").select("id, image_path").order("id");
  if (!userId) {
    const [c, d, sl] = await Promise.all([
      defaultCards,
      supabase.from("default_decks").select("id, name, data").order("id"),
      defaultSleeves,
    ]);
    return { cards: must(c).map(toCard), decks: must(d).map(toDeck), sleeves: must(sl).map(toDefaultSleeve) };
  }
  must(await supabase.rpc("claim_defaults"));
  const [c, d, sl, own] = await Promise.all([
    defaultCards,
    supabase.from("decks").select("id, name, data").eq("owner", userId).order("name"),
    defaultSleeves,
    supabase.from("sleeves").select("name, image_path").eq("owner", userId).order("created_at"),
  ]);
  return {
    cards: must(c).map(toCard), decks: must(d).map(toDeck),
    sleeves: [...must(sl).map(toDefaultSleeve), ...must(own).map((r: { name: string; image_path: string }) => ({ path: r.image_path, name: r.name, own: true }))],
    userId,
  };
}

export async function saveDeck(deck: Deck) {
  const { id, name, ...data } = toStoredDeck(deck);
  must(await supabase!.from("decks").upsert({ id, name, data, updated_at: new Date().toISOString() }));
}

export async function deleteDeck(id: string) {
  must(await supabase!.from("decks").delete().eq("id", id));
}

const REPLAY_LIMIT = 30;

export async function loadCloudReplays(): Promise<Replay[]> {
  const rows = must(await supabase!.from("replays").select("data").order("created_at", { ascending: false }).limit(REPLAY_LIMIT));
  return rows.map((r: { data: Replay }) => ({ ...r.data, decks: { me: fromStoredDeck(r.data.decks.me), bot: fromStoredDeck(r.data.decks.bot) } }));
}

export async function saveCloudReplay(r: Replay) {
  must(await supabase!.from("replays").upsert({ id: r.id, data: { ...r, decks: { me: toStoredDeck(r.decks.me), bot: toStoredDeck(r.decks.bot) } } }, { onConflict: "owner,id" }));
}

export async function deleteCloudReplay(id: string) {
  must(await supabase!.from("replays").delete().eq("id", id));
}
