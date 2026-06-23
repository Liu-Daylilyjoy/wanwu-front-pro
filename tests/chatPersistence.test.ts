import { describe, expect, it } from "vitest";

import { migratePersistedChatState } from "../src/store/chatPersistence";

describe("migratePersistedChatState", () => {
  it("maps legacy localized lifecycle labels to typed states", () => {
    const state = migratePersistedChatState({
      conversations: [
        {
          id: "conv_1",
          messages: [
            {
              id: "assistant_1",
              role: "assistant",
              content: "partial",
              status: "生成中",
              traces: [
                {
                  id: "trace_1",
                  type: "think",
                  label: "thinking",
                  content: "",
                  status: "进行中",
                },
              ],
            },
          ],
        },
      ],
    });

    expect(state.conversations[0].messages[0].status).toBe("streaming");
    expect(state.conversations[0].messages[0].traces[0].status).toBe("running");
  });

  it("maps completed and failed legacy lifecycle labels", () => {
    const state = migratePersistedChatState({
      conversations: [
        {
          id: "conv_1",
          messages: [
            {
              id: "assistant_1",
              role: "assistant",
              content: "failed",
              status: "请求失败",
              traces: [
                {
                  id: "trace_1",
                  type: "tool",
                  label: "tool",
                  content: "",
                  status: "已完成",
                },
              ],
            },
          ],
        },
      ],
    });

    expect(state.conversations[0].messages[0].status).toBe("failed");
    expect(state.conversations[0].messages[0].traces[0].status).toBe("completed");
  });

  it("treats unknown legacy trace states as completed", () => {
    const state = migratePersistedChatState({
      conversations: [
        {
          id: "conv_1",
          messages: [
            {
              id: "assistant_1",
              role: "assistant",
              content: "done",
              traces: [
                {
                  id: "trace_1",
                  type: "tool",
                  label: "tool",
                  content: "",
                  status: "legacy",
                },
              ],
            },
          ],
        },
      ],
    });

    expect(state.conversations[0].messages[0].traces[0].status).toBe("completed");
  });

  it("preserves non-object persisted values", () => {
    expect(migratePersistedChatState(null)).toBeNull();
    expect(migratePersistedChatState("legacy")).toBe("legacy");
  });
});
