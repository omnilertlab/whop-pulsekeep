import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// PulseKeep SPA — served as Cloudflare Static Assets by src/worker.ts (backend-owned).
// Same origin as the Hono API, so x-whop-user-token rides same-origin fetch calls.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: "dist" },
});
