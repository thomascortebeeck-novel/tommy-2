import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  build: {
    // Emit the manifest so check-bundle-budget.mjs can map chunk filenames back to
    // their source names and report meaningful failure output (NOVA-2921).
    manifest: true,
    rollupOptions: {
      output: {
        // Split vendor libs into named chunks so route-level lazy chunks stay lean
        // and shared vendor code is cached separately from product code.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          // Firestore is dynamically imported by exactly one lazy route
          // (useBookingStatus) — its own chunk keeps the SDK's biggest part
          // off the first-paint critical path.
          if (id.includes("firebase/firestore") || id.includes("@firebase/firestore")) {
            return "vendor-firestore";
          }
          if (id.includes("firebase")) return "vendor-firebase";
          if (id.includes("@tanstack")) return "vendor-query";
          if (id.includes("i18next") || id.includes("react-i18next")) return "vendor-i18n";
          // react + react-dom + react-router share a chunk — they're always
          // fetched together and change at the same cadence.
          return "vendor-react";
        },
      },
    },
  },
});
