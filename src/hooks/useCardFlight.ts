import { useLayoutEffect, useRef, type RefObject } from "react";
import type { CardMove } from "../engine/zones";
import { pagePixels, type Box } from "./useFitScreen";

export const MOVE_MS = 400;
export const MOVE_EASE = "cubic-bezier(.2,.7,.2,1)";
export const FLIP_MS = 200;
export const DEAL_GAP_MS = 90;
const STRIDE_MS = 800;   // a G unit striding: it rises from the G zone, grows over the dimmed board and lands on VC
export const STRIDE_SHOW_MS = 1300;   // the whole stride show: the stride-veil animation in globals.css (the flight, then the flash)   // several cards entering the hand/returning to the deck at once (game start/mulligan) go one at a time

// Center of a card on the page (pagePixels); turned = placed horizontally (rest/damage)
export interface Spot { x: number; y: number; turned: boolean }

const spotOf = (r: Box): Spot => ({ x: r.left + r.width / 2, y: r.top + r.height / 2, turned: r.width > r.height });
const flights = new WeakMap<HTMLElement, HTMLElement>();

// A card that moved on the board: hide the real one, and let its ghost fly from the old position to the new one
// The ghost is position: fixed inside the board (main), so it isn't clipped by the source/target zone and floats above other cards,
// but stays under dialogs (.veil), which sit in the same isolated layer
// look: the ghost's appearance (unset = the card's look at its new place) delay: wait before flying; meanwhile the ghost stays at the old place
// A short slide within one circle (a soul card peeking out beside VC, or going back under it) stays inside the circle, under
// the cards there, and is quick: the vanguard riding on or leaving covers it, as a real card goes under the vanguard
const slides = (el: HTMLElement, from: Spot, to: Spot) => !!el.closest(".slot") && Math.hypot(from.x - to.x, from.y - to.y) < el.offsetWidth;

