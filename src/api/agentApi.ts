import { DEFAULT_AGENT_ID } from "../config/agents";
import type {
  AssistantTrace,
  AssistantTraceType,
  ChatMessage,
  TraceStatus,
  UploadedFile,
} from "../types";

export { DEFAULT_AGENT_ID };

export const AGENT_CHAT_API_PATH = "/service/api/openapi/v1/agent/chat";
export const FILE_UPLOAD_API_PATH = "/service/api/openapi/v1/file/upload/direct";

type FetchLike = typeof fetch;

interface BuildStreamRequestInput {
  agentId?: string;
  conversationId?: string;
  prompt: string;
  files?: UploadedFile[];
  clientId?: string;
  basePath?: string;
  stream?: boolean;
}

interface SendMessageInput extends BuildStreamRequestInput {
  signal?: AbortSignal;
  onDelta?: (delta: string, event: unknown) => void;
  onEvent?: (event: unknown) => void;
}

export function generateId(prefix = "msg") {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function buildUserMessage(text = "", files: UploadedFile[] = []): ChatMessage {
  const cleanText = text.trim();
  if (!files.length) {
    return {
      id: generateId(),
      role: "user",
      content: cleanText,
    };
  }

  const content: Extract<ChatMessage["content"], unknown[]> = [];
  if (cleanText) {
    content.push({ type: "text", text: cleanText });
  }

  files.forEach((file) => {
    content.push({
      type: "binary",
      mimeType: file.mimeType || "application/octet-stream",
      url: file.url || file.displayUrl,
      fileName: file.fileName || "upload",
    });
  });

  return {
    id: generateId(),
    role: "user",
    content,
  };
}

export function normalizeUploadedFile(file: UploadedFile) {
  return {
    fileName: file.fileId || file.fileName || "upload",
    fileSize: file.size || 0,
    fileUrl: file.url || "",
  };
}

export function isUploadedFileReady(file: UploadedFile) {
  const url = file.url?.trim();
  return Boolean(url && !file.error && !url.startsWith("blob:") && !url.startsWith("data:"));
}

export function buildStreamRequest({
  agentId = DEFAULT_AGENT_ID,
  conversationId,
  prompt,
  files = [],
  basePath = AGENT_CHAT_API_PATH,
  stream = true,
}: BuildStreamRequestInput) {
  const body: {
    uuid: string;
    conversation_id?: string;
    query: string;
    stream: boolean;
    file_info?: ReturnType<typeof normalizeUploadedFile>[];
  } = {
    uuid: agentId,
    query: prompt.trim(),
    stream,
  };

  if (conversationId) {
    body.conversation_id = conversationId;
  }

  const readyFiles = files.filter(isUploadedFileReady);
  if (readyFiles.length) {
    body.file_info = readyFiles.slice(0, 1).map(normalizeUploadedFile);
  }

  return {
    url: basePath,
    headers: {
      "Content-Type": "application/json",
    },
    body,
  };
}

export function parseSsePayload(payload: unknown) {
  if (!payload) return null;
  if (typeof payload !== "string") return payload;

  const dataLines = payload
    .split(/\r?\n/)
    .map(cleanSseLine)
    .filter((line) => line.startsWith("data:"));

  const data = dataLines
    .map((line) => line.slice("data:".length).trimStart())
    .join("\n")
    .trim();

  if (dataLines.length && !data) return null;
  const raw = data || cleanSseLine(payload).trim();
  if (!raw) return null;
  if (raw === "[DONE]") return null;
  return JSON.parse(raw) as Record<string, unknown>;
}

export function extractAssistantDelta(event: unknown) {
  if (!event || typeof event !== "object") return "";

  const data = event as Record<string, unknown>;
  if (data.code && data.code !== 0) return "";
  if (!isMainAnswerEvent(data)) return "";

  const value = data.response ?? data.delta ?? data.output ?? data.answer ?? data.content;
  return typeof value === "string" ? stripInlineToolCallsFromText(value.replace(/\\n/g, "\n")) : "";
}

export function extractAssistantTrace(event: unknown): AssistantTrace | null {
  if (!event || typeof event !== "object") return null;

  const data = event as Record<string, unknown>;
  if (data.code && data.code !== 0) return null;

  const eventType = getEventType(data);
  if (isMainAnswerEvent(data)) return extractInlineToolCallTrace(data);

  const eventData = isRecord(data.eventData) ? data.eventData : {};
  const type = getTraceType(eventType);
  const order = getNumber(data.order) || getNumber(eventData.order) || undefined;
  const parentId = getString(data.parentId) || getString(eventData.parentId) || undefined;
  const id =
    getString(eventData.id) ||
    getString(data.detailId) ||
    getString(data.id) ||
    `${type}-${parentId || "root"}-${order || "0"}`;
  const fallbackLabel = getTraceLabel(type);
  const label = getString(eventData.name) || getString(data.name) || fallbackLabel;
  const response = stripTraceMetadataFromText(getString(data.response).replace(/\\n/g, "\n"));
  const eventDataText =
    stripTraceMetadataFromText(getString(eventData.response).replace(/\\n/g, "\n")) ||
    stripTraceMetadataFromText(getString(eventData.content).replace(/\\n/g, "\n")) ||
    stripTraceMetadataFromText(getString(eventData.message).replace(/\\n/g, "\n"));
  const detail =
    response ||
    eventDataText ||
    stripTraceMetadataFromText(buildRawTraceDetail(eventData));

  return {
    id,
    type,
    label,
    content: detail,
    status: getTraceStatus(eventData.status ?? data.status),
    order,
    parentId,
  };
}

export function extractWanwuError(event: unknown) {
  if (!event || typeof event !== "object") return "";

  const data = event as Record<string, unknown>;
  if (!("code" in data)) return "";

  const code = Number(data.code);
  if (!Number.isFinite(code) || code === 0) return "";

  const message = data.message ?? data.msg ?? data.errmsg ?? data.error;
  const text = typeof message === "string" ? message : "";
  if (code === 300009 && text.includes("获取URL失败")) {
    return "获取URL失败：请确认文件已上传成功后再发送。";
  }

  return text || `接口返回错误：${code}`;
}

export function extractGeneratedFiles(event: unknown, idPrefix = "generated"): UploadedFile[] {
  const urls = getGeneratedFileUrls(event);

  return urls.map((url, index) => {
    const fileName = getFileNameFromUrl(url) || `generated-${index + 1}`;
    return {
      id: `${idPrefix}_${index}_${sanitizeFileName(fileName)}`,
      fileName,
      mimeType: inferMimeTypeFromUrl(url),
      url,
      displayUrl: url,
      size: 0,
      status: "已生成",
    };
  });
}

export function getOrCreateClientId(storage = globalThis.localStorage) {
  const key = "wanwu-agent-chat-client-id";
  if (!storage) return generateId("client");

  const existing = storage.getItem(key);
  if (existing) return existing;

  const clientId = generateId("client");
  storage.setItem(key, clientId);
  return clientId;
}

export function createWanwuClient({
  fetchImpl = globalThis.fetch,
  baseUrl = import.meta.env.VITE_WANWU_API_BASE_URL || "",
  clientId = getOrCreateClientId(),
}: {
  fetchImpl?: FetchLike;
  baseUrl?: string;
  clientId?: string;
} = {}) {
  if (!fetchImpl) {
    throw new Error("当前环境不支持 fetch，无法调用智能体接口。");
  }

  async function sendMessage(input: SendMessageInput) {
    const request = buildStreamRequest({ ...input, clientId });
    const response = await fetchImpl(`${baseUrl}${request.url}`, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: input.signal,
    });

    if (!response.ok) {
      const detail = await safeReadText(response);
      throw new Error(buildHttpErrorMessage(response.status, detail));
    }

    const contentType = response.headers?.get?.("content-type") || "";
    if (request.body.stream) {
      return readSseStream(response, {
        onDelta: input.onDelta,
        onEvent: input.onEvent,
      });
    }

    if (contentType.includes("application/json")) {
      const event = await response.json();
      input.onEvent?.(event);
      const errorMessage = extractWanwuError(event);
      if (errorMessage) throw new Error(errorMessage);
      const delta = extractAssistantDelta(event);
      if (delta) input.onDelta?.(delta, event);
      return event;
    }

    return readSseStream(response, {
      onDelta: input.onDelta,
      onEvent: input.onEvent,
    });
  }

  async function uploadFile(file: File): Promise<UploadedFile> {
    const formData = new FormData();
    formData.append("files", file);
    formData.append("isExpired", "0");

    const response = await fetchImpl(`${baseUrl}${FILE_UPLOAD_API_PATH}`, {
      method: "POST",
      body: formData,
    });

    const result = await readWanwuJson(response);
    const data = getUploadedFileData(result);
    const fileId = getString(data.fileId) || getString(data.fileName);
    const fileUrl = getString(data.filePath) || getString(data.fileUrl) || getString(data.url) || getString(data.path);
    const fileSize = getNumber(data.fileSize) || file.size;

    if (!fileId) {
      throw new Error("文件上传成功但未返回 fileId，请重试。");
    }

    if (!fileUrl) {
      throw new Error("文件上传成功但未返回可访问 URL，请重试。");
    }

    return {
      fileId,
      fileName: getString(data.fileName) || file.name,
      mimeType: file.type || "application/octet-stream",
      url: fileUrl,
      displayUrl: getString(data.imgUrl) || fileUrl,
      size: fileSize,
      status: "已上传",
    };
  }

  return { sendMessage, uploadFile };
}

