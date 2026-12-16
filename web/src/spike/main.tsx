import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { SpikePosePage } from "./SpikePosePage";

createRoot(document.getElementById("spike-root")!).render(
  <StrictMode>
    <SpikePosePage />
  </StrictMode>,
);
