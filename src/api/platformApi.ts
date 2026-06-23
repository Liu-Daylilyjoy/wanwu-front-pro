import {
  clearAuthState,
  getAuthHeaders,
  setAuthToken,
} from "../auth/authStore";
import type { UploadedFile } from "../types";

export const PLATFORM_API_BASE =
  import.meta.env.VITE_WANWU_PLATFORM_API_BASE_URL || "/user/api/v1";

type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

type QueryValue = string | number | boolean | null | undefined;

export interface PlatformApiOptions {
  baseUrl?: string;
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
}

export interface ApiFetchOptions extends PlatformApiOptions {
  method?: string;
  query?: Record<string, QueryValue | QueryValue[]>;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface PlatformApiErrorOptions {
  httpStatus?: number;
  code?: number;
  data?: unknown;
}

export class PlatformApiError extends Error {
  httpStatus?: number;
  code?: number;
  data?: unknown;

  constructor(message: string, options: PlatformApiErrorOptions = {}) {
    super(message);
    this.name = "PlatformApiError";
    this.httpStatus = options.httpStatus;
    this.code = options.code;
    this.data = options.data;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  {
    baseUrl = PLATFORM_API_BASE,
    fetchImpl = globalThis.fetch,
    method,
    query,
    body,
    headers,
    signal,
  }: ApiFetchOptions = {},
): Promise<T> {
  if (!fetchImpl) {
    throw new PlatformApiError("当前环境不支持 fetch");
  }

  const url = buildPlatformUrl(baseUrl, path, query);
  const hasBody = body !== undefined;
  const response = await fetchImpl(url, {
    method: method || (hasBody ? "POST" : "GET"),
    headers: getAuthHeaders({
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
      ...headers,
    }),
    body: hasBody ? JSON.stringify(body) : undefined,
    signal,
  });

  acceptRefreshedToken(response);
  if (response.status === 401) {
    clearAuthState();
  }

  const payload = await readPlatformJson(response);
  if (!response.ok) {
    throw new PlatformApiError(readMessage(payload, `接口请求失败：HTTP ${response.status}`), {
      httpStatus: response.status,
      code: readCode(payload),
      data: payload,
    });
  }

  const code = readCode(payload);
  if (typeof code === "number" && code !== 0) {
    throw new PlatformApiError(readMessage(payload, `接口返回错误：${code}`), {
      httpStatus: response.status,
      code,
      data: payload,
    });
  }

  return readData<T>(payload);
}

export interface PlatformFileInfo {
  fileName: string;
  fileSize: number;
  fileUrl: string;
}

export function toPlatformFileInfo(files: UploadedFile[] = []): PlatformFileInfo[] {
  return files.map((file) => ({
    fileName: file.fileId || file.fileName || "upload",
    fileSize: file.size || 0,
    fileUrl: file.url || "",
  }));
}

export interface StreamAssistantInput {
  assistantId: string;
  conversationId: string;
  prompt: string;
  fileInfo?: PlatformFileInfo[];
  systemPrompt?: string;
  isCompare?: boolean;
}

export interface StreamAssistantOptions extends PlatformApiOptions {
  onEvent?: (event: Record<string, unknown>) => unknown | Promise<unknown>;
}

export async function streamAssistant(
  input: StreamAssistantInput,
  {
    baseUrl = PLATFORM_API_BASE,
    fetchImpl = globalThis.fetch,
    signal,
    onEvent,
  }: StreamAssistantOptions = {},
) {
  if (!fetchImpl) {
    throw new PlatformApiError("当前环境不支持 fetch");
  }

  const response = await fetchImpl(joinBasePath(baseUrl, "/assistant/stream"), {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      assistantId: input.assistantId,
      conversationId: input.conversationId,
      prompt: input.prompt,
      fileInfo: input.fileInfo || [],
      systemPrompt: input.systemPrompt || "",
      isCompare: input.isCompare || false,
    }),
    signal,
  });

  acceptRefreshedToken(response);
  if (response.status === 401) {
    clearAuthState();
  }

