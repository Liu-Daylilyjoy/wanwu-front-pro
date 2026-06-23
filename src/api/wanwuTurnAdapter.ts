import {
  extractAssistantDelta,
  extractAssistantTrace,
  extractGeneratedFiles,
  hasInlineToolCallText,
} from "./agentApi";
import {
  streamAssistant as defaultStreamAssistant,
  toPlatformFileInfo,
  type StreamAssistantInput,
  type StreamAssistantOptions,
} from "./platformApi";
import type {
  AssistantTurnRemotePort,
  AssistantTurnRemoteUpdate,
} from "../chat/assistantTurn";

export type StreamAssistantLike = (
  input: StreamAssistantInput,
  options?: StreamAssistantOptions,
) => Promise<unknown>;

export interface PlatformStreamDependencies {
  streamAssistant?: StreamAssistantLike;
}

export function createWanwuTurnAdapter({
  streamAssistant: stream = defaultStreamAssistant,
}: PlatformStreamDependencies = {}): AssistantTurnRemotePort {
  return {
    async execute({
      conversationId,
      agentId,
      prompt,
      attachments,
      signal,
      onUpdate,
    }) {
      await stream(
        {
          assistantId: agentId,
          conversationId,
          prompt,
          fileInfo: toPlatformFileInfo(attachments),
        },
        {
          signal,
          onEvent(event) {
            const delta = extractAssistantDelta(event);
            if (delta) onUpdate({ delta });

            const update: AssistantTurnRemoteUpdate = {
              clearContent: hasInlineToolCallText(readEventText(event)),
              trace: extractAssistantTrace(event) || undefined,
              files: extractGeneratedFiles(event),
            };

            if (update.clearContent || update.trace || update.files?.length) {
              onUpdate(update);
            }
          },
        },
      );
    },
  };
}

function readEventText(event: unknown) {
  if (!event || typeof event !== "object") return "";
  const data = event as Record<string, unknown>;
  const value =
    data.response ?? data.delta ?? data.output ?? data.answer ?? data.content;
  return typeof value === "string" ? value : "";
}
