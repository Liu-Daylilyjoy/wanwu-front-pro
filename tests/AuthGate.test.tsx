// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthGate } from "../src/auth/AuthGate";
import { clearAuthState, useAuthStore } from "../src/auth/authStore";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  clearAuthState();
});

describe("AuthGate", () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: "",
      orgId: "",
      user: null,
      clientId: "",
      expiresAt: 0,
    });
  });

  it("renders login and submits credentials", async () => {
    const getCaptcha = vi.fn().mockResolvedValue({
      key: "captcha-key",
      imageSrc: "data:image/png;base64,abc",
    });
    const login = vi.fn().mockResolvedValue({
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1", name: "Org One" }],
    });

    render(
      <AuthGate getCaptcha={getCaptcha} login={login}>
        <div>Chat Shell</div>
      </AuthGate>,
    );

    expect(await screen.findByAltText("验证码")).toHaveAttribute(
      "src",
      "data:image/png;base64,abc",
    );
    fireEvent.change(screen.getByLabelText("用户名"), {
      target: { value: "joy" },
    });
    fireEvent.change(screen.getByLabelText("密码"), {
      target: { value: "secret" },
    });
    fireEvent.change(screen.getByLabelText("验证码"), {
      target: { value: "1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({
        username: "joy",
        password: "secret",
        captchaKey: "captcha-key",
        captchaCode: "1234",
      }),
    );
  });

  it("shows children when authenticated and organization is selected", () => {
    useAuthStore.setState({
      token: "jwt-token",
      orgId: "org_1",
      clientId: "client_1",
      expiresAt: 1760000000000,
      user: {
        token: "jwt-token",
        expiresAt: 1760000000000,
        orgs: [{ id: "org_1", name: "Org One" }],
      },
    });

    render(
      <AuthGate>
        <div>Chat Shell</div>
      </AuthGate>,
    );

    expect(screen.getByText("Chat Shell")).toBeInTheDocument();
  });

  it("lets authenticated users choose an organization", () => {
    useAuthStore.setState({
      token: "jwt-token",
      orgId: "",
      clientId: "client_1",
      expiresAt: 1760000000000,
      user: {
        token: "jwt-token",
        expiresAt: 1760000000000,
        orgs: [
          { id: "org_1", name: "Org One" },
          { id: "org_2", orgName: "Org Two" },
        ],
      },
    });

    render(
      <AuthGate>
        <div>Chat Shell</div>
      </AuthGate>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Org Two" }));

    expect(useAuthStore.getState().orgId).toBe("org_2");
    expect(screen.getByText("Chat Shell")).toBeInTheDocument();
  });
});