export async function readSseStream(
  response: Response,
  {
    onDelta,
    onEvent,
  }: {
    onDelta?: (delta: string, event: unknown) => void;
    onEvent?: (event: unknown) => void;
  } = {},
) {
  const handlers = { onDelta, onEvent };
  const reader = response.body?.getReader?.();
  if (!reader) {
    return readSseFrames(await response.text(), handlers);
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let lastEvent: unknown = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split(/\n\n|\r\n\r\n/);
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      const event = emitSseEvent(parseSsePayload(chunk), handlers);
      if (event) lastEvent = event;
    }
  }

  if (buffer.trim()) {
    const event = emitSseEvent(parseSsePayload(buffer), handlers);
    if (event) lastEvent = event;
  }

  return lastEvent;
}

function cleanSseLine(value: string) {
  let clean = value.trimStart();
  if (clean.charCodeAt(0) === 0xfeff) {
    clean = clean.slice(1).trimStart();
  }
  return clean;
}

function splitSseFrames(text: string) {
  return text.split(/\r?\n\r?\n/).filter((frame) => frame.trim());
}

function readSseFrames(
  text: string,
  handlers: {
    onDelta?: (delta: string, event: unknown) => void;
    onEvent?: (event: unknown) => void;
  },
) {
  let lastEvent: unknown = null;

  for (const frame of splitSseFrames(text)) {
    const event = emitSseEvent(parseSsePayload(frame), handlers);
    if (event) lastEvent = event;
  }

  return lastEvent;
}

