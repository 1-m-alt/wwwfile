import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider } from "react-router";
import { Browser } from "./Browser";
import "./styles.css";

// Hash routing keeps folder paths (which may contain dots or clash with asset URLs) out of the server's way.
const router = createHashRouter([{ path: "*", element: <Browser /> }]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
