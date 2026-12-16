import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SpikePosePage } from "./SpikePosePage";

createRoot(document.getElementById("spike-root")!).render(
  <StrictMode>
    <SpikePosePage />
  </StrictMode>,
);
