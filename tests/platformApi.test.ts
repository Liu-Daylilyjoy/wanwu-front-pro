// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearAuthState,
  getAuthSnapshot,
  selectOrganization,
  setLoginData,
} from "../src/auth/authStore";
import {
  PlatformApiError,
  apiFetch,
  streamAssistant,
} from "../src/api/platformApi";

describe("platformApi", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("crypto", { randomUUID: () => "client_1" });
    clearAuthState();
    setLoginData({
      uid: "u1",
      username: "joy",
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1" }],
    });
    selectOrganization("org_1");
  });

  it("sends protected JSON requests and accepts refreshed tokens", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 0, data: { ok: true } }), {
        headers: {
          "content-type": "application/json",
          "new-token": "jwt-token-2",
        },
      }),
    );

    await expect(
      apiFetch("/assistant/conversation/list", {
        query: { assistantId: "agent_1" },
        fetchImpl,
      }),
    ).resolves.toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0];
    const requestUrl = new URL(String(url));

    expect(`${requestUrl.pathname}${requestUrl.search}`).toBe(
      "/user/api/v1/assistant/conversation/list?assistantId=agent_1",
    );
    expect(init.headers).toEqual(
      expect.objectContaining({
        Authorization: "Bearer jwt-token",
        "x-org-id": "org_1",
        "x-client-id": "client_1",
      }),
    );
    expect(getAuthSnapshot().token).toBe("jwt-token-2");
  });

  it("throws PlatformApiError when payload code is non-zero", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 40001,
          msg: "bad request",
          data: { field: "assistantId" },
        }),
        { headers: { "content-type": "application/json" } },
      ),
    );

    await expect(apiFetch("/bad", { fetchImpl })).rejects.toEqual(
      expect.objectContaining({
        name: "PlatformApiError",
        message: "bad request",
        code: 40001,
      }),
    );
  });

  it("parses POST SSE frames across network chunks", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode('data:{"code":0,"eventType":0,"response":"hel"'),
        );
        controller.enqueue(
          encoder.encode(
            '}\n\ndata:{"code":0,"eventType":0,"response":"lo"}\n\n',
          ),
        );
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(stream, { headers: { "content-type": "text/event-stream" } }),
    );
    const events: unknown[] = [];

    await streamAssistant(
      {
        assistantId: "agent_1",
        conversationId: "conv_1",
        prompt: "hello",
        fileInfo: [],
      },
      { fetchImpl, onEvent: (event) => events.push(event) },
    );

    expect(events).toEqual([
      expect.objectContaining({ response: "hel" }),
      expect.objectContaining({ response: "lo" }),
    ]);
    expect(fetchImpl.mock.calls[0][1].body).toBe(
      JSON.stringify({
        assistantId: "agent_1",
        conversationId: "conv_1",
        prompt: "hello",
        fileInfo: [],
        systemPrompt: "",
        isCompare: false,
      }),
    );
  });

  it("exposes platform API errors as a typed class", () => {
    const error = new PlatformApiError("nope", {
      httpStatus: 403,
      code: 40301,
      data: { reason: "org" },
    });

    expect(error).toMatchObject({
      name: "PlatformApiError",
      message: "nope",
      httpStatus: 403,
      code: 40301,
      data: { reason: "org" },
    });
  });
});
