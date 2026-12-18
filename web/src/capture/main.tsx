import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import "./capture.css";
import { CapturePage } from "./CapturePage";
import { I18nProvider } from "../i18n/I18n";

createRoot(document.getElementById("capture-root")!).render(
  <StrictMode>
    <I18nProvider>
      <CapturePage />
    </I18nProvider>
  </StrictMode>,
);