function emitSseEvent(
  event: unknown,
  {
    onDelta,
    onEvent,
  }: {
    onDelta?: (delta: string, event: unknown) => void;
    onEvent?: (event: unknown) => void;
  },
) {
  if (!event) return null;

  onEvent?.(event);
  const errorMessage = extractWanwuError(event);
  if (errorMessage) throw new Error(errorMessage);
  const delta = extractAssistantDelta(event);
  if (delta) onDelta?.(delta, event);
  return event;
}

export function buildHttpErrorMessage(status: number, detail: string) {
  if (status === 501 && detail.includes("Unsupported method ('POST')")) {
    return "请求被静态文件服务器拦截了。请使用 npm run dev 启动 Vite 开发服务，让 /service 接口代理到 http://localhost:8081。";
  }

  if (status === 401 || status === 403) {
    return "智能体接口认证失败。请在本地环境变量 WANWU_API_KEY 中配置 API Key 后重启 npm run dev。";
  }

  return detail || `接口请求失败：HTTP ${status}`;
}

async function safeReadText(response: Response) {
  try {
    return await response.text();
  } catch {
    return "";
  }
}

async function readWanwuJson(response: Response) {
  if (!response.ok) {
    const detail = await safeReadText(response);
    throw new Error(buildHttpErrorMessage(response.status, detail));
  }

  const result = await response.json();
  const errorMessage = extractWanwuError(result);
  if (errorMessage) throw new Error(errorMessage);
  return result;
}

