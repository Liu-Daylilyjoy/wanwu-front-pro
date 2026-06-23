import {
  buildUserMessage,
  generateId,
  isUploadedFileReady,
} from "../api/agentApi";
import type { AssistantTrace, ChatMessage, UploadedFile } from "../types";

export interface AssistantTurnInput {
  conversationId: string;
  agentId: string;
  prompt: string;
  attachments?: UploadedFile[];
}

export type AssistantTurnRejectionReason =
  | "busy"
  | "empty-input"
  | "attachment-not-ready"
  | "too-many-attachments";

export type AssistantTurnResult =
  | {
      status: "rejected";
      reason: AssistantTurnRejectionReason;
      error: string;
    }
  | { status: "cancelled"; message?: ChatMessage }
  | { status: "failed"; error: string; message: ChatMessage }
  | { status: "incomplete" | "completed"; message: ChatMessage };

export interface AssistantTurn {
  run(input: AssistantTurnInput): Promise<AssistantTurnResult>;
  cancel(): void;
}

export interface AssistantTurnRemoteUpdate {
  clearContent?: boolean;
  delta?: string;
  trace?: AssistantTrace;
  files?: UploadedFile[];
}

export interface AssistantTurnRemotePort {
  execute(input: {
    conversationId: string;
    agentId: string;
    prompt: string;
    attachments: UploadedFile[];
    signal: AbortSignal;
    onUpdate: (update: AssistantTurnRemoteUpdate) => void;
  }): Promise<void>;
}

export interface AssistantTurnConversationPort {
  appendMessage(conversationId: string, message: ChatMessage): void;
  updateMessage(
    conversationId: string,
    messageId: string,
    patch: Partial<ChatMessage>,
  ): void;
  removeMessage(conversationId: string, messageId: string): void;
}

export function createAssistantTurn({
  conversation,
  remote,
  createId = generateId,
}: {
  conversation: AssistantTurnConversationPort;
  remote: AssistantTurnRemotePort;
  createId?: (prefix?: string) => string;
}): AssistantTurn {
  let activeController: AbortController | null = null;

  return {
    async run(input: AssistantTurnInput) {
      if (activeController) {
        return {
          status: "rejected" as const,
          reason: "busy" as const,
          error: "已有回答正在生成。",
        };
      }

      const attachments = input.attachments || [];
      const prompt = input.prompt.trim();
      if (!prompt && !attachments.length) {
        return {
          status: "rejected" as const,
          reason: "empty-input" as const,
          error: "请输入消息或添加文件。",
        };
      }
      if (attachments.some((file) => !isUploadedFileReady(file))) {
        return {
          status: "rejected" as const,
          reason: "attachment-not-ready" as const,
          error: "文件尚未上传完成。",
        };
      }
      if (attachments.length > 1) {
        return {
          status: "rejected" as const,
          reason: "too-many-attachments" as const,
          error: "当前一次只能发送一个文件。",
        };
      }

      const userMessage = buildUserMessage(prompt, attachments);
      userMessage.id = createId("msg");
      userMessage.files = attachments.map((file) => ({ ...file }));
      conversation.appendMessage(input.conversationId, userMessage);

      const assistantMessage: ChatMessage = {
        id: createId("msg"),
        role: "assistant",
        content: "",
        status: "pending",
      };
      conversation.appendMessage(input.conversationId, assistantMessage);
      const abortController = new AbortController();
      activeController = abortController;

      try {
        await remote.execute({
          conversationId: input.conversationId,
          agentId: input.agentId,
          prompt,
          attachments,
          signal: abortController.signal,
          onUpdate(update) {
            if (update.clearContent) assistantMessage.content = "";
            if (update.delta) {
              assistantMessage.content =
                typeof assistantMessage.content === "string"
                  ? assistantMessage.content + update.delta
                  : update.delta;
              assistantMessage.status = "streaming";
            }
            if (update.trace) {
              assistantMessage.traces = mergeAssistantTrace(
                assistantMessage.traces || [],
                update.trace,
              );
            }
            if (update.files?.length) {
              assistantMessage.files = mergeMessageFiles(
                assistantMessage.files || [],
                update.files,
              );
            }
            conversation.updateMessage(
              input.conversationId,
              assistantMessage.id,
              { ...assistantMessage },
            );
          },
        });
      } catch (error) {
        if (abortController.signal.aborted) {
          return finishCancelledTurn(
            conversation,
            input.conversationId,
            assistantMessage,
          );
        }

        const errorMessage =
          error instanceof Error ? error.message : "请求失败";
        assistantMessage.content = errorMessage;
        assistantMessage.status = "failed";
        conversation.updateMessage(
          input.conversationId,
          assistantMessage.id,
          { ...assistantMessage },
        );
        return {
          status: "failed" as const,
          error: errorMessage,
          message: { ...assistantMessage },
        };
      } finally {
        if (activeController === abortController) {
          activeController = null;
        }
      }

      if (abortController.signal.aborted) {
        return finishCancelledTurn(
          conversation,
          input.conversationId,
          assistantMessage,
        );
      }

      if (!hasFinalAssistantOutput(assistantMessage)) {
        assistantMessage.status = "incomplete";
        conversation.updateMessage(
          input.conversationId,
          assistantMessage.id,
          { ...assistantMessage },
        );
        return {
          status: "incomplete" as const,
          message: { ...assistantMessage },
        };
      }

      assistantMessage.status = "completed";
      conversation.updateMessage(
        input.conversationId,
        assistantMessage.id,
        { ...assistantMessage },
      );

      return {
        status: "completed" as const,
        message: { ...assistantMessage },
      };
    },
    cancel() {
      activeController?.abort();
    },
  };
}

