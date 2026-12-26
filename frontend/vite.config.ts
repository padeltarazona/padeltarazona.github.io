import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    proxy: Object.fromEntries(
      ["/api", "/admin", "/static"].map((k) => [k, "http://127.0.0.1:8000"]),
    ),
  },
});
