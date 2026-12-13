import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";
import { ThemeProvider } from "./context/ThemeContext";
import { Toaster } from "./components/ui/sonner";
import { initSentry } from "./lib/sentry";
import { initInstallCapture } from "./lib/pwa";
import "./styles.css";

initSentry();
initInstallCapture();

const router = getRouter();

const rootElement = document.getElementById("root")!;
createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <RouterProvider router={router} />
      <Toaster />
    </ThemeProvider>
  </StrictMode>
);

// Each screen downloads on its own. Once the app is up, quietly fetch the
// main tabs so the first tap on them is instant.
window.setTimeout(() => {
  for (const path of ["/practice", "/tests", "/stats", "/profile"] as const) {
    const route = router.routesByPath[path];
    if (route) router.loadRouteChunk(route)?.catch(() => {});
  }
}, 2500);
