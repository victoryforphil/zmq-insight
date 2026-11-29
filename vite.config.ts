import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  build: {
    rollupOptions: {
      output: { manualChunks: { dockview: ["dockview"] } },
    },
  },
  server: {
    proxy: { "/api": { target: process.env.BRIDGE_URL ?? "http://127.0.0.1:3000", changeOrigin: false } },
  },
});
