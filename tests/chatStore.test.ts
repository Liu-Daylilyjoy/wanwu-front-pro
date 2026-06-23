import { beforeEach, describe, expect, it } from "vitest";

import { useChatStore } from "../src/store/useChatStore";

describe("useChatStore", () => {
  beforeEach(() => {
    useChatStore.setState({
      conversations: [],
      currentId: "",
      activeAgentId: "2059844409142284288",
      isLoadingConversations: false,
      loadError: "",
    });
  });

  it("creates, selects, renames, and deletes conversations", () => {
    const first = useChatStore.getState().createConversation("文旅咨询");
    const second = useChatStore.getState().createConversation("图片识别");

    expect(useChatStore.getState().currentId).toBe(second.id);
    expect(useChatStore.getState().conversations).toHaveLength(2);

    useChatStore.getState().selectConversation(first.id);
    useChatStore.getState().renameConversation(first.id, "兵马俑路线");
    expect(useChatStore.getState().conversations.find((item) => item.id === first.id)?.title).toBe("兵马俑路线");

    useChatStore.getState().deleteConversation(first.id);
    expect(useChatStore.getState().conversations).toHaveLength(1);
    expect(useChatStore.getState().currentId).toBe(second.id);
  });

  it("stores messages under the active conversation", () => {
    const conversation = useChatStore.getState().createConversation("新对话");

    useChatStore.getState().addMessage(conversation.id, {
      id: "msg_1",
      role: "user",
      content: "你好",
    });

    expect(useChatStore.getState().conversations[0].messages).toEqual([
      { id: "msg_1", role: "user", content: "你好" },
    ]);
  });

  it("removes only the targeted message", () => {
    const conversation = useChatStore.getState().createConversation("新对话");
    useChatStore.getState().addMessage(conversation.id, {
      id: "msg_1",
      role: "user",
      content: "hello",
    });
    useChatStore.getState().addMessage(conversation.id, {
      id: "msg_2",
      role: "assistant",
      content: "",
      status: "pending",
    });

    useChatStore.getState().removeMessage(conversation.id, "msg_2");

    expect(useChatStore.getState().conversations[0].messages).toEqual([
      { id: "msg_1", role: "user", content: "hello" },
    ]);
  });

  it("sets backend conversations as the current projection", () => {
    useChatStore.getState().setConversations([
      {
        id: "conv_1",
        title: "Trip",
        agentId: "agent_1",
        messages: [],
        createdAt: "2026-06-23T00:00:00.000Z",
        updatedAt: "2026-06-23T00:00:00.000Z",
      },
    ]);

    expect(useChatStore.getState().currentId).toBe("conv_1");
    expect(useChatStore.getState().activeAgentId).toBe("agent_1");
    expect(useChatStore.getState().conversations[0].title).toBe("Trip");
  });

  it("creates a local draft conversation before backend creation", () => {
    const draft = useChatStore.getState().createDraftConversation("agent_1");

    expect(draft.isDraft).toBe(true);
    expect(useChatStore.getState().currentId).toBe(draft.id);
    expect(useChatStore.getState().activeAgentId).toBe("agent_1");
  });

  it("promotes a draft to a backend conversation id", () => {
    const draft = useChatStore.getState().createDraftConversation("agent_1");

    useChatStore.getState().promoteDraftConversation(draft.id, {
      id: "conv_backend_1",
      title: "hello",
      agentId: "agent_1",
      messages: [],
      createdAt: "2026-06-23T00:00:00.000Z",
      updatedAt: "2026-06-23T00:00:00.000Z",
    });

    expect(useChatStore.getState().currentId).toBe("conv_backend_1");
    expect(useChatStore.getState().conversations[0].isDraft).toBe(false);
  });

  it("replaces detail messages and marks a conversation as loaded", () => {
    useChatStore.getState().setConversations([
      {
        id: "conv_1",
        title: "Trip",
        agentId: "agent_1",
        messages: [],
        createdAt: "2026-06-23T00:00:00.000Z",
        updatedAt: "2026-06-23T00:00:00.000Z",
        isDetailLoaded: false,
      },
    ]);

    useChatStore.getState().setConversationMessages("conv_1", [
      { id: "msg_1", role: "user", content: "hello" },
    ]);

    expect(useChatStore.getState().conversations[0]).toEqual(
      expect.objectContaining({
        isDetailLoaded: true,
        messages: [{ id: "msg_1", role: "user", content: "hello" }],
      }),
    );
  });

  it("clears the backend projection on logout", () => {
    useChatStore.getState().setConversations([
      {
        id: "conv_1",
        title: "Trip",
        agentId: "agent_1",
        messages: [],
        createdAt: "2026-06-23T00:00:00.000Z",
        updatedAt: "2026-06-23T00:00:00.000Z",
      },
    ]);

    useChatStore.getState().clearChatProjection();

    expect(useChatStore.getState()).toEqual(
      expect.objectContaining({
        conversations: [],
        currentId: "",
        loadError: "",
      }),
    );
  });
});
