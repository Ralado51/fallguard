import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import "./capture.css";
import { CapturePage } from "./CapturePage";

createRoot(document.getElementById("capture-root")!).render(
  <StrictMode>
    <CapturePage />
  </StrictMode>,
);
