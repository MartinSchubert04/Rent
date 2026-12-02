// La interfaz (src/web) con Vite. En desarrollo, /api va al servidor de Node (npm run server, puerto
// 7720), que es el que habla con los sitios: el navegador nunca les pide nada directo.
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

export default defineConfig({
  root: "src/web",
  publicDir: "../../public",
  plugins: [svelte()],
  build: { outDir: "../../dist", emptyOutDir: true },
  server: { port: 5174, proxy: { "/api": "http://127.0.0.1:7720" } },
  test: { root: ".", include: ["src/**/*.test.ts"] },
});
