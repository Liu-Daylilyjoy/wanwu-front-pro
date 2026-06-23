import { describe, expect, it, vi } from "vitest";

import {
  createAssistantTurn,
  type AssistantTurnConversationPort,
  type AssistantTurnRemotePort,
} from "../src/chat/assistantTurn";
import type { ChatMessage } from "../src/types";

describe("Assistant Turn", () => {
  it("records one completed turn through its interface", async () => {
    const conversation = createMemoryConversationPort();
    const remote: AssistantTurnRemotePort = {
      async execute({ onUpdate }) {
        onUpdate({ delta: "final answer" });
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    const result = await assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
      attachments: [],
    });

    expect(result).toEqual(
      expect.objectContaining({
        status: "completed",
        message: expect.objectContaining({
          role: "assistant",
          content: "final answer",
          status: "completed",
        }),
      }),
    );
    expect(conversation.messages("conv_1")).toEqual([
      expect.objectContaining({ role: "user", content: "hello" }),
      expect.objectContaining({
        role: "assistant",
        content: "final answer",
        status: "completed",
      }),
    ]);
  });

  it("passes the backend conversation id to the remote adapter", async () => {
    const conversation = createMemoryConversationPort();
    let remoteConversationId = "";
    const remote: AssistantTurnRemotePort = {
      async execute({ conversationId, onUpdate }) {
        remoteConversationId = conversationId;
        onUpdate({ delta: "answer" });
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    await assistantTurn.run({
      conversationId: "conv_backend_1",
      agentId: "agent_1",
      prompt: "hello",
    });

    expect(remoteConversationId).toBe("conv_backend_1");
  });

  it("rejects empty input without writing conversation history", async () => {
    const conversation = createMemoryConversationPort();
    const remote: AssistantTurnRemotePort = {
      async execute() {},
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    const result = await assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "   ",
      attachments: [],
    });

    expect(result).toEqual(
      expect.objectContaining({
        status: "rejected",
        reason: "empty-input",
      }),
    );
    expect(conversation.messages("conv_1")).toEqual([]);
  });

  it("rejects an attachment that is not ready", async () => {
    const conversation = createMemoryConversationPort();
    const remote: AssistantTurnRemotePort = {
      async execute() {},
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    const result = await assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "summarize",
      attachments: [
        {
          fileName: "draft.pdf",
          mimeType: "application/pdf",
          url: "",
          displayUrl: "blob:preview",
          size: 10,
        },
      ],
    });

    expect(result).toEqual(
      expect.objectContaining({
        status: "rejected",
        reason: "attachment-not-ready",
      }),
    );
    expect(conversation.messages("conv_1")).toEqual([]);
  });

  it("rejects more than one ready attachment", async () => {
    const conversation = createMemoryConversationPort();
    const remote: AssistantTurnRemotePort = {
      async execute() {},
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });
    const file = {
      fileName: "draft.pdf",
      mimeType: "application/pdf",
      url: "https://cdn.example.test/draft.pdf",
      displayUrl: "https://cdn.example.test/draft.pdf",
      size: 10,
    };

    const result = await assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "summarize",
      attachments: [file, { ...file, fileName: "second.pdf" }],
    });

    expect(result).toEqual(
      expect.objectContaining({
        status: "rejected",
        reason: "too-many-attachments",
      }),
    );
    expect(conversation.messages("conv_1")).toEqual([]);
  });

  it("aggregates delta, trace, and generated files into one assistant message", async () => {
    const conversation = createMemoryConversationPort();
    const trace = {
      id: "trace_1",
      type: "think" as const,
      label: "thinking",
      content: "working",
      status: "running" as const,
    };
    const generatedFile = {
      fileName: "poster.png",
      mimeType: "image/png",
      url: "https://cdn.example.test/poster.png",
      displayUrl: "https://cdn.example.test/poster.png",
      size: 0,
    };
    const remote: AssistantTurnRemotePort = {
      async execute({ onUpdate }) {
        onUpdate({ delta: "final answer" });
        onUpdate({ trace });
        onUpdate({ files: [generatedFile] });
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    await assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
    });

    expect(conversation.messages("conv_1")[1]).toEqual(
      expect.objectContaining({
        content: "final answer",
        traces: [trace],
        files: [generatedFile],
        status: "completed",
      }),
    );
  });

  it("merges streamed trace fragments without injecting line breaks", async () => {
    const conversation = createMemoryConversationPort();
    const generatedFile = {
      fileName: "poster.png",
      mimeType: "image/png",
      url: "https://cdn.example.test/poster.png",
      displayUrl: "https://cdn.example.test/poster.png",
      size: 0,
    };
    const remote: AssistantTurnRemotePort = {
      async execute({ onUpdate }) {
        onUpdate({
          trace: {
            id: "trace_1",
            type: "think",
            label: "thinking",
            content: "one ",
            status: "running",
          },
          files: [generatedFile],
        });
        onUpdate({
          trace: {
            id: "trace_1",
            type: "think",
            label: "thinking",
            content: "two",
            status: "completed",
          },
          files: [{ ...generatedFile }],
        });
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    await assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
    });

    const assistantMessage = conversation.messages("conv_1")[1];
    expect(assistantMessage.traces).toEqual([
      expect.objectContaining({
        id: "trace_1",
        content: "one two",
        status: "completed",
      }),
    ]);
    expect(assistantMessage.files).toEqual([generatedFile]);
  });

  it("retains a failed assistant message when the remote execution fails", async () => {
    const conversation = createMemoryConversationPort();
    const remote: AssistantTurnRemotePort = {
      async execute() {
        throw new Error("remote failed");
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    const result = await assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
    });

    expect(result).toEqual(
      expect.objectContaining({
        status: "failed",
        error: "remote failed",
      }),
    );
    expect(conversation.messages("conv_1")[1]).toEqual(
      expect.objectContaining({
        role: "assistant",
        content: "remote failed",
        status: "failed",
      }),
    );
  });

  it("keeps partial assistant output when cancelled", async () => {
    const conversation = createMemoryConversationPort();
    let remoteSignal: AbortSignal | undefined;
    let rejectExecution: (error: unknown) => void = () => undefined;
    const remote: AssistantTurnRemotePort = {
      execute({ onUpdate, signal }) {
        remoteSignal = signal;
        onUpdate({ delta: "partial" });
        return new Promise<void>((_resolve, reject) => {
          rejectExecution = reject;
        });
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    const running = assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
    });
    await Promise.resolve();
    assistantTurn.cancel();
    rejectExecution(new DOMException("Aborted", "AbortError"));

    await expect(running).resolves.toEqual(
      expect.objectContaining({ status: "cancelled" }),
    );
    expect(remoteSignal?.aborted).toBe(true);
    expect(conversation.messages("conv_1")[1]).toEqual(
      expect.objectContaining({
        content: "partial",
        status: "cancelled",
      }),
    );
  });

  it("removes an empty assistant placeholder when cancelled", async () => {
    const conversation = createMemoryConversationPort();
    let rejectExecution: (error: unknown) => void = () => undefined;
    const remote: AssistantTurnRemotePort = {
      execute() {
        return new Promise<void>((_resolve, reject) => {
          rejectExecution = reject;
        });
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    const running = assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
    });
    await Promise.resolve();
    assistantTurn.cancel();
    rejectExecution(new DOMException("Aborted", "AbortError"));

    await expect(running).resolves.toEqual(
      expect.objectContaining({ status: "cancelled" }),
    );
    expect(conversation.messages("conv_1")).toEqual([
      expect.objectContaining({ role: "user", content: "hello" }),
    ]);
  });

  it("stays cancelled when the remote resolves after abort", async () => {
    const conversation = createMemoryConversationPort();
    const remote: AssistantTurnRemotePort = {
      execute({ signal }) {
        return new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => resolve(), { once: true });
        });
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });

    const running = assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
    });
    await Promise.resolve();
    assistantTurn.cancel();

    await expect(running).resolves.toEqual(
      expect.objectContaining({ status: "cancelled" }),
    );
    expect(conversation.messages("conv_1")).toHaveLength(1);
  });

  it("marks a response without final output as incomplete without retrying", async () => {
    const conversation = createMemoryConversationPort();
    const execute = vi.fn<AssistantTurnRemotePort["execute"]>(
      async ({ onUpdate }) => {
        onUpdate({
          trace: {
            id: "trace_1",
            type: "think",
            label: "thinking",
            content: "done thinking",
            status: "completed",
          },
        });
      },
    );
    const assistantTurn = createAssistantTurn({
      conversation,
      remote: { execute },
      createId: createSequentialId(),
    });

    const result = await assistantTurn.run({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
    });

    expect(result).toEqual(
      expect.objectContaining({ status: "incomplete" }),
    );
    expect(execute).toHaveBeenCalledTimes(1);
    expect(conversation.messages("conv_1")[1]).toEqual(
      expect.objectContaining({
        status: "incomplete",
        traces: [expect.objectContaining({ id: "trace_1" })],
      }),
    );
  });

  it("rejects a concurrent run without writing a second turn", async () => {
    const conversation = createMemoryConversationPort();
    let resolveFirst: () => void = () => undefined;
    let executions = 0;
    const remote: AssistantTurnRemotePort = {
      execute() {
        executions += 1;
        if (executions > 1) return Promise.resolve();
        return new Promise<void>((resolve) => {
          resolveFirst = resolve;
        });
      },
    };
    const assistantTurn = createAssistantTurn({
      conversation,
      remote,
      createId: createSequentialId(),
    });
    const input = {
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
    };

    const first = assistantTurn.run(input);
    await Promise.resolve();
    const second = await assistantTurn.run(input);

    expect(second).toEqual(
      expect.objectContaining({
        status: "rejected",
        reason: "busy",
      }),
    );
    expect(conversation.messages("conv_1")).toHaveLength(2);

    resolveFirst();
    await first;
  });
});

function createMemoryConversationPort() {
  const conversations = new Map<string, ChatMessage[]>();
  const getMessages = (conversationId: string) => conversations.get(conversationId) || [];

  const port: AssistantTurnConversationPort & {
    messages: (conversationId: string) => ChatMessage[];
  } = {
    appendMessage(conversationId, message) {
      conversations.set(conversationId, [...getMessages(conversationId), message]);
    },
    updateMessage(conversationId, messageId, patch) {
      conversations.set(
        conversationId,
        getMessages(conversationId).map((message) =>
          message.id === messageId ? { ...message, ...patch } : message,
        ),
      );
    },
    removeMessage(conversationId, messageId) {
      conversations.set(
        conversationId,
        getMessages(conversationId).filter((message) => message.id !== messageId),
      );
    },
    messages(conversationId) {
      return getMessages(conversationId);
    },
  };

  return port;
}

function createSequentialId() {
  let next = 0;
  return (prefix = "msg") => `${prefix}_${++next}`;
}
