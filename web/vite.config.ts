import { defineConfig } from "vite";
import { resolve } from "node:path";

// GitHub Pages serves the app under /<repo>/; override with BASE=/ for a custom domain.
export default defineConfig({
  base: process.env.BASE ?? "/roman_roads/",
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        gallery: resolve(__dirname, "gallery.html"),
        how: resolve(__dirname, "how-it-works.html"),
      },
    },
  },
});
