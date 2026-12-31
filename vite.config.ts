import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// These let the cube reader use several processor threads. `vercel.json` sends
// the same ones on the live site.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  server: { headers },
  preview: { headers },
  plugins: [react(), tailwindcss()],
  build: {
    target: "es2022",
  },
  // Pre-bundling moves these away from their worker and WebAssembly files, which
  // breaks the lookup in development.
  optimizeDeps: {
    exclude: ["cubing", "onnxruntime-web"],
  },
  // cubing.js spawns ES module workers for scramble generation.
  worker: {
    format: "es",
  },
});
