// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getCaptcha, login } from "../src/auth/authApi";

describe("authApi", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads captcha and prefixes bare base64 with a data URL", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 0,
          data: { key: "k1", b64: "abc" },
          msg: "",
        }),
        {
          headers: { "content-type": "application/json" },
        },
      ),
    );

    await expect(getCaptcha({ fetchImpl })).resolves.toEqual({
      key: "k1",
      imageSrc: "data:image/png;base64,abc",
    });
    expect(fetchImpl).toHaveBeenCalledWith("/user/api/v1/base/captcha");
  });

  it("posts encrypted password during login", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 0,
          data: {
            token: "jwt-token",
            expiresAt: 1760000000000,
            orgs: [{ id: "org_1" }],
          },
        }),
        { headers: { "content-type": "application/json" } },
      ),
    );

    await login(
      {
        username: "joy",
        password: "secret",
        captchaKey: "captcha-key",
        captchaCode: "1234",
      },
      { fetchImpl },
    );

    const [, init] = fetchImpl.mock.calls[0];
    expect(fetchImpl.mock.calls[0][0]).toBe("/user/api/v1/base/login");
    expect(JSON.parse(init.body)).toEqual({
      username: "joy",
      password: "mEZESerjMVB6P2bjNTd2OA%3D%3D",
      key: "captcha-key",
      code: "1234",
    });
  });
});
