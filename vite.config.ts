/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { crx } from "@crxjs/vite-plugin";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import manifest from "./manifest.config";

const require = createRequire(import.meta.url);

function copyFile(source: string, target: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}

function copyTesseractAssets() {
  return {
    name: "copy-tesseract-assets",
    apply: "build" as const,
    closeBundle() {
      for (const notice of ["LICENSE", "THIRD_PARTY_NOTICES.txt"]) {
        copyFile(path.resolve(__dirname, notice), path.resolve(__dirname, "dist", notice));
      }
      const vendorDir = path.resolve(__dirname, "dist/vendor/tesseract");
      const langDir = path.join(vendorDir, "lang");
      for (const name of ["tesseract.min.js", "worker.min.js"]) {
        copyFile(require.resolve(`tesseract.js/dist/${name}`), path.join(vendorDir, name));
        copyFile(require.resolve(`tesseract.js/dist/${name}.LICENSE.txt`), path.join(vendorDir, `${name}.LICENSE.txt`));
      }
      copyFile(require.resolve("tesseract.js-core/tesseract-core.wasm.js", {
        paths: [path.dirname(require.resolve("tesseract.js/package.json"))],
      }), path.join(vendorDir, "tesseract-core.wasm.js"));
      for (const language of ["eng", "chi_sim"]) {
        const model = `${language}.traineddata.gz`;
        copyFile(require.resolve(`@tesseract.js-data/${language}/4.0.0_best_int/${model}`), path.join(langDir, model));
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), crx({ manifest }), copyTesseractAssets()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@shared": path.resolve(__dirname, "src/shared"),
      "@providers": path.resolve(__dirname, "src/providers"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      input: {
        sidepanel: "src/sidepanel/sidepanel.html",
        popup: "src/popup/popup.html",
        options: "src/options/options.html",
        offscreen: "src/offscreen/offscreen.html",
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    hmr: { port: 5173 },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "tests/**/*.test.ts"],
  },
});
