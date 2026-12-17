import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { I18nProvider } from "../i18n/I18n";
import { SpikePosePage } from "./SpikePosePage";

createRoot(document.getElementById("spike-root")!).render(
  <StrictMode>
    <I18nProvider>
      <SpikePosePage />
    </I18nProvider>
  </StrictMode>,
);