function finishCancelledTurn(
  conversation: AssistantTurnConversationPort,
  conversationId: string,
  assistantMessage: ChatMessage,
) {
  if (!hasAssistantOutput(assistantMessage)) {
    conversation.removeMessage(conversationId, assistantMessage.id);
    return { status: "cancelled" as const };
  }

  assistantMessage.status = "cancelled";
  conversation.updateMessage(
    conversationId,
    assistantMessage.id,
    { ...assistantMessage },
  );
  return {
    status: "cancelled" as const,
    message: { ...assistantMessage },
  };
}

function mergeAssistantTrace(
  traces: AssistantTrace[],
  next: AssistantTrace,
) {
  const index = traces.findIndex((trace) => trace.id === next.id);
  if (index === -1) {
    return [...traces, next].sort(sortTraceByOrder);
  }

  return traces
    .map((trace, currentIndex) =>
      currentIndex === index
        ? {
            ...trace,
            ...next,
            content: mergeTraceContent(trace.content, next.content),
          }
        : trace,
    )
    .sort(sortTraceByOrder);
}

function mergeMessageFiles(current: UploadedFile[], next: UploadedFile[]) {
  const seen = new Set(current.map(getMessageFileKey));
  const merged = [...current];

  next.forEach((file) => {
    const key = getMessageFileKey(file);
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(file);
  });

  return merged;
}

function mergeTraceContent(current: string, next: string) {
  if (!next) return current;
  if (!current || next.startsWith(current)) return next;
  if (current.endsWith(next)) return current;
  return `${current}${next}`;
}

function getMessageFileKey(file: UploadedFile) {
  return file.url || file.displayUrl || file.fileId || file.id || file.fileName;
}

function sortTraceByOrder(left: AssistantTrace, right: AssistantTrace) {
  return (
    (left.order ?? Number.MAX_SAFE_INTEGER) -
    (right.order ?? Number.MAX_SAFE_INTEGER)
  );
}

function hasAssistantOutput(message: ChatMessage) {
  return Boolean(
    getAssistantText(message).trim() ||
      message.files?.length ||
      message.traces?.length,
  );
}

function hasFinalAssistantOutput(message: ChatMessage) {
  return Boolean(getAssistantText(message).trim() || message.files?.length);
}

function getAssistantText(message: ChatMessage) {
  if (typeof message.content === "string") return message.content;

  return message.content
    .filter(
      (part): part is { type: "text"; text: string } =>
        part.type === "text",
    )
    .map((part) => part.text)
    .join("\n");
}
