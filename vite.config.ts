import { GET } from "./api/captions";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: "local-captions",
    configureServer(server) {
      server.middlewares.use("/api/captions", async (req, res) => {
        const response = await GET(new Request("http://localhost" + req.url));
        res.writeHead(response.status, { "Content-Type": "application/json" });
        res.end(await response.text());
      });
    },
  }],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
