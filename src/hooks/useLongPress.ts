import { useEffect, useRef, type RefObject } from "react";

const HOLD_MS = 450, MOVE_PX = 8;

// Press and hold a face-up card inside root: onHold(its uid). The click that ends the press doesn't play the card,
// and the browser's own long-press menu doesn't open
export function useLongPress(root: RefObject<HTMLElement | null>, on: boolean, onHold: (uid: string) => void) {
  const hold = useRef(onHold);
  hold.current = onHold;
  useEffect(() => {
    const el = root.current;
    if (!on || !el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let start = { x: 0, y: 0 }, held = false;
    const cancel = () => { clearTimeout(timer); timer = undefined; };
    const down = (e: PointerEvent) => {
      held = false;
      cancel();
      const card = (e.target as Element).closest<HTMLElement>(".card[data-uid]");
      if (!card || card.querySelector(":scope > .back")) return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => { timer = undefined; held = true; hold.current(card.dataset.uid!); }, HOLD_MS);
    };
    const move = (e: PointerEvent) => { if (timer && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_PX) cancel(); };
    const click = (e: MouseEvent) => { if (held) { held = false; e.stopPropagation(); e.preventDefault(); } };
    const menu = (e: Event) => { if (held || timer) e.preventDefault(); };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", cancel);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("click", click, true);
    el.addEventListener("contextmenu", menu);
    return () => {
      cancel();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", cancel);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("click", click, true);
      el.removeEventListener("contextmenu", menu);
    };
  }, [root, on]);
}