  if (!response.ok) {
    throw new PlatformApiError(await readHttpFailureMessage(response), {
      httpStatus: response.status,
    });
  }

  return readPlatformSse(response, onEvent);
}

function buildPlatformUrl(
  baseUrl: string,
  path: string,
  query?: Record<string, QueryValue | QueryValue[]>,
) {
  const origin = globalThis.location?.origin || "http://localhost";
  const url = new URL(joinBasePath(baseUrl, path), origin);

  Object.entries(query || {}).forEach(([key, value]) => {
    const values = Array.isArray(value) ? value : [value];
    values.forEach((item) => {
      if (item === undefined || item === null || item === "") return;
      url.searchParams.append(key, String(item));
    });
  });

  return url;
}

function joinBasePath(baseUrl: string, path: string) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = path.replace(/^\/+/, "");
  return `${cleanBase}/${cleanPath}`;
}

function acceptRefreshedToken(response: Response) {
  const nextToken = response.headers.get("new-token")?.trim();
  if (nextToken) {
    setAuthToken(nextToken);
  }
}

async function readPlatformJson(response: Response) {
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new PlatformApiError(`响应不是合法 JSON：HTTP ${response.status}`, {
      httpStatus: response.status,
    });
  }
}

async function readHttpFailureMessage(response: Response) {
  const detail = await safeReadText(response);
  return detail || `接口请求失败：HTTP ${response.status}`;
}

async function safeReadText(response: Response) {
  try {
    return await response.text();
  } catch {
    return "";
  }
}

function readData<T>(payload: unknown) {
  if (!isRecord(payload) || !("data" in payload)) return payload as T;
  return payload.data as T;
}

function readCode(payload: unknown) {
  if (!isRecord(payload) || !("code" in payload)) return undefined;

  const code = Number(payload.code);
  return Number.isFinite(code) ? code : undefined;
}

function readMessage(payload: unknown, fallback: string) {
  if (!isRecord(payload)) return fallback;
  const message = payload.msg ?? payload.message ?? payload.errmsg ?? payload.error;
  return typeof message === "string" && message.trim() ? message : fallback;
}

async function readPlatformSse(
  response: Response,
  onEvent?: (event: Record<string, unknown>) => unknown | Promise<unknown>,
) {
  const reader = response.body?.getReader?.();
  if (!reader) {
    return readSseText(await response.text(), onEvent);
  }

  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let lastEvent: Record<string, unknown> | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() || "";

    for (const frame of frames) {
      const event = await emitSseFrame(frame, onEvent);
      if (event) lastEvent = event;
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    const event = await emitSseFrame(buffer, onEvent);
    if (event) lastEvent = event;
  }

  return lastEvent;
}

async function readSseText(
  text: string,
  onEvent?: (event: Record<string, unknown>) => unknown | Promise<unknown>,
) {
  let lastEvent: Record<string, unknown> | null = null;

  for (const frame of text.split(/\r?\n\r?\n/)) {
    const event = await emitSseFrame(frame, onEvent);
    if (event) lastEvent = event;
  }

  return lastEvent;
}

async function emitSseFrame(
  frame: string,
  onEvent?: (event: Record<string, unknown>) => unknown | Promise<unknown>,
) {
  const data = frame
    .split(/\r?\n/)
    .map((line) => line.trimStart())
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trimStart())
    .join("\n")
    .trim();

  if (!data || data === "[DONE]") return null;

  let event: unknown;
  try {
    event = JSON.parse(data);
  } catch {
    throw new PlatformApiError("无法解析 SSE JSON", { data });
  }

  if (!isRecord(event)) {
    throw new PlatformApiError("SSE 事件格式错误", { data: event });
  }

  const code = readCode(event);
  if (typeof code === "number" && code !== 0) {
    throw new PlatformApiError(readMessage(event, `智能体流返回错误：${code}`), {
      code,
      data: event,
    });
  }

  await onEvent?.(event);
  return event;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
