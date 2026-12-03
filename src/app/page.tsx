import { GameApp } from "../components/GameApp";
import { RotateNotice } from "../components/RotateNotice";
import { I18nProvider } from "../i18n/react";

export default function Page() {
  return (
    <I18nProvider>
      <GameApp />
      <RotateNotice />
    </I18nProvider>
  );
}
