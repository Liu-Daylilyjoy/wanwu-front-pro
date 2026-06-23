import { describe, expect, it, vi } from "vitest";

import {
  clearPlatformConversation,
  createPlatformConversation,
  deletePlatformConversation,
  getPlatformConversationDetail,
  listPlatformConversations,
  mapConversationDetail,
  mapConversationList,
} from "../src/api/platformConversationApi";

describe("platformConversationApi", () => {
  it("maps backend conversation list into frontend conversations", () => {
    expect(
      mapConversationList({
        total: 1,
        list: [
          {
            conversationId: "conv_1",
            assistantId: "agent_1",
            title: "Trip",
            createdAt: 1760000000000,
          },
        ],
      }),
    ).toEqual([
      expect.objectContaining({
        id: "conv_1",
        agentId: "agent_1",
        title: "Trip",
        messages: [],
        createdAt: "2025-10-09T08:53:20.000Z",
        isDetailLoaded: false,
      }),
    ]);
  });

  it("maps backend detail into user and assistant messages", () => {
    expect(
      mapConversationDetail({
        list: [
          {
            id: "detail_1",
            prompt: "hello",
            responseList: ["hi", " there"],
            responseFiles: [
              { fileName: "poster.png", fileUrl: "https://cdn.test/poster.png" },
            ],
            subConversationList: [
              {
                id: "trace_1",
                eventType: 6,
                name: "thinking",
                response: "work",
                status: 3,
              },
            ],
          },
        ],
      }),
    ).toEqual([
      expect.objectContaining({
        id: "detail_1-user",
        role: "user",
        content: "hello",
      }),
      expect.objectContaining({
        id: "detail_1-assistant",
        role: "assistant",
        content: "hi there",
        status: "completed",
        files: [
          expect.objectContaining({
            fileName: "poster.png",
            url: "https://cdn.test/poster.png",
          }),
        ],
        traces: [
          expect.objectContaining({
            id: "trace_1",
            type: "think",
            status: "completed",
          }),
        ],
      }),
    ]);
  });

  it("calls backend list and create endpoints", async () => {
    const apiFetch = vi
      .fn()
      .mockResolvedValueOnce({ total: 0, list: [] })
      .mockResolvedValueOnce({ conversationId: "conv_1" });

    await listPlatformConversations("agent_1", { apiFetch });
    await createPlatformConversation("agent_1", "hello", { apiFetch });

    expect(apiFetch).toHaveBeenNthCalledWith(1, "/assistant/conversation/list", {
      query: { assistantId: "agent_1", pageNo: 1, pageSize: 20 },
    });
    expect(apiFetch).toHaveBeenNthCalledWith(2, "/assistant/conversation", {
      method: "POST",
      body: { assistantId: "agent_1", prompt: "hello" },
    });
  });

  it("rejects created conversations without an id", async () => {
    const apiFetch = vi.fn().mockResolvedValueOnce({ conversationId: "" });

    await expect(
      createPlatformConversation("agent_1", "hello", { apiFetch }),
    ).rejects.toThrow("创建会话成功但未返回 conversationId");
  });

  it("calls backend detail, delete, and clear endpoints", async () => {
    const apiFetch = vi
      .fn()
      .mockResolvedValueOnce({ list: [] })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);

    await getPlatformConversationDetail("conv_1", { apiFetch });
    await deletePlatformConversation("conv_1", { apiFetch });
    await clearPlatformConversation("conv_1", "detail_1", { apiFetch });

    expect(apiFetch).toHaveBeenNthCalledWith(1, "/assistant/conversation/detail", {
      query: { conversationId: "conv_1", pageNo: 1, pageSize: 20 },
    });
    expect(apiFetch).toHaveBeenNthCalledWith(2, "/assistant/conversation", {
      method: "DELETE",
      body: { conversationId: "conv_1" },
    });
    expect(apiFetch).toHaveBeenNthCalledWith(3, "/assistant/conversation/clear", {
      method: "DELETE",
      body: { conversationId: "conv_1", detailId: "detail_1" },
    });
  });
});
