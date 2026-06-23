import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("vite proxy", () => {
  it("forwards platform API calls to the configured backend", () => {
    const config = readFileSync(
      new URL("../vite.config.ts", import.meta.url),
      "utf8",
    );

    expect(config).toMatch(/["']\/user\/api\/v1["']\s*:/);
    expect(config).toMatch(/WANWU_PLATFORM_API_TARGET/);
    expect(config).toMatch(/http:\/\/localhost:8081/);
    expect(config).toMatch(/target:\s*platformTarget/);
    expect(config).toMatch(/changeOrigin:\s*true/);
  });

  it("does not inject browser-facing OpenAPI Authorization headers", () => {
    const config = readFileSync(
      new URL("../vite.config.ts", import.meta.url),
      "utf8",
    );

    expect(config).not.toMatch(/WANWU_API_KEY/);
    expect(config).not.toMatch(/Authorization/);
  });
});
