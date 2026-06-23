import { create } from "zustand";
import { persist } from "zustand/middleware";

import { generateId } from "../api/agentApi";
import { DEFAULT_AGENT_ID } from "../config/agents";
import type { ChatMessage, Conversation } from "../types";
import { migratePersistedChatState } from "./chatPersistence";

interface ChatState {
  conversations: Conversation[];
  currentId: string;
  activeAgentId: string;
  isLoadingConversations: boolean;
  loadError: string;
  setConversations: (conversations: Conversation[]) => void;
  createDraftConversation: (agentId?: string) => Conversation;
  promoteDraftConversation: (draftId: string, conversation: Conversation) => void;
  setConversationMessages: (conversationId: string, messages: ChatMessage[]) => void;
  clearChatProjection: () => void;
  createConversation: (title?: string, agentId?: string) => Conversation;
  selectConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  deleteConversation: (id: string) => void;
  setActiveAgent: (agentId: string) => void;
  addMessage: (conversationId: string, message: ChatMessage) => void;
  updateMessage: (conversationId: string, messageId: string, patch: Partial<ChatMessage>) => void;
  removeMessage: (conversationId: string, messageId: string) => void;
}

function createConversationDraft(title = "新对话", agentId = DEFAULT_AGENT_ID): Conversation {
  const now = new Date().toISOString();
  return {
    id: generateId("conv"),
    title: title.trim() || "新对话",
    agentId,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      conversations: [],
      currentId: "",
      activeAgentId: DEFAULT_AGENT_ID,
      isLoadingConversations: false,
      loadError: "",
      setConversations: (conversations) => {
        set((state) => {
          const currentStillExists = conversations.some(
            (conversation) => conversation.id === state.currentId,
          );
          const currentId = currentStillExists
            ? state.currentId
            : conversations[0]?.id || "";
          const activeConversation = conversations.find(
            (conversation) => conversation.id === currentId,
          );

          return {
            conversations,
            currentId,
            activeAgentId: activeConversation?.agentId || state.activeAgentId,
            isLoadingConversations: false,
            loadError: "",
          };
        });
      },
      createDraftConversation: (agentId = get().activeAgentId) => {
        const conversation = createConversationDraft("新对话", agentId);
        conversation.isDraft = true;
        set((state) => ({
          conversations: [conversation, ...state.conversations],
          currentId: conversation.id,
          activeAgentId: agentId,
        }));
        return conversation;
      },
      promoteDraftConversation: (draftId, conversation) => {
        set((state) => ({
          conversations: state.conversations.map((item) =>
            item.id === draftId ? { ...conversation, isDraft: false } : item,
          ),
          currentId:
            state.currentId === draftId ? conversation.id : state.currentId,
        }));
      },
      setConversationMessages: (conversationId, messages) => {
        set((state) => ({
          conversations: state.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  messages,
                  isDetailLoaded: true,
                  updatedAt: new Date().toISOString(),
                }
              : conversation,
          ),
        }));
      },
      clearChatProjection: () => {
        set({
          conversations: [],
          currentId: "",
          isLoadingConversations: false,
          loadError: "",
        });
      },
      createConversation: (title = "新对话", agentId = get().activeAgentId) => {
        const conversation = createConversationDraft(title, agentId);
        set((state) => ({
          conversations: [conversation, ...state.conversations],
          currentId: conversation.id,
          activeAgentId: agentId,
        }));
        return conversation;
      },
      selectConversation: (id) => {
        const conversation = get().conversations.find((item) => item.id === id);
        if (!conversation) return;

        set({
          currentId: id,
          activeAgentId: conversation.agentId,
        });
      },
      renameConversation: (id, title) => {
        set((state) => ({
          conversations: state.conversations.map((conversation) =>
            conversation.id === id
              ? {
                  ...conversation,
                  title: title.trim() || conversation.title,
                  updatedAt: new Date().toISOString(),
                }
              : conversation,
          ),
        }));
      },
      deleteConversation: (id) => {
        set((state) => {
          const conversations = state.conversations.filter((conversation) => conversation.id !== id);
          const fallback = conversations[0];

          return {
            conversations,
            currentId: state.currentId === id ? fallback?.id || "" : state.currentId,
            activeAgentId: state.currentId === id ? fallback?.agentId || state.activeAgentId : state.activeAgentId,
          };
        });
      },
      setActiveAgent: (agentId) => {
        set((state) => ({
          activeAgentId: agentId,
          conversations: state.conversations.map((conversation) =>
            conversation.id === state.currentId
              ? { ...conversation, agentId, updatedAt: new Date().toISOString() }
              : conversation,
          ),
        }));
      },
      addMessage: (conversationId, message) => {
        set((state) => ({
          conversations: state.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  messages: [...conversation.messages, message],
                  updatedAt: new Date().toISOString(),
                }
              : conversation,
          ),
        }));
      },
      updateMessage: (conversationId, messageId, patch) => {
        set((state) => ({
          conversations: state.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  messages: conversation.messages.map((message) =>
                    message.id === messageId ? { ...message, ...patch } : message,
                  ),
                  updatedAt: new Date().toISOString(),
                }
              : conversation,
          ),
        }));
      },
      removeMessage: (conversationId, messageId) => {
        set((state) => ({
          conversations: state.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  messages: conversation.messages.filter(
                    (message) => message.id !== messageId,
                  ),
                  updatedAt: new Date().toISOString(),
                }
              : conversation,
          ),
        }));
      },
    }),
    {
      name: "wanwu-agent-chat-store",
      version: 1,
      migrate: (persistedState) => migratePersistedChatState(persistedState) as ChatState,
      partialize: (state) => ({
        currentId: state.currentId,
        activeAgentId: state.activeAgentId,
      }),
      onRehydrateStorage: () => (state) => {
        if (state && !state.conversations.some((item) => item.id === state.currentId)) {
          state.currentId = state.conversations[0]?.id || "";
        }
      },
    },
  ),
);
