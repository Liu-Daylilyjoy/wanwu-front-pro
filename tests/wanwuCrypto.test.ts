import { describe, expect, it } from "vitest";

import { urlEncrypt } from "../src/auth/wanwuCrypto";

describe("urlEncrypt", () => {
  it("matches the Wanwu AES-CBC URL encoding protocol", () => {
    expect(urlEncrypt("secret")).toBe("mEZESerjMVB6P2bjNTd2OA%3D%3D");
  });

  it("does not return the plain password", () => {
    expect(urlEncrypt("p@ss word")).not.toContain("p@ss word");
  });
});
