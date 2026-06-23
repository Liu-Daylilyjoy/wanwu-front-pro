import { type FormEvent, useMemo, useRef, useState } from "react";

import { createWanwuClient, generateId } from "./api/agentApi";
import { createWanwuTurnAdapter } from "./api/wanwuTurnAdapter";
import { createAssistantTurn } from "./chat/assistantTurn";
import { ChatHeader } from "./components/ChatHeader";
import { Composer } from "./components/Composer";
import { CreativeWorkspace } from "./components/CreativeWorkspace";
import { MessageList } from "./components/MessageList";
import { Sidebar } from "./components/Sidebar";
import { AGENTS, CREATIVE_AGENT_ID } from "./config/agents";
import { createChatConversationAdapter } from "./store/chatConversationAdapter";
import { useChatStore } from "./store/useChatStore";
import type { UploadedFile } from "./types";

const wanwuClient = createWanwuClient();
const assistantTurn = createAssistantTurn({
  conversation: createChatConversationAdapter(),
  remote: createWanwuTurnAdapter(wanwuClient),
});

type DialogState = { type: "rename" } | { type: "delete" } | null;

export function App() {
  const {
    conversations,
    currentId,
    activeAgentId,
    createConversation,
    deleteConversation,
    renameConversation,
    selectConversation,
    setActiveAgent,
  } = useChatStore();

  const [input, setInput] = useState("");
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [turnError, setTurnError] = useState("");
  const activeConversationIdRef = useRef("");

  const current = useMemo(
    () => conversations.find((conversation) => conversation.id === currentId) || conversations[0],
    [conversations, currentId],
  );
  const activeAgent = AGENTS.find((agent) => agent.id === activeAgentId) || AGENTS[0];

  function openRenameDialog() {
    if (!current) return;
    setDraftTitle(current.title);
    setDialog({ type: "rename" });
  }

  function openDeleteDialog() {
    if (!current) return;
    setDialog({ type: "delete" });
  }

  function closeDialog() {
    setDialog(null);
    setDraftTitle("");
  }

  function handleDialogSubmit(event: FormEvent) {
    event.preventDefault();
    if (!current || !dialog) return;

    if (dialog.type === "rename") {
      renameConversation(current.id, draftTitle);
    } else {
      if (activeConversationIdRef.current === current.id) {
        assistantTurn.cancel();
      }
      deleteConversation(current.id);
    }

    closeDialog();
  }

  async function handleFileSelect(nextFiles: File[]) {
    setTurnError("");
    for (const file of nextFiles) {
      const pending: UploadedFile = {
        id: generateId("file"),
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        displayUrl: URL.createObjectURL(file),
        url: "",
        status: "上传中",
      };
      setFiles((items) => [...items, pending]);

      try {
        const uploaded = await wanwuClient.uploadFile(file);
        setFiles((items) =>
          items.map((item) =>
            item.id === pending.id
              ? {
                  ...uploaded,
                  id: pending.id,
                  displayUrl: pending.mimeType.startsWith("image/") ? pending.displayUrl : uploaded.displayUrl || pending.displayUrl,
                  status: "已上传",
                }
              : item,
          ),
        );
      } catch (error) {
        setFiles((items) =>
          items.map((item) =>
            item.id === pending.id
              ? {
                  ...item,
                  url: "",
                  error: error instanceof Error ? error.message : "上传失败",
                  status: "上传失败",
                }
              : item,
          ),
        );
      }
    }
  }

  async function handleCreativeFileSelect(nextFiles: File[]) {
    setTurnError("");
    setFiles([]);
    await handleFileSelect(nextFiles.slice(0, 1));
  }

  async function handleSend(promptOverride?: string) {
    if (isStreaming) {
      assistantTurn.cancel();
      return;
    }

    const prompt = (promptOverride ?? input).trim();
    if (!prompt && !files.length) return;

    if (activeAgent.status !== "ready") {
      setTurnError(`「${activeAgent.name}」暂未接入后端能力。`);
      return;
    }

    const conversation =
      current ||
      createConversation(prompt.slice(0, 24) || "新对话", activeAgentId);
    const outgoingFiles = files.map((file) => ({ ...file }));
    const previousInput = input;
    const previousFiles = files;
    const shouldRename = conversation.messages.length === 0 && Boolean(prompt);
    setTurnError("");
    setInput("");
    if (activeAgent.id !== CREATIVE_AGENT_ID) {
      setFiles([]);
    }
    setIsStreaming(true);
    activeConversationIdRef.current = conversation.id;

    try {
      const result = await assistantTurn.run({
        conversationId: conversation.id,
        agentId: activeAgent.id,
        prompt,
        attachments: outgoingFiles,
      });

      if (result.status === "rejected") {
        setTurnError(result.error);
        setInput(previousInput);
        if (activeAgent.id !== CREATIVE_AGENT_ID) {
          setFiles(previousFiles);
        }
        return;
      }

      if (shouldRename) {
        renameConversation(conversation.id, prompt.slice(0, 24));
      }
    } finally {
      setIsStreaming(false);
      if (activeConversationIdRef.current === conversation.id) {
        activeConversationIdRef.current = "";
      }
    }
  }

  return (
    <div className={`app-shell ${isSidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <Sidebar
        conversations={conversations}
        currentId={current?.id || ""}
        isCollapsed={isSidebarCollapsed}
        onCreate={() => createConversation("新对话", activeAgentId)}
        onSelect={selectConversation}
        onToggle={() => setIsSidebarCollapsed((value) => !value)}
      />
      <main className="chat-main">
        <ChatHeader
          agentName={activeAgent.name}
          onRename={openRenameDialog}
          onDelete={openDeleteDialog}
        />
        {activeAgent.id === CREATIVE_AGENT_ID ? (
          <CreativeWorkspace
            activeAgentId={activeAgentId}
            error={turnError}
            files={files}
            isStreaming={isStreaming}
            messages={current?.messages || []}
            onAction={handleSend}
            onAgentChange={(agentId) => {
              setTurnError("");
              setActiveAgent(agentId);
            }}
            onFileSelect={handleCreativeFileSelect}
            onRemoveFile={(file) => {
              setTurnError("");
              setFiles((items) => items.filter((item) => item !== file));
            }}
          />
        ) : (
          <>
            <MessageList
              messages={current?.messages || []}
              onSuggestion={(value) => {
                setTurnError("");
                setInput(value);
              }}
            />
            <Composer
              value={input}
              activeAgentId={activeAgentId}
              error={turnError}
              files={files}
              isStreaming={isStreaming}
              onAgentChange={(agentId) => {
                setTurnError("");
                setActiveAgent(agentId);
              }}
              onChange={(value) => {
                setTurnError("");
                setInput(value);
              }}
              onFileSelect={handleFileSelect}
              onRemoveFile={(file) => {
                setTurnError("");
                setFiles((items) => items.filter((item) => item !== file));
              }}
              onSend={handleSend}
            />
          </>
        )}
      </main>
      {dialog && current && (
        <div className="modal-backdrop" role="presentation" onMouseDown={closeDialog}>
          <div
            className="app-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialogTitle"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <form onSubmit={handleDialogSubmit}>
              <div className="dialog-header">
                <h2 id="dialogTitle">{dialog.type === "rename" ? "重命名对话" : "删除对话"}</h2>
                <button className="dialog-close" type="button" aria-label="关闭" onClick={closeDialog}>
                  ×
                </button>
              </div>
              {dialog.type === "rename" ? (
                <label className="dialog-field">
                  <span>对话名称</span>
                  <input value={draftTitle} onChange={(event) => setDraftTitle(event.target.value)} autoFocus />
                </label>
              ) : (
                <p className="dialog-copy">确认删除「{current.title}」？此操作只会移除当前前端会话记录。</p>
              )}
              <div className="dialog-actions">
                <button className="dialog-button secondary" type="button" onClick={closeDialog}>
                  取消
                </button>
                <button className={`dialog-button ${dialog.type === "delete" ? "danger" : "primary"}`} type="submit">
                  {dialog.type === "rename" ? "保存" : "删除"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