function getWanwuData(result: unknown) {
  if (!result || typeof result !== "object") return null;
  const data = (result as Record<string, unknown>).data;
  return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
}

function getUploadedFileData(result: unknown) {
  const data = getWanwuData(result);
  const files = Array.isArray(data?.files) ? data.files : [];
  const firstFile = files[0];
  if (firstFile && typeof firstFile === "object") {
    return firstFile as Record<string, unknown>;
  }

  return data || {};
}

function getGeneratedFileUrls(event: unknown) {
  if (!event || typeof event !== "object") return [];
  const data = event as Record<string, unknown>;
  const containers = [data, isRecord(data.data) ? data.data : null].filter(
    (value): value is Record<string, unknown> => Boolean(value),
  );

  const urls = containers.flatMap((container) => [
    ...collectGeneratedUrls(container.gen_file_url_list),
    ...collectGeneratedUrls(container.genFileUrlList),
    ...collectGeneratedUrls(container.generated_files),
    ...collectGeneratedUrls(container.generatedFiles),
  ]);

  return Array.from(new Set(urls.filter(Boolean)));
}

function collectGeneratedUrls(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => {
      if (typeof item === "string") return item;
      if (!isRecord(item)) return "";
      return (
        getString(item.output_file_url) ||
        getString(item.outputFileUrl) ||
        getString(item.fileUrl) ||
        getString(item.file_url) ||
        getString(item.filePath) ||
        getString(item.url)
      );
    })
    .filter(Boolean);
}

