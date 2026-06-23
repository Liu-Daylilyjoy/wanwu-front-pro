import type {
  AssistantTrace,
  AssistantTraceType,
  ChatMessage,
  Conversation,
  TraceStatus,
  UploadedFile,
} from "../types";
import { apiFetch as defaultApiFetch } from "./platformApi";

type ApiFetch = typeof defaultApiFetch;

export function mapConversationList(payload: unknown): Conversation[] {
  const list = isRecord(payload) && Array.isArray(payload.list) ? payload.list : [];

  return list
    .map<Conversation>((item) => ({
      id: readString(isRecord(item) ? item.conversationId : ""),
      title: readString(isRecord(item) ? item.title : "") || "New conversation",
      agentId: readString(isRecord(item) ? item.assistantId : ""),
      messages: [],
      createdAt: toIsoTime(isRecord(item) ? item.createdAt : undefined),
      updatedAt: toIsoTime(
        isRecord(item) ? item.updatedAt ?? item.createdAt : undefined,
      ),
      isDetailLoaded: false,
    }))
    .filter((conversation) => Boolean(conversation.id));
}

export function mapConversationDetail(payload: unknown): ChatMessage[] {
  const list = isRecord(payload) && Array.isArray(payload.list) ? payload.list : [];

  return list.flatMap((detail) => {
    const record = isRecord(detail) ? detail : {};
    const id = readString(record.id) || `detail_${readNumber(record.createdAt)}`;
    const userFiles = readArray(record.requestFiles).map(mapFile);
    const assistantFiles = readArray(record.responseFiles).map(mapFile);
    const traces = readArray(record.subConversationList).map(mapTrace);

    return [
      {
        id: `${id}-user`,
        role: "user",
        content: readString(record.prompt),
        files: userFiles,
      },
      {
        id: `${id}-assistant`,
        role: "assistant",
        content: readResponse(record),
        files: assistantFiles,
        traces,
        status: "completed",
      },
    ] satisfies ChatMessage[];
  });
}

export async function listPlatformConversations(
  assistantId: string,
  {
    pageNo = 1,
    pageSize = 20,
    apiFetch = defaultApiFetch,
  }: { pageNo?: number; pageSize?: number; apiFetch?: ApiFetch } = {},
) {
  const data = await apiFetch<unknown>("/assistant/conversation/list", {
    query: { assistantId, pageNo, pageSize },
  });
  return mapConversationList(data);
}

export async function createPlatformConversation(
  assistantId: string,
  title: string,
  { apiFetch = defaultApiFetch }: { apiFetch?: ApiFetch } = {},
) {
  const data = await apiFetch<{ conversationId: string }>("/assistant/conversation", {
    method: "POST",
    body: { assistantId, prompt: title },
  });

  if (!data.conversationId) {
    throw new Error("创建会话成功但未返回 conversationId");
  }

  return data.conversationId;
}

export async function getPlatformConversationDetail(
  conversationId: string,
  {
    pageNo = 1,
    pageSize = 20,
    apiFetch = defaultApiFetch,
  }: { pageNo?: number; pageSize?: number; apiFetch?: ApiFetch } = {},
) {
  const data = await apiFetch<unknown>("/assistant/conversation/detail", {
    query: { conversationId, pageNo, pageSize },
  });
  return mapConversationDetail(data);
}

export function deletePlatformConversation(
  conversationId: string,
  { apiFetch = defaultApiFetch }: { apiFetch?: ApiFetch } = {},
) {
  return apiFetch("/assistant/conversation", {
    method: "DELETE",
    body: { conversationId },
  });
}

export function clearPlatformConversation(
  conversationId: string,
  detailId?: string,
  { apiFetch = defaultApiFetch }: { apiFetch?: ApiFetch } = {},
) {
  return apiFetch("/assistant/conversation/clear", {
    method: "DELETE",
    body: { conversationId, ...(detailId ? { detailId } : {}) },
  });
}

function mapTraceType(eventType: unknown): AssistantTraceType {
  switch (Number(eventType)) {
    case 1:
      return "subAgent";
    case 2:
      return "knowledge";
    case 3:
    case 5:
      return "tool";
    case 4:
      return "skill";
    case 6:
      return "think";
    default:
      return "unknown";
  }
}

function mapTraceStatus(status: unknown): TraceStatus {
  switch (Number(status)) {
    case 1:
    case 2:
      return "running";
    case 4:
      return "failed";
    default:
      return "completed";
  }
}

function mapFile(value: unknown): UploadedFile {
  const file = isRecord(value) ? value : {};
  const url =
    readString(file.fileUrl) ||
    readString(file.url) ||
    readString(file.filePath) ||
    readString(file.output_file_url);
  const fileName =
    readString(file.fileName) ||
    readString(file.file_name) ||
    readFileNameFromUrl(url) ||
    "file";

  return {
    fileName,
    mimeType: readString(file.mimeType) || "application/octet-stream",
    url,
    displayUrl: readString(file.displayUrl) || url,
    size: readNumber(file.fileSize ?? file.size),
    status: readString(file.status),
  };
}

function mapTrace(value: unknown): AssistantTrace {
  const trace = isRecord(value) ? value : {};

  return {
    id: readString(trace.id) || `trace_${readNumber(trace.order)}`,
    type: mapTraceType(trace.eventType),
    label: readString(trace.name) || "Process",
    content: readString(trace.response) || readString(trace.content),
    status: mapTraceStatus(trace.status),
    order: readNumber(trace.order) || undefined,
    parentId: readString(trace.parentId) || undefined,
  };
}

function readResponse(detail: Record<string, unknown>) {
  if (Array.isArray(detail.responseList)) {
    return detail.responseList.map(String).join("");
  }

  return readString(detail.response);
}

function toIsoTime(value: unknown) {
  const timestamp = readNumber(value);
  return new Date(timestamp || Date.now()).toISOString();
}

function readArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readNumber(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function readFileNameFromUrl(url: string) {
  const cleanPath = url.split(/[?#]/)[0];
  return cleanPath.split("/").filter(Boolean).pop() || "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
