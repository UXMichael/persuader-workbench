import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // @uxmichael/glut is used from its source and must share the React of this package.
  resolve: { dedupe: ["react", "react-dom"] },
  test: { environment: "jsdom" },
});
