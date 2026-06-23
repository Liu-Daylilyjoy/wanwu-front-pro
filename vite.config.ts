import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { configDefaults } from "vitest/config";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const platformTarget =
    env.WANWU_PLATFORM_API_TARGET || "http://localhost:8081";

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/user/api/v1": {
          target: platformTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
      port: 4173,
    },
    test: {
      exclude: [...configDefaults.exclude, "**/.worktrees/**"],
    },
  };
});
