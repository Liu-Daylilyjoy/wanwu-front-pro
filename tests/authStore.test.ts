// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AUTH_STORAGE_KEY,
  clearAuthState,
  getAuthHeaders,
  getAuthSnapshot,
  selectOrganization,
  setLoginData,
} from "../src/auth/authStore";

describe("authStore", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("crypto", { randomUUID: () => "client_1" });
    clearAuthState();
  });

  it("persists login data and builds protected headers", () => {
    setLoginData({
      uid: "u1",
      username: "joy",
      nickname: "Joy",
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1", name: "Org One" }],
    });
    selectOrganization("org_1");

    expect(getAuthHeaders()).toEqual({
      Authorization: "Bearer jwt-token",
      "x-org-id": "org_1",
      "x-client-id": "client_1",
      "x-language": "zh",
    });
    const persisted = JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || "{}");
    expect(persisted.state).toEqual(
      expect.objectContaining({
        token: "jwt-token",
        orgId: "org_1",
        clientId: "client_1",
      }),
    );
  });

  it("rejects organization selection outside the login org list", () => {
    setLoginData({
      uid: "u1",
      username: "joy",
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1", name: "Org One" }],
    });

    expect(() => selectOrganization("org_2")).toThrow("当前用户不属于该组织");
  });

  it("clears token and selected organization on logout", () => {
    setLoginData({
      uid: "u1",
      username: "joy",
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1", name: "Org One" }],
    });
    selectOrganization("org_1");

    clearAuthState();

    expect(getAuthSnapshot().token).toBe("");
    expect(getAuthSnapshot().orgId).toBe("");
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });
});
