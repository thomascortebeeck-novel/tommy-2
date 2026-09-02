import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { AuthProvider } from "./auth/AuthContext";
import { queryClient } from "./lib/queryClient";
import { checkEnv } from "./lib/env";
import i18n from "./i18n";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { telemetry } from "@novel/shared";
import { notifyCritical } from "./lib/notify";
import "./index.css";

checkEnv();

telemetry.configure({
  onError: (err, event) => {
    notifyCritical("telemetry", err, { eventType: event.eventType });
  },
});

window.addEventListener("vite:preloadError", () => window.location.reload());

const root = document.getElementById("root");
if (!root) throw new Error("No #root element found");

createRoot(root).render(
  <React.StrictMode>
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ErrorBoundary>
            <AuthProvider>
              <App />
            </AuthProvider>
          </ErrorBoundary>
        </BrowserRouter>
      </QueryClientProvider>
    </I18nextProvider>
  </React.StrictMode>
);
