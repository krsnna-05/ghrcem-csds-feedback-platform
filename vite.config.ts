import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // wasm-xlsxwriter loads its .wasm via import.meta.url; pre-bundling breaks that path
  optimizeDeps: { exclude: ["wasm-xlsxwriter"] },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
