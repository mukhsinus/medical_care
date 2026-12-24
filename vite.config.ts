import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import catalog from "./scripts/catalog-plugin.mjs";
import early from "./scripts/early-plugin.mjs";

export default defineConfig({
  plugins: [catalog(), react(), early()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  server: { host: true, port: 8080 },
  preview: { port: 8080 },
  build: {
    target: ["chrome92", "safari15", "firefox91"],
    assetsInlineLimit: 1024,
  },
});