function fly(el: HTMLElement, from: Spot, to: Spot, look: HTMLElement = el, delay = 0, landed?: () => void, grand = false) {
  const w = el.offsetWidth, h = el.offsetHeight;
  const ghost = look.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("data-uid");
  ghost.classList.remove("sel", "pick", "guard", "source", "active", "can", "chosen");
  ghost.classList.add("ghost");
  if (grand) ghost.classList.add("grand");
  const css = getComputedStyle(el);
  for (const v of ["--sleeve", "--g-sleeve"]) ghost.style.setProperty(v, css.getPropertyValue(v));
  const slot = slides(el, from, to) ? el.closest<HTMLElement>(".slot") : undefined;
  if (slot) {
    const r = pagePixels().rect(slot.getBoundingClientRect());
    Object.assign(ghost.style, { position: "absolute", zIndex: "auto", left: `${to.x - w / 2 - r.left}px`, top: `${to.y - h / 2 - r.top}px`, width: `${w}px`, height: `${h}px` });
    slot.prepend(ghost);
  } else {
    Object.assign(ghost.style, { left: `${to.x - w / 2}px`, top: `${to.y - h / 2}px`, width: `${w}px`, height: `${h}px` });
    (el.closest("main") ?? document.body).appendChild(ghost);
  }
  flights.get(el)?.remove();
  flights.set(el, ghost);
  el.style.visibility = "hidden";
  const turn = (t: boolean) => (t ? " rotate(90deg)" : "");
  const dx = from.x - to.x, dy = from.y - to.y;
  const anim = grand
    ? ghost.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(.7)`, easing: "cubic-bezier(.3,.8,.4,1)" },
      { transform: `translate(${dx * .45}px, ${dy * .45 - h * .6}px) scale(1.8)`, offset: .55, easing: "cubic-bezier(.6,0,.9,.4)" },
      { transform: "translate(0px, 0px) scale(1)" },
    ], { duration: STRIDE_MS, delay, fill: "both" })
    : ghost.animate([
      { transform: `translate(${dx}px, ${dy}px)${turn(from.turned)}` },
      { transform: `translate(0px, 0px)${turn(to.turned)}` },
    ], { duration: slot ? FLIP_MS : MOVE_MS, delay: slot ? 0 : delay, easing: MOVE_EASE, fill: "both" });
  const done = () => {
    ghost.remove();
    if (flights.get(el) !== ghost) return;
    flights.delete(el);
    el.style.visibility = "";
    landed?.();
  };
  anim.finished.then(done, done);
}

// Flip a card in place from face down to face up: the first half shrinks the back to a vertical line, the second half opens the face
// During the first half the back is temporarily laid over the face
function flip(el: HTMLElement) {
  const back = document.createElement("span");
  back.className = "back";
  el.appendChild(back);
  el.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: FLIP_MS / 2, easing: "ease-in" }).finished.then(() => {
    back.remove();
    el.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: FLIP_MS / 2, easing: "ease-out" });
  }, () => back.remove());
}

// A check card flies face down from the deck and turns face up once it is on the battle bar
const backLook = () => Object.assign(document.createElement("span"), { className: "back" });
// A card entering VC/RC from another zone flies upright and only then rests, if it is placed rested
const rest = (el: HTMLElement) => el.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(90deg)" }], { duration: FLIP_MS, easing: "ease-out" });

// Striding: the board dims while the G unit flies, then a flash bursts from VC as it lands
function strideShow(main: HTMLElement, to: Spot, delay: number) {
  const veil = Object.assign(document.createElement("div"), { className: "stride-veil" });
  veil.style.animationDelay = `${delay}ms`;
  veil.addEventListener("animationend", () => veil.remove());
  main.appendChild(veil);
  return () => {
    const flash = Object.assign(document.createElement("span"), { className: "stride-flash" });
    Object.assign(flash.style, { left: `${to.x}px`, top: `${to.y}px` });
    flash.addEventListener("animationend", () => flash.remove());
    main.appendChild(flash);
  };
}

// Remember every card's position (by uid) on every state change; cards whose position changed fly to the new place
// Cards in hand are moved by Hand itself (using these remembered positions as the start for cards entering the hand); cards in dialogs don't count
// Cards returning from hand to the deck: the ghost looks like it did in hand, flying one by one left to right like a draw
// Units turned face up without moving (the vanguard at game start) flip visibly
// moves: the cards the action moved, in order. Each run of moves between the same two zones is one step, and a step flies once
// the step before has landed (King Serpent lands on RC, then its Soul Charge goes deck → soul); steps where nothing visibly moves take no time
export function useCardFlight(root: RefObject<HTMLElement | null>, dep: unknown, moves?: CardMove[]) {
  const seen = useRef(new Map<string, Spot>()).current;
  const inHand = useRef(new Map<string, HTMLElement>()).current;   // copies of the previous hand cards (the real ones are gone once they leave the hand)
  const faceDown = useRef(new Set<string>()).current;
  const onField = useRef(new Set<string>()).current;
  useLayoutEffect(() => {
    const main = root.current;
    if (!main) return;
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const prev = new Map(seen), prevHand = new Map(inHand), prevDown = new Set(faceDown), prevField = new Set(onField);
    seen.clear();
    inHand.clear();
    faceDown.clear();
    onField.clear();
    const page = pagePixels();
    // Came onto VC/RC from another zone: its last move onto the field, or (no moves known) it wasn't on the field before.
    // A unit retired and called back by one action was on the field before, but still enters from the drop zone
    const field = (z: string) => z === "VC" || z === "RC";
    const entered = (uid: string) => {
      const last = moves?.filter((m) => m.uid === uid && field(m.to)).at(-1);
      return last ? !field(last.from) : !prevField.has(uid);
    };
    const toDeck: { el: HTMLElement; from: Spot; now: Spot; look: HTMLElement }[] = [];
    const flying: { el: HTMLElement; from: Spot; now: Spot; look?: HTMLElement; uid: string; landed?: () => void; grand?: boolean }[] = [];
    for (const el of main.querySelectorAll<HTMLElement>("[data-uid]")) {
      const uid = el.dataset.uid!;
      if (seen.has(uid) || el.closest(".veil")) continue;
      const now = spotOf(page.rect(el.getBoundingClientRect()));
      seen.set(uid, now);
      if (el.closest(".hand")) {
        inHand.set(uid, el.cloneNode(true) as HTMLElement);
        // A card that just entered the hand is still sliding (its measured position is still the old place): remeasure when it finishes
        const moving = el.closest(".hand-slot")?.getAnimations?.() ?? [];
        if (moving.length) Promise.all(moving.map((a) => a.finished)).then(() => { if (seen.get(uid) === now && el.isConnected) seen.set(uid, spotOf(pagePixels().rect(el.getBoundingClientRect()))); }, () => {});
      }
      const down = !!el.querySelector(":scope > .back") || el.classList.contains("back");
      if (down) faceDown.add(uid);
      if (el.closest(".slot")) onField.add(uid);
      const from = prev.get(uid);
      if (!still && prevDown.has(uid) && !down && el.closest(".slot") && from && Math.abs(from.x - now.x) < 1 && Math.abs(from.y - now.y) < 1 && typeof el.animate === "function") flip(el);
      if (still || !from || !(el.classList.contains("card") || el.closest(".deck")) || el.closest(".hand") || typeof el.animate !== "function") continue;
      if (Math.abs(from.x - now.x) < 1 && Math.abs(from.y - now.y) < 1) continue;
      const look = el.closest(".reveal") ? undefined : prevHand.get(uid);   // a revealed card shows its face on the way, even from a hidden hand
      if (look && el.closest(".deck")) toDeck.push({ el, from, now, look });
      else if (prevDown.has(uid) && !down && el.closest(".bside")) flying.push({ el, from, now, look: backLook(), uid, landed: () => flip(el) });
      else if (moves?.some((m) => m.uid === uid && m.from === "G" && m.to === "VC")) flying.push({ el, from, now, uid, grand: true });
      else if (entered(uid) && el.classList.contains("rested") && el.closest(".slot")) flying.push({ el, from: { ...from, turned: false }, now: { ...now, turned: false }, look, uid, landed: () => rest(el) });
      else flying.push({ el, from, now, look, uid });
    }
    // Each step starts once the last step in which something flew has landed (cards entering the hand fly in Hand, and count too)
    const shown = new Set([...flying.filter((f) => !slides(f.el, f.from, f.now)).map((f) => f.uid), ...(moves ?? []).filter((m) => m.to === "hand" && inHand.has(m.uid) && !prevHand.has(m.uid)).map((m) => m.uid)]);
    const delay = new Map<string, number>();
    let start = 0, clock = 0;
    moves?.forEach((m, i) => {
      const prevMove = moves[i - 1];
      if (prevMove && (prevMove.from !== m.from || prevMove.to !== m.to)) start = clock;
      if (shown.has(m.uid)) clock = start + MOVE_MS;
      delay.set(m.uid, start);
    });
    const delayOf = (uid: string) => delay.get(uid) ?? 0;
    for (const f of flying) fly(f.el, f.from, f.now, f.look, delayOf(f.uid), f.grand ? strideShow(main, f.now, delayOf(f.uid)) : f.landed, f.grand);
    toDeck.sort((a, b) => a.from.x - b.from.x).forEach((f, i) => fly(f.el, f.from, f.now, f.look, i * DEAL_GAP_MS));
  }, [dep]);
  return seen;
}
