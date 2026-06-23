import type { MessageStatus, TraceStatus } from "../types";

const MESSAGE_STATUSES = new Set<MessageStatus>([
  "pending",
  "streaming",
  "completed",
  "incomplete",
  "cancelled",
  "failed",
]);

const TRACE_STATUSES = new Set<TraceStatus>(["running", "completed", "failed"]);

const LEGACY_MESSAGE_STATUS: Record<string, MessageStatus> = {
  "思考中": "pending",
  "生成中": "streaming",
  "补全回答中": "streaming",
  "请求失败": "failed",
  "上传未完成": "failed",
  "文件过多": "failed",
};

const LEGACY_TRACE_STATUS: Record<string, TraceStatus> = {
  "进行中": "running",
  "已完成": "completed",
  "失败": "failed",
};

export function migratePersistedChatState<T>(value: T): T {
  if (!isRecord(value) || !Array.isArray(value.conversations)) return value;

  return {
    ...value,
    conversations: value.conversations.map(migrateConversation),
  } as T;
}

function migrateConversation(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.messages)) return value;

  return {
    ...value,
    messages: value.messages.map(migrateMessage),
  };
}

function migrateMessage(value: unknown) {
  if (!isRecord(value)) return value;

  const traces = Array.isArray(value.traces)
    ? value.traces.map(migrateTrace)
    : value.traces;
  const status = migrateMessageStatus(value.status, value.role);

  return {
    ...value,
    ...(typeof status === "undefined" ? {} : { status }),
    ...(typeof traces === "undefined" ? {} : { traces }),
  };
}

function migrateTrace(value: unknown) {
  if (!isRecord(value)) return value;

  return {
    ...value,
    status: migrateTraceStatus(value.status),
  };
}

function migrateMessageStatus(value: unknown, role: unknown): MessageStatus | undefined {
  if (typeof value === "string") {
    if (MESSAGE_STATUSES.has(value as MessageStatus)) return value as MessageStatus;
    if (LEGACY_MESSAGE_STATUS[value]) return LEGACY_MESSAGE_STATUS[value];
  }

  return role === "assistant" ? "completed" : undefined;
}

function migrateTraceStatus(value: unknown): TraceStatus {
  if (typeof value === "string") {
    if (TRACE_STATUSES.has(value as TraceStatus)) return value as TraceStatus;
    if (LEGACY_TRACE_STATUS[value]) return LEGACY_TRACE_STATUS[value];
  }

  return "completed";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
