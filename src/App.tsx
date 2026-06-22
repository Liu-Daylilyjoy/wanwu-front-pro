import { type FormEvent, useMemo, useRef, useState } from "react";

import {
  buildUserMessage,
  createWanwuClient,
  extractGeneratedFiles,
  extractAssistantTrace,
  extractInlineToolCallTracesFromText,
  generateId,
  hasInlineToolCallText,
  isUploadedFileReady,
  stripInlineToolCallsFromText,
} from "./api/agentApi";
import { ChatHeader } from "./components/ChatHeader";
import { Composer } from "./components/Composer";
import { CreativeWorkspace } from "./components/CreativeWorkspace";
import { MessageList } from "./components/MessageList";
import { Sidebar } from "./components/Sidebar";
import { AGENTS, CREATIVE_AGENT_ID } from "./config/agents";
import { useChatStore } from "./store/useChatStore";
import type { AssistantTrace, ChatMessage, UploadedFile } from "./types";

const wanwuClient = createWanwuClient();

type DialogState = { type: "rename" } | { type: "delete" } | null;

export function App() {
  const {
    conversations,
    currentId,
    activeAgentId,
    addMessage,
    createConversation,
    deleteConversation,
    renameConversation,
    selectConversation,
    setActiveAgent,
    updateMessage,
  } = useChatStore();

  const [input, setInput] = useState("");
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const abortRef = useRef<AbortController | null>(null);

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
      deleteConversation(current.id);
    }

    closeDialog();
  }

  async function handleFileSelect(nextFiles: File[]) {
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
    setFiles([]);
    await handleFileSelect(nextFiles.slice(0, 1));
  }

  async function handleSend(promptOverride?: string) {
    if (isStreaming) {
      abortRef.current?.abort();
      return;
    }

    const prompt = (promptOverride ?? input).trim();
    if (!prompt && !files.length) return;

    const conversation = current || createConversation(prompt.slice(0, 24) || "新对话", activeAgentId);
    if (files.some((file) => !isUploadedFileReady(file))) {
      addMessage(conversation.id, {
        id: generateId(),
        role: "assistant",
        content: "文件还没有上传成功。请等待上传完成，或移除失败文件后再发送。",
        status: "上传未完成",
      });
      return;
    }

    if (files.filter(isUploadedFileReady).length > 1) {
      addMessage(conversation.id, {
        id: generateId(),
        role: "assistant",
        content: "当前对话接口一次仅支持 1 个文件。请保留一个文件后再发送。",
        status: "文件过多",
      });
      return;
    }

    const outgoingFiles = files.map((file) => ({ ...file }));
    const userMessage = buildUserMessage(prompt, outgoingFiles);
    userMessage.files = outgoingFiles;
    addMessage(conversation.id, userMessage);

    if (conversation.messages.length === 0 && prompt) {
      renameConversation(conversation.id, prompt.slice(0, 24));
    }

    setInput("");
    if (activeAgent.id !== CREATIVE_AGENT_ID) {
      setFiles([]);
    }

    if (activeAgent.status !== "ready") {
      addMessage(conversation.id, {
        id: generateId(),
        role: "assistant",
        content: `「${activeAgent.name}」暂未接入后端能力。`,
        status: "占位",
      });
      return;
    }

    const assistantMessage: ChatMessage = {
      id: generateId(),
      role: "assistant",
      content: "",
      status: "思考中",
    };
    addMessage(conversation.id, assistantMessage);

    const abortController = new AbortController();
    abortRef.current = abortController;
    setIsStreaming(true);

    try {
      await wanwuClient.sendMessage({
        agentId: activeAgent.id,
        prompt,
        files: outgoingFiles,
        signal: abortController.signal,
        onEvent(event) {
          if (hasInlineToolCallText(readAssistantEventText(event))) {
            assistantMessage.content = "";
          }

          const generatedFiles = extractGeneratedFiles(event, `generated-${assistantMessage.id}`);
          if (generatedFiles.length) {
            assistantMessage.files = mergeMessageFiles(assistantMessage.files || [], generatedFiles);
          }

          const trace = extractAssistantTrace(event);
          if (trace) {
            assistantMessage.traces = mergeAssistantTrace(assistantMessage.traces || [], trace);
          }

          if (generatedFiles.length || trace) {
            updateMessage(conversation.id, assistantMessage.id, { ...assistantMessage });
          }
        },
        onDelta(delta) {
          assistantMessage.content += delta;
          assistantMessage.status = "生成中";
          updateMessage(conversation.id, assistantMessage.id, { ...assistantMessage });
        },
      });

      normalizeAssistantInlineToolCalls(assistantMessage);
      if (!hasAssistantOutput(assistantMessage) && !abortController.signal.aborted) {
        assistantMessage.status = "补全回答中";
        updateMessage(conversation.id, assistantMessage.id, { ...assistantMessage });

        await fillFallbackAssistantContent({
          agentId: activeAgent.id,
          prompt,
          files: outgoingFiles,
          message: assistantMessage,
          signal: abortController.signal,
        });
        normalizeAssistantInlineToolCalls(assistantMessage);
      }

      if (!hasAssistantOutput(assistantMessage)) {
        assistantMessage.content = "智能体已完成思考或工具调用，但本次接口没有返回最终回答。请稍后重试，或联系后端检查该智能体的工具执行配置。";
      }
      assistantMessage.status = "";
    } catch (error) {
      assistantMessage.content = error instanceof Error ? error.message : "请求失败";
      assistantMessage.status = "请求失败";
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
      updateMessage(conversation.id, assistantMessage.id, { ...assistantMessage });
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
            files={files}
            isStreaming={isStreaming}
            messages={current?.messages || []}
            onAction={handleSend}
            onAgentChange={setActiveAgent}
            onFileSelect={handleCreativeFileSelect}
            onRemoveFile={(file) => setFiles((items) => items.filter((item) => item !== file))}
          />
        ) : (
          <>
            <MessageList messages={current?.messages || []} onSuggestion={setInput} />
            <Composer
              value={input}
              activeAgentId={activeAgentId}
              files={files}
              isStreaming={isStreaming}
              onAgentChange={setActiveAgent}
              onChange={setInput}
              onFileSelect={handleFileSelect}
              onRemoveFile={(file) => setFiles((items) => items.filter((item) => item !== file))}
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

function mergeAssistantTrace(traces: AssistantTrace[], next: AssistantTrace) {
  const index = traces.findIndex((trace) => trace.id === next.id);
  if (index === -1) {
    return [...traces, next].sort(sortTraceByOrder);
  }

  const merged = traces.map((trace, currentIndex) =>
    currentIndex === index
      ? {
          ...trace,
          id: next.id,
          type: next.type,
          label: next.label || trace.label,
          content: mergeTraceContent(trace.content, next.content),
          status: next.status || trace.status,
          order: next.order ?? trace.order,
          parentId: next.parentId ?? trace.parentId,
        }
      : trace,
  );
  return merged.sort(sortTraceByOrder);
}

function normalizeAssistantInlineToolCalls(message: ChatMessage) {
  if (typeof message.content !== "string") return;

  const inlineTraces = extractInlineToolCallTracesFromText(message.content, {
    idPrefix: `tool-inline-${message.id}`,
  });
  if (inlineTraces.length) {
    message.traces = inlineTraces.reduce(
      (traces, trace) => mergeAssistantTrace(traces, trace),
      message.traces || [],
    );
  }

  message.content = stripInlineToolCallsFromText(message.content);
}

async function fillFallbackAssistantContent({
  agentId,
  prompt,
  files,
  message,
  signal,
}: {
  agentId: string;
  prompt: string;
  files: UploadedFile[];
  message: ChatMessage;
  signal: AbortSignal;
}) {
  let fallbackContent = "";
  let fallbackContainedToolCall = false;

  try {
    await wanwuClient.sendMessage({
      agentId,
      prompt,
      files,
      stream: false,
      signal,
      onDelta(delta) {
        fallbackContent += delta;
      },
      onEvent(event) {
        const generatedFiles = extractGeneratedFiles(event, `generated-${message.id}`);
        if (generatedFiles.length) {
          message.files = mergeMessageFiles(message.files || [], generatedFiles);
        }
        fallbackContainedToolCall ||= hasInlineToolCallText(readAssistantEventText(event));
      },
    });
  } catch {
    return;
  }

  if (fallbackContent.trim() && !fallbackContainedToolCall) {
    message.content = fallbackContent;
  }
}

function readAssistantEventText(event: unknown) {
  if (!event || typeof event !== "object") return "";
  const data = event as Record<string, unknown>;
  const value = data.response ?? data.delta ?? data.output ?? data.answer ?? data.content;
  return typeof value === "string" ? value : "";
}

function getAssistantTextContent(message: ChatMessage) {
  if (typeof message.content === "string") return message.content;

  return message.content
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("\n");
}

function hasAssistantOutput(message: ChatMessage) {
  return getAssistantTextContent(message).trim().length > 0 || Boolean(message.files?.length);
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

function getMessageFileKey(file: UploadedFile) {
  return file.url || file.displayUrl || file.fileId || file.id || file.fileName;
}

function mergeTraceContent(current: string, next: string) {
  if (!next) return current;
  if (!current || next.startsWith(current)) return next;
  if (current.endsWith(next)) return current;
  return `${current}${next}`;
}

function sortTraceByOrder(left: AssistantTrace, right: AssistantTrace) {
  return (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER);
}
