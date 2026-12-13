import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import path from "path";

export default defineConfig({
  plugins: [
    // Splits each route's screen into its own file, loaded when the route
    // opens, so Home and the main tabs don't wait on every screen in the app.
    // The plugin's own route list goes to node_modules/.cache (the splitter
    // needs it to find route files); src/routeTree.gen.ts stays maintained by hand.
    tanstackRouter({
      target: "react",
      routesDirectory: "./src/routes",
      generatedRouteTree: "./node_modules/.cache/tanstack-router/routeTree.gen.ts",
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
