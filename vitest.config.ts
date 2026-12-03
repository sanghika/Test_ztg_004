import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  test: {
    environment: "node",
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules", "dist"],
    coverage: {
      include: ["src/**/*.{ts,tsx,js,jsx}", "server/**/*.{ts,js}", "server.ts"],
      exclude: ["**/*.test.*", "**/*.d.ts"],
      reporter: ["text-summary", "json-summary", "html"],
    },
    env: {
      NODE_ENV: "test",
    },
  },
});
