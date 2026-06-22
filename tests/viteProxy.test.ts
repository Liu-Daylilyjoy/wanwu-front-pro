import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("vite proxy", () => {
  it("forwards Wanwu API calls to the local backend", () => {
    const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");

    expect(config).toMatch(/["']\/service["']\s*:/);
    expect(config).toMatch(/WANWU_API_TARGET/);
    expect(config).toMatch(/http:\/\/localhost:8081/);
    expect(config).toMatch(/target:\s*apiTarget/);
    expect(config).toMatch(/changeOrigin:\s*true/);
  });

  it("injects Authorization from a server-side env var", () => {
    const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");

    expect(config).toMatch(/loadEnv/);
    expect(config).toMatch(/WANWU_API_KEY/);
    expect(config).toMatch(/Authorization/);
    expect(config).toMatch(/Bearer/);
  });
});
