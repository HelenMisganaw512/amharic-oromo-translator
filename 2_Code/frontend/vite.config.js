import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Forward /api/... to the FastAPI backend. Translation on CPU is slow, so allow long waits.
const proxy = {
  "/api": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true,
    timeout: 180000,
    proxyTimeout: 180000,
    rewrite: (path) => path.replace(/^\/api/, ""),
  },
};

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5173, proxy },
  preview: { host: "127.0.0.1", port: 4173, proxy },
});