function getFileNameFromUrl(url: string) {
  const cleanPath = url.split(/[?#]/)[0] || "";
  const fileName = cleanPath.split("/").filter(Boolean).pop() || "";

  try {
    return decodeURIComponent(fileName);
  } catch {
    return fileName;
  }
}

function sanitizeFileName(value: string) {
  return value.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "file";
}

function inferMimeTypeFromUrl(url: string) {
  const path = url.split(/[?#]/)[0].toLowerCase();
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".gif")) return "image/gif";
  if (path.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

function isMainAnswerEvent(data: Record<string, unknown>) {
  const eventType = getEventType(data);
  if (eventType === undefined) return true;
  return eventType === 0 || eventType === 20;
}

function getEventType(data: Record<string, unknown>) {
  const value = data.eventType;
  const eventType = typeof value === "number" ? value : Number(value);
  return Number.isFinite(eventType) ? eventType : undefined;
}

function getTraceType(eventType: number | undefined): AssistantTraceType {
  switch (eventType) {
    case 1:
      return "subAgent";
    case 2:
      return "knowledge";
    case 3:
      return "tool";
    case 4:
      return "skill";
    case 6:
      return "think";
    default:
      return "unknown";
  }
}

function getTraceLabel(type: AssistantTraceType) {
  switch (type) {
    case "subAgent":
      return "子智能体";
    case "knowledge":
      return "知识库检索";
    case "tool":
      return "工具调用";
    case "skill":
      return "技能调用";
    case "think":
      return "智能体思考";
    default:
      return "子任务";
  }
}

function getTraceStatus(value: unknown): TraceStatus | undefined {
  if (typeof value === "string") {
    if (value === "running" || value === "进行中") return "running";
    if (value === "completed" || value === "已完成") return "completed";
    if (value === "failed" || value === "失败") return "failed";

    const numeric = Number(value);
    return Number.isFinite(numeric) ? getTraceStatus(numeric) : undefined;
  }

  if (typeof value !== "number") return undefined;
  switch (value) {
    case 1:
      return "running";
    case 2:
    case 3:
      return "completed";
    default:
      return undefined;
  }
}

const BRACKET_TOOL_CALL_PATTERN = /\[TOOL_CALL\]([\s\S]*?)\[\/TOOL_CALL\]/gi;
const MINIMAX_TOOL_CALL_PATTERN =
  /<?minimax:tool_call[^>]*>?\s*([\s\S]*?<\/invoke>)\s*<\/minimax:tool_call>/gi;
const INVOKE_TOOL_CALL_PATTERN = /(<invoke\b[^>]*>[\s\S]*?<\/invoke>)/gi;
const COMPACT_INVOKE_TOOL_CALL_PATTERN = /(<invokename\s*=\s*["'][^"']+["'][^>]*>[\s\S]*?<\/invoke>)/gi;
const XML_TOOL_CALL_PATTERN = /(<tool_call\b[^>]*>[\s\S]*?<\/tool_call>)/gi;

export function hasInlineToolCallText(value: string) {
  return getInlineToolCallMatches(value).length > 0 || hasIncompleteInlineToolCallTail(value);
}

export function stripTraceMetadataFromText(value: string) {
  const clean = value
    .replace(/\\n/g, "\n")
    .replace(/\{[\s\S]*?\}/g, (block) => (isTraceMetadataBlock(block) ? "" : block))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return clean;
}

export function stripInlineToolCallsFromText(value: string) {
  const matches = getInlineToolCallMatches(value);
  if (!matches.length) {
    if (hasIncompleteInlineToolCallTail(value)) return "";

    const clean = stripIncompleteInlineToolCallTail(value)
      .replace(/<\/\s*$/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n");
    if (/^(结果|result)\s*[:：]\s*$/i.test(clean.trim())) return "";
    return clean.trim() ? clean.trim() : "";
  }

  const lastMatch = matches[matches.length - 1];
  let clean = value.slice(lastMatch.index + lastMatch.raw.length);

  clean = stripIncompleteInlineToolCallTail(clean);
  clean = clean.replace(/<\/\s*$/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  if (/^(结果|result)\s*[:：]\s*$/i.test(clean.trim())) return "";
  return clean.trim() ? clean.trim() : "";
}

function extractInlineToolCallTrace(data: Record<string, unknown>): AssistantTrace | null {
  const text = getEventText(data).replace(/\\n/g, "\n");
  const order = getNumber(data.order) || undefined;
  const traces = extractInlineToolCallTracesFromText(text, {
    idPrefix: getString(data.detailId) || getString(data.id) || "tool-inline",
    order,
    parentId: getString(data.parentId) || undefined,
  });

  return traces[0] || null;
}

export function extractInlineToolCallTracesFromText(
  value: string,
  {
    idPrefix = "tool-inline",
    order,
    parentId,
  }: {
    idPrefix?: string;
    order?: number;
    parentId?: string;
  } = {},
): AssistantTrace[] {
  const text = value.replace(/\\n/g, "\n");
  return getInlineToolCallMatches(text).map((match, index) => {
    const toolCall = parseInlineToolCall(match.body);
    const nextOrder = typeof order === "number" ? order + index : undefined;

    return {
      id: `${idPrefix}-${nextOrder ?? index}-${toolCall.toolName}`,
      type: "tool",
      label: `工具 ${toolCall.toolName}`,
      content: match.raw,
      status: getTraceStatus(2),
      order: nextOrder,
      parentId,
    };
  });
}

function getEventText(data: Record<string, unknown>) {
  const value = data.response ?? data.delta ?? data.output ?? data.answer ?? data.content;
  return typeof value === "string" ? value : "";
}

function parseInlineToolCall(value: string) {
  return {
    toolName:
      value.match(/tool\s*=>\s*["']?([^"',}\s]+)["']?/i)?.[1] ||
      value.match(/<invoke\b[^>]*\bname\s*=\s*["']([^"']+)["']/i)?.[1] ||
      value.match(/<invokename\s*=\s*["']([^"']+)["']/i)?.[1] ||
      value.match(/<tool\b[^>]*\bname\s*=\s*["']([^"']+)["']/i)?.[1] ||
      value.match(/\bname\s*=\s*["']([^"']+)["']/i)?.[1] ||
      "unknown_tool",
  };
}

function getInlineToolCallMatches(value: string) {
  const matches = [
    ...collectPatternMatches(value, BRACKET_TOOL_CALL_PATTERN),
    ...collectPatternMatches(value, MINIMAX_TOOL_CALL_PATTERN),
    ...collectPatternMatches(value, INVOKE_TOOL_CALL_PATTERN),
    ...collectPatternMatches(value, COMPACT_INVOKE_TOOL_CALL_PATTERN),
    ...collectPatternMatches(value, XML_TOOL_CALL_PATTERN),
  ].sort((left, right) => left.index - right.index || right.raw.length - left.raw.length);

  const accepted: Array<{ raw: string; body: string; index: number }> = [];
  for (const match of matches) {
    const end = match.index + match.raw.length;
    const overlaps = accepted.some((item) => {
      const itemEnd = item.index + item.raw.length;
      return match.index < itemEnd && end > item.index;
    });

    if (!overlaps) {
      accepted.push(match);
    }
  }

  return accepted;
}

function collectPatternMatches(value: string, pattern: RegExp) {
  const matches: Array<{ raw: string; body: string; index: number }> = [];
  pattern.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value)) !== null) {
    matches.push({
      raw: match[0],
      body: match[1] || "",
      index: match.index,
    });
  }

  return matches;
}

function stripIncompleteInlineToolCallTail(value: string) {
  const start = getIncompleteInlineToolCallTailStart(value);
  return typeof start === "number" ? value.slice(0, start) : value;
}

function hasIncompleteInlineToolCallTail(value: string) {
  return typeof getIncompleteInlineToolCallTailStart(value) === "number";
}

function getIncompleteInlineToolCallTailStart(value: string) {
  const starts = [
    value.search(/\[TOOL_CALL\]/i),
    value.search(/<?minimax:tool_call/i),
    value.search(/<invoke\b/i),
    value.search(/<invokename\s*=/i),
    value.search(/<tool_call\b/i),
  ].filter((index) => index >= 0);

  if (!starts.length) return undefined;

  const start = Math.min(...starts);
  const tail = value.slice(start);
  if (
    /\[\/TOOL_CALL\]/i.test(tail) ||
    /<\/minimax:tool_call>/i.test(tail) ||
    /<\/invoke>/i.test(tail) ||
    /<\/tool_call>/i.test(tail)
  ) {
    return undefined;
  }

  return start;
}

function buildRawTraceDetail(eventData: Record<string, unknown>) {
  const fallback = omitMetaFields(eventData);
  if (Object.keys(fallback).length) {
    return formatTracePayload(fallback);
  }

  return "";
}

function omitMetaFields(value: Record<string, unknown>) {
  const omitted = new Set([
    "id",
    "name",
    "status",
    "order",
    "parentId",
    "detailId",
    "eventType",
    "finish",
    "profile",
    "timeCost",
    "errMessage",
  ]);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !omitted.has(key)));
}

function isTraceMetadataBlock(value: string) {
  try {
    const data: unknown = JSON.parse(value);
    if (!isRecord(data)) return false;

    const metadataKeys = new Set(["profile", "timeCost", "errMessage"]);
    const keys = Object.keys(data);
    return Boolean(keys.length) && keys.every((key) => metadataKeys.has(key));
  } catch {
    return false;
  }
}

function formatTracePayload(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === null) return "null";
  return JSON.stringify(value, null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function getString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function getNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
