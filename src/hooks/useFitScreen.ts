import { useEffect, useState, type CSSProperties } from "react";

const PAGE_W = 1200;                  // .app's min-width
const FIT_W = 822, FIT_H = 1340;     // the compact board at 128px cards: 5 card columns; each half: G zone, played G and damage beside the field and a 2-row hand

// Windows narrower than the page (phones, tablets): the compact board (.app.fit) at its full card size, shrunk until it fits
// both ways, filling the window. Returns .app's style, or undefined when the window is wide enough
export function useFitScreen(): CSSProperties | undefined {
  const [win, setWin] = useState<{ w: number; h: number }>();
  useEffect(() => {
    const measure = () => setWin({ w: innerWidth, h: innerHeight });
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);
  if (!win || win.w >= PAGE_W) return undefined;
  const s = Math.min(win.w / FIT_W, win.h / FIT_H);
  return {
    width: win.w / s, height: win.h / s, transformOrigin: "0 0", transform: `scale(${s})`,
    // for dialogs, which cover the whole window at full size (.app.fit .veil)
    "--fit-grow": 1 / s, "--win-w": `${win.w}px`, "--win-h": `${win.h}px`,
  } as CSSProperties;
}

// Screen pixels (getBoundingClientRect, mouse events) → the page's own pixels, which differ while the page is shrunk to fit.
// Inside the shrunk page, position: fixed is relative to the page too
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
