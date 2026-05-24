import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const BACKEND_TARGET = process.env.VITE_DEV_BACKEND || "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: BACKEND_TARGET,
        changeOrigin: true
      },
      "/health": {
        target: BACKEND_TARGET,
        changeOrigin: true
      },
      "/ws": {
        target: BACKEND_TARGET,
        changeOrigin: true,
        ws: true
      }
    }
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: true
  }
});
