"use client";
import { useT } from "../i18n/react";

// Shown only on a phone held sideways (CSS decides); the board needs the phone upright
export function RotateNotice() {
  const t = useT();
  return <div className="rotate-notice" role="alert">{t("ui.rotate")}</div>;
}
