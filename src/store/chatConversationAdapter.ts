import type { AssistantTurnConversationPort } from "../chat/assistantTurn";
import { useChatStore } from "./useChatStore";

export function createChatConversationAdapter(): AssistantTurnConversationPort {
  return {
    appendMessage(conversationId, message) {
      useChatStore.getState().addMessage(conversationId, message);
    },
    updateMessage(conversationId, messageId, patch) {
      useChatStore.getState().updateMessage(conversationId, messageId, patch);
    },
    removeMessage(conversationId, messageId) {
      useChatStore.getState().removeMessage(conversationId, messageId);
    },
  };
}
