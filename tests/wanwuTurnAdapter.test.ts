import { describe, expect, it, vi } from "vitest";

import { createWanwuTurnAdapter } from "../src/api/wanwuTurnAdapter";
import type { AssistantTurnRemoteUpdate } from "../src/chat/assistantTurn";

describe("createWanwuTurnAdapter", () => {
  it("passes backend conversation id and fileInfo to platform stream", async () => {
    const streamAssistant = vi.fn(async (_request, options) => {
      await options.onEvent?.({ code: 0, eventType: 0, response: "answer" });
    });
    const updates: AssistantTurnRemoteUpdate[] = [];
    const adapter = createWanwuTurnAdapter({ streamAssistant });

    await adapter.execute({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
      attachments: [
        {
          fileName: "draft.pdf",
          mimeType: "application/pdf",
          url: "https://cdn.test/draft.pdf",
          displayUrl: "https://cdn.test/draft.pdf",
          size: 10,
        },
      ],
      signal: new AbortController().signal,
      onUpdate(update) {
        updates.push(update);
      },
    });

    expect(streamAssistant).toHaveBeenCalledWith(
      {
        assistantId: "agent_1",
        conversationId: "conv_1",
        prompt: "hello",
        fileInfo: [
          {
            fileName: "draft.pdf",
            fileSize: 10,
            fileUrl: "https://cdn.test/draft.pdf",
          },
        ],
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(updates).toEqual([{ delta: "answer" }]);
  });
});
