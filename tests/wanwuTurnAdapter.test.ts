import { describe, expect, it } from "vitest";

import {
  createWanwuTurnAdapter,
  type WanwuClientLike,
} from "../src/api/wanwuTurnAdapter";
import type { AssistantTurnRemoteUpdate } from "../src/chat/assistantTurn";

describe("createWanwuTurnAdapter", () => {
  it("projects raw callbacks into semantic turn updates", async () => {
    const updates: AssistantTurnRemoteUpdate[] = [];
    const client: WanwuClientLike = {
      async sendMessage({ onEvent, onDelta }) {
        onEvent?.({
          code: 0,
          eventType: 6,
          response: "thinking",
          eventData: {
            id: "trace_1",
            name: "智能体思考",
            status: 1,
          },
        });
        onDelta?.("answer", {
          code: 0,
          eventType: 0,
          response: "answer",
        });
      },
    };
    const adapter = createWanwuTurnAdapter(client);

    await adapter.execute({
      agentId: "agent_1",
      prompt: "hello",
      attachments: [],
      signal: new AbortController().signal,
      onUpdate(update) {
        updates.push(update);
      },
    });

    expect(updates).toEqual([
      {
        clearContent: false,
        trace: expect.objectContaining({
          id: "trace_1",
          type: "think",
          status: "running",
        }),
        files: [],
      },
      { delta: "answer" },
    ]);
  });
});
