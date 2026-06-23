import {
  createWanwuClient,
  extractAssistantTrace,
  extractGeneratedFiles,
  hasInlineToolCallText,
} from "./agentApi";
import type {
  AssistantTurnRemotePort,
  AssistantTurnRemoteUpdate,
} from "../chat/assistantTurn";

export type WanwuClientLike = Pick<
  ReturnType<typeof createWanwuClient>,
  "sendMessage"
>;

export function createWanwuTurnAdapter(
  client: WanwuClientLike = createWanwuClient(),
): AssistantTurnRemotePort {
  return {
    async execute({
      agentId,
      prompt,
      attachments,
      signal,
      onUpdate,
    }) {
      await client.sendMessage({
        agentId,
        prompt,
        files: attachments,
        signal,
        onEvent(event) {
          const update: AssistantTurnRemoteUpdate = {
            clearContent: hasInlineToolCallText(readEventText(event)),
            trace: extractAssistantTrace(event) || undefined,
            files: extractGeneratedFiles(event),
          };

          if (update.clearContent || update.trace || update.files?.length) {
            onUpdate(update);
          }
        },
        onDelta(delta) {
          onUpdate({ delta });
        },
      });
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
