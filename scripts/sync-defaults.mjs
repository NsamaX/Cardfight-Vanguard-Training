// Upload the default set from content/ to Supabase: cards -> default_cards, decks -> default_decks,
// card images (content/images/<clan>/*.png, uploaded as WebP) -> card-images bucket under defaults/, sleeves (content/sleeves/*) -> defaults/sleeves/ + default_sleeves
// Needs SUPABASE_SECRET_KEY, so run it only on your machine: npm run sync-defaults
// Players who already signed in get only the defaults they haven't received yet, once each (see claim_defaults in 0006_new_defaults.sql).
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { existsSync, globSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import sharp from "sharp";
import { parse } from "yaml";
import { imageName, toCard } from "../src/data/cardFile.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env");

const root = join(import.meta.dirname, "..");
const db = createClient(url, secret, { auth: { persistSession: false } });
const load = (pattern) => globSync(pattern, { cwd: root }).sort().map((p) => ({ path: p, data: parse(readFileSync(join(root, p), "utf8")) }));
const check = ({ error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); };

const cards = [];
// A card's image sits in the folder of its card file without the type folder (content/cards/magallanica/granblue/g/x.yaml →
// content/images/magallanica/granblue/); the bucket keeps them flat under defaults/
const imageDir = (path) => dirname(relative("content/cards", path)).replace(/[\\/](g|normal|trigger)$/, "");
for (const { path, data } of load("content/cards/**/*.yaml")) {
  const card = toCard(data);
  const file = join(root, "content/images", imageDir(path), imageName(card.key));
  let image_path = null;
  if (existsSync(file)) {
    // Every player downloads these from the bucket: WebP is about a seventh of the PNG with the card text still sharp.
    // The name carries a hash of the image, so browsers may keep it for 30 days: a changed image gets a new URL
    const webp = await sharp(file).webp({ quality: 85 }).toBuffer();
    const hash = createHash("sha256").update(webp).digest("hex").slice(0, 10);
    image_path = `defaults/${imageName(card.key).replace(/\.png$/, `.${hash}.webp`)}`;
    check(await db.storage.from("card-images").upload(image_path, webp, { contentType: "image/webp", cacheControl: "2592000", upsert: true }), `upload ${image_path}`);
  }
  cards.push({ key: card.key, data: card, image_path });
}
check(await db.from("default_cards").upsert(cards), "default_cards");

const sleeveTypes = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const sleeves = [];
for (const file of globSync("content/sleeves/*", { cwd: root }).sort()) {
  const ext = extname(file).toLowerCase();
  if (!sleeveTypes[ext]) continue;
  const image_path = `defaults/sleeves/${basename(file)}`;
  check(await db.storage.from("card-images").upload(image_path, readFileSync(join(root, file)), { contentType: sleeveTypes[ext], upsert: true }), `upload ${image_path}`);
  sleeves.push({ id: basename(file, extname(file)), image_path });
}
check(await db.from("default_sleeves").upsert(sleeves), "default_sleeves");

// Deck files name a sleeve by its file in content/sleeves/; the app stores the bucket path
const sleevePath = (name) => (name ? `defaults/sleeves/${name}` : undefined);
const decks = load("content/decks/*.yaml").map(({ path, data }) => ({
  id: basename(path, ".yaml"), name: data.name, data: { ...data, sleeve: sleevePath(data.sleeve), g_sleeve: sleevePath(data.g_sleeve), g_order: Object.keys(data.g_zone ?? {}) },   // jsonb drops key order
}));
check(await db.from("default_decks").upsert(decks), "default_decks");

const keep = (list, col) => `(${list.map((x) => `"${x[col]}"`).join(",")})`;
check(await db.from("default_cards").delete().not("key", "in", keep(cards, "key")), "prune default_cards");
check(await db.from("default_decks").delete().not("id", "in", keep(decks, "id")), "prune default_decks");
check(await db.from("default_sleeves").delete().not("id", "in", keep(sleeves, "id")), "prune default_sleeves");

// Card images no card uses any more (the PNGs from before WebP, images of removed cards); sleeves sit in defaults/sleeves/, not here.
// Online replays saved before keep the old URLs, so their pictures go too.
const used = new Set(cards.map((c) => c.image_path).filter(Boolean));
const stale = [];
// No images on this machine (content/images/ isn't in git): leave the bucket alone rather than empty it
for (let offset = 0; used.size; offset += 1000) {
  const { data: files, error } = await db.storage.from("card-images").list("defaults", { limit: 1000, offset });
  check({ error }, "list defaults/");
  stale.push(...files.filter((f) => f.id && !used.has(`defaults/${f.name}`)).map((f) => `defaults/${f.name}`));   // f.id null = a folder
  if (files.length < 1000) break;
}
for (let i = 0; i < stale.length; i += 100) check(await db.storage.from("card-images").remove(stale.slice(i, i + 100)), "remove old images");

console.log(`synced ${cards.length} cards (${cards.filter((c) => c.image_path).length} images), ${decks.length} decks, ${sleeves.length} sleeves; removed ${stale.length} old images`);
