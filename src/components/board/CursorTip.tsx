import { useEffect, useState } from "react";
import { pagePixels } from "../../hooks/useFitScreen";

// Label following the mouse, showing what clicking the next unit will give (e.g. a trigger effect)
export function CursorTip({ text, kind }: { text: string; kind: string }) {
  const [at, setAt] = useState<{ x: number; y: number }>();
  useEffect(() => {
    const move = (e: MouseEvent) => setAt(pagePixels().point(e.clientX, e.clientY));
    window.addEventListener("mousemove", move);
    return () => window.removeEventListener("mousemove", move);
  }, []);
  if (!at) return null;
  return <div className={`cursor-tip ${kind}`} style={{ left: at.x + 14, top: at.y + 14 }}>{text}</div>;
}
