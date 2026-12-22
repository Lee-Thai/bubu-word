import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Fixed port so the Tauri dev window can find the dev server.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    // WebKit on macOS and WebView2 on Windows both support this target.
    target: "safari14",
    outDir: "dist",
  },
  // Style sheets are empty in tests unless they are named here.
  test: { css: { include: [/editor\.css/] } },
});
