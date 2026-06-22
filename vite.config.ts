import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiKey = env.WANWU_API_KEY;
  const apiTarget = env.WANWU_API_TARGET || "http://localhost:8081";
  const authorization = apiKey
    ? apiKey.trim().startsWith("Bearer ")
      ? apiKey.trim()
      : `Bearer ${apiKey.trim()}`
    : undefined;

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/service": {
          target: apiTarget,
          changeOrigin: true,
          headers: authorization ? { Authorization: authorization } : undefined,
        },
      },
    },
    preview: {
      port: 4173,
    },
  };
});
