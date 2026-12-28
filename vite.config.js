// Vite configuration. Runs: npm run dev | npm run build | npm run preview
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({ plugins: [react()] });
