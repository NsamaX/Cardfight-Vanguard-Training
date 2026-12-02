import { useEffect, useState } from "react";

// The board's layout for the window's width: "wide" (laptops, tablets held sideways: rail, board, right panel),
// "tablet" (tablets held upright: rail and board, card details and the history in sheets), "phone" (the board alone,
// piles as counts, the buttons along the bottom edge)
export type Screen = "wide" | "tablet" | "phone";
const TABLET_W = 1024, PHONE_W = 600;
const screenOf = (w: number): Screen => (w >= TABLET_W ? "wide" : w >= PHONE_W ? "tablet" : "phone");

export function useScreen(): Screen {
  const [screen, setScreen] = useState<Screen>(() => (typeof innerWidth === "number" ? screenOf(innerWidth) : "wide"));
  useEffect(() => {
    const measure = () => setScreen(screenOf(innerWidth));
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);
  return screen;
}

// Screen pixels (getBoundingClientRect, mouse events) → the page's own pixels, which differ while the page is scaled.
// Inside a scaled page, position: fixed is relative to the page too
export function pagePixels() {
  const app = document.querySelector<HTMLElement>(".app");
  const r = app?.getBoundingClientRect();
  const s = app && r && app.offsetWidth ? r.width / app.offsetWidth : 1;
  const x = s === 1 ? 0 : r!.left, y = s === 1 ? 0 : r!.top;
  return {
    s,
    point: (px: number, py: number) => ({ x: (px - x) / s, y: (py - y) / s }),
    rect: (b: Box): Box => ({ left: (b.left - x) / s, top: (b.top - y) / s, right: (b.right - x) / s, bottom: (b.bottom - y) / s, width: b.width / s, height: b.height / s }),
  };
}
export interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }
