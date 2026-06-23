// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("App Assistant Turn integration", () => {
  it("logs in, creates backend conversation, and streams the first turn", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(captchaResponse())
      .mockResolvedValueOnce(loginResponse())
      .mockResolvedValueOnce(conversationListResponse())
      .mockResolvedValueOnce(conversationCreateResponse("conv_1"))
      .mockResolvedValueOnce(streamResponse("answer"));
    vi.stubGlobal("fetch", fetchImpl);
    vi.resetModules();

    const { App } = await import("../src/App");
    const { container } = render(<App />);

    await submitLogin();
    expect(await screen.findByText(/当前智能体/)).toBeInTheDocument();

    fireEvent.change(container.querySelector("textarea") as HTMLTextAreaElement, {
      target: { value: "hello" },
    });
    fireEvent.click(container.querySelector(".icon-button.send") as HTMLButtonElement);

    expect(await screen.findByText(/answer/)).toBeInTheDocument();
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(5));
    expect(requestPaths(fetchImpl)).toEqual([
      "/user/api/v1/base/captcha",
      "/user/api/v1/base/login",
      "/user/api/v1/assistant/conversation/list?assistantId=2059844409142284288&pageNo=1&pageSize=20",
      "/user/api/v1/assistant/conversation",
      "/user/api/v1/assistant/stream",
    ]);
  });

  it("does not repeat a request when Wanwu returns traces without a final answer", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(captchaResponse())
      .mockResolvedValueOnce(loginResponse())
      .mockResolvedValueOnce(conversationListResponse())
      .mockResolvedValueOnce(conversationCreateResponse("conv_1"))
      .mockResolvedValueOnce(
        new Response(
          'data:{"code":0,"eventType":6,"response":"thinking","eventData":{"id":"trace_1","name":"thinking","status":2}}\n\ndata: [DONE]\n\n',
          { headers: { "content-type": "text/event-stream" } },
        ),
      );
    vi.stubGlobal("fetch", fetchImpl);
    vi.resetModules();

    const { App } = await import("../src/App");
    const { container } = render(<App />);

    await submitLogin();
    expect(await screen.findByText(/当前智能体/)).toBeInTheDocument();
    fireEvent.change(container.querySelector("textarea") as HTMLTextAreaElement, {
      target: { value: "hello" },
    });
    fireEvent.click(container.querySelector(".icon-button.send") as HTMLButtonElement);

    expect(await screen.findByText("未返回最终回答")).toBeInTheDocument();
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(5));
  });
});

async function submitLogin() {
  fireEvent.change(await screen.findByLabelText("用户名"), {
    target: { value: "joy" },
  });
  fireEvent.change(screen.getByLabelText("密码"), {
    target: { value: "secret" },
  });
  fireEvent.change(screen.getByLabelText("验证码"), {
    target: { value: "1234" },
  });
  fireEvent.click(screen.getByRole("button", { name: "登录" }));
}

function captchaResponse() {
  return new Response(
    JSON.stringify({ code: 0, data: { key: "captcha-key", b64: "abc" } }),
  );
}

function loginResponse() {
  return new Response(
    JSON.stringify({
      code: 0,
      data: {
        token: "jwt-token",
        expiresAt: 1760000000000,
        orgs: [{ id: "org_1", name: "Org One" }],
      },
    }),
  );
}

function conversationListResponse() {
  return new Response(
    JSON.stringify({ code: 0, data: { total: 0, list: [] } }),
  );
}

function conversationCreateResponse(conversationId: string) {
  return new Response(JSON.stringify({ code: 0, data: { conversationId } }));
}

function streamResponse(answer: string) {
  return new Response(
    `data:{"code":0,"eventType":0,"response":"${answer}"}\n\ndata: [DONE]\n\n`,
    { headers: { "content-type": "text/event-stream" } },
  );
}

function requestPaths(fetchImpl: ReturnType<typeof vi.fn>) {
  return fetchImpl.mock.calls.map(([input]) => {
    const value = String(input);
    if (!value.startsWith("http")) return value;

    const url = new URL(value);
    return `${url.pathname}${url.search}`;
  });
}
