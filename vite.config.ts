import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: "es2022",
  },
  // Pre-bundling moves cubing.js away from its worker file, which breaks the
  // worker lookup in development.
  optimizeDeps: {
    exclude: ["cubing"],
  },
  // cubing.js spawns ES module workers for scramble generation.
  worker: {
    format: "es",
  },
});
