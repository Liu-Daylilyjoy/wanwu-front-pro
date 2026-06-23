import { beforeEach, describe, expect, it } from "vitest";

import { useChatStore } from "../src/store/useChatStore";

describe("useChatStore", () => {
  beforeEach(() => {
    useChatStore.setState({
      conversations: [],
      currentId: "",
      activeAgentId: "2059844409142284288",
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
});
