# Platform Agent Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first-phase platform integration: login, org-scoped JWT requests, backend conversations, POST SSE streaming, and backend-backed history.

**Architecture:** Keep `AssistantTurn` as the lifecycle module. Add deep modules for auth storage, platform transport, conversation mapping, and the platform stream adapter so UI components do not know endpoint paths or auth headers. The chat store becomes a frontend projection of backend conversations plus in-flight messages.

**Tech Stack:** React 19, TypeScript, Zustand, Vite, Vitest, Testing Library, `crypto-js`, Wanwu `/user/api/v1`.

---

## File Structure

- Create `src/auth/authTypes.ts`: shared auth types.
- Create `src/auth/wanwuCrypto.ts`: exact `urlEncrypt` implementation copied from `D:/work/week3/wanwu/web/src/utils/crypto.js`.
- Create `src/auth/authStore.ts`: persisted auth state and organization selection.
- Create `src/auth/authApi.ts`: captcha and login calls.
- Create `src/auth/AuthGate.tsx`: login, captcha refresh, and organization selection UI.
- Create `src/api/platformApi.ts`: authenticated JSON fetch and POST SSE stream reader.
- Create `src/api/platformConversationApi.ts`: backend conversation list/create/detail/delete/clear functions and mappers.
- Modify `src/api/wanwuTurnAdapter.ts`: use platform `streamAssistant` instead of the old OpenAPI client.
- Modify `src/chat/assistantTurn.ts`: pass `conversationId` to the remote port.
- Modify `src/store/useChatStore.ts`: replace local persistence as source of truth with backend projection operations.
- Modify `src/App.tsx`: wrap chat shell in `AuthGate`, load conversations after login/org selection, create backend conversations before first send, load detail on selection, logout cleanup.
- Modify `src/components/ChatHeader.tsx`: add logout action.
- Modify `src/components/Sidebar.tsx`: tolerate loading/empty backend history.
- Modify `src/styles.css`: add login/org selection/error/loading styles.
- Modify `vite.config.ts`: proxy `/user/api/v1` to the backend target and remove browser-facing API-key assumptions.
- Modify `package.json` and `package-lock.json`: add `crypto-js` and `@types/crypto-js`.
- Add tests under `tests/` for every new module and integration path.

---

### Task 1: Add Wanwu Crypto Module

**Files:**
- Create: `src/auth/wanwuCrypto.ts`
- Test: `tests/wanwuCrypto.test.ts`
- Modify: `package.json`
- Modify: `package-lock.json`

- [ ] **Step 1: Install dependencies**

Run:

```bash
npm install crypto-js
npm install -D @types/crypto-js
```

Expected: `package.json` and `package-lock.json` include `crypto-js` and `@types/crypto-js`.

- [ ] **Step 2: Write the failing crypto test**

Create `tests/wanwuCrypto.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { urlEncrypt } from "../src/auth/wanwuCrypto";

describe("urlEncrypt", () => {
  it("matches the Wanwu AES-CBC URL encoding protocol", () => {
    expect(urlEncrypt("secret")).toBe("mEZESerjMVB6P2bjNTd2OA%3D%3D");
  });

  it("does not return the plain password", () => {
    expect(urlEncrypt("p@ss word")).not.toContain("p@ss word");
  });
});
```

- [ ] **Step 3: Run the test and verify RED**

Run:

```bash
npm test -- tests/wanwuCrypto.test.ts
```

Expected: FAIL because `../src/auth/wanwuCrypto` does not exist.

- [ ] **Step 4: Implement `wanwuCrypto.ts`**

Create `src/auth/wanwuCrypto.ts`:

```ts
import CryptoJS from "crypto-js/crypto-js";

const DEFAULT_KEY = CryptoJS.enc.Utf8.parse("f5Su3GhNMM1rndyp");
const DEFAULT_IV = CryptoJS.enc.Utf8.parse("sdf4ddfsFD86Vdf2");

export function encrypt(value: string, keyString?: string, ivString?: string) {
  const key = keyString && ivString ? CryptoJS.enc.Utf8.parse(keyString) : DEFAULT_KEY;
  const iv = keyString && ivString ? CryptoJS.enc.Utf8.parse(ivString) : DEFAULT_IV;
  const source = CryptoJS.enc.Utf8.parse(value);

  return CryptoJS.AES.encrypt(source, key, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();
}

export function urlEncode(value: string) {
  return encodeURIComponent(String(value))
    .replace(/!/g, "%21")
    .replace(/'/g, "%27")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/\*/g, "%2A")
    .replace(/%20/g, "+");
}

export function urlEncrypt(value: string) {
  return urlEncode(encrypt(value));
}
```

- [ ] **Step 5: Run test and verify GREEN**

Run:

```bash
npm test -- tests/wanwuCrypto.test.ts
```

Expected: PASS, 2 tests.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/auth/wanwuCrypto.ts tests/wanwuCrypto.test.ts
git commit -m "Add Wanwu password encryption"
```

---

### Task 2: Add Auth Types And Store

**Files:**
- Create: `src/auth/authTypes.ts`
- Create: `src/auth/authStore.ts`
- Test: `tests/authStore.test.ts`

- [ ] **Step 1: Write the failing auth store tests**

Create `tests/authStore.test.ts`:

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AUTH_STORAGE_KEY,
  clearAuthState,
  getAuthSnapshot,
  getAuthHeaders,
  selectOrganization,
  setLoginData,
} from "../src/auth/authStore";

describe("authStore", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("crypto", { randomUUID: () => "client_1" });
    clearAuthState();
  });

  it("persists login data and builds protected headers", () => {
    setLoginData({
      uid: "u1",
      username: "joy",
      nickname: "Joy",
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1", name: "Org One" }],
    });
    selectOrganization("org_1");

    expect(getAuthHeaders()).toEqual({
      Authorization: "Bearer jwt-token",
      "x-org-id": "org_1",
      "x-client-id": "client_1",
      "x-language": "zh",
    });
    expect(JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || "{}")).toEqual(
      expect.objectContaining({
        token: "jwt-token",
        orgId: "org_1",
        clientId: "client_1",
      }),
    );
  });

  it("rejects organization selection outside the login org list", () => {
    setLoginData({
      uid: "u1",
      username: "joy",
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1", name: "Org One" }],
    });

    expect(() => selectOrganization("org_2")).toThrow("当前用户不属于该组织");
  });

  it("clears token and selected organization on logout", () => {
    setLoginData({
      uid: "u1",
      username: "joy",
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1", name: "Org One" }],
    });
    selectOrganization("org_1");

    clearAuthState();

    expect(getAuthSnapshot().token).toBe("");
    expect(getAuthSnapshot().orgId).toBe("");
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
npm test -- tests/authStore.test.ts
```

Expected: FAIL because `src/auth/authStore.ts` does not exist.

- [ ] **Step 3: Implement auth types**

Create `src/auth/authTypes.ts`:

```ts
export interface WanwuOrganization {
  id: string;
  name?: string;
  orgName?: string;
}

export interface WanwuLoginData {
  uid?: string;
  username?: string;
  nickname?: string;
  token: string;
  expiresAt: number;
  expireIn?: string;
  orgs?: WanwuOrganization[];
  orgPermission?: unknown;
  language?: string;
  isUpdatePassword?: boolean;
}

export interface AuthState {
  token: string;
  expiresAt: number;
  orgId: string;
  clientId: string;
  user: WanwuLoginData | null;
}

export interface Captcha {
  key: string;
  imageSrc: string;
}

export interface LoginInput {
  username: string;
  password: string;
  captchaKey: string;
  captchaCode: string;
}
```

- [ ] **Step 4: Implement auth store**

Create `src/auth/authStore.ts`:

```ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { AuthState, WanwuLoginData } from "./authTypes";

export const AUTH_STORAGE_KEY = "wanwu.frontend.auth";

interface AuthActions {
  setLoginData: (loginData: WanwuLoginData) => void;
  selectOrganization: (orgId: string) => void;
  setToken: (token: string) => void;
  clearAuthState: () => void;
}

export type AuthStoreState = AuthState & AuthActions;

function createClientId() {
  return globalThis.crypto?.randomUUID?.() || `client_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const emptyAuthState: AuthState = {
  token: "",
  expiresAt: 0,
  orgId: "",
  clientId: "",
  user: null,
};

export const useAuthStore = create<AuthStoreState>()(
  persist(
    (set, get) => ({
      ...emptyAuthState,
      setLoginData(loginData) {
        set((state) => ({
          token: loginData.token,
          expiresAt: loginData.expiresAt,
          user: loginData,
          clientId: state.clientId || createClientId(),
          orgId: loginData.orgs?.length === 1 ? loginData.orgs[0].id : state.orgId,
        }));
      },
      selectOrganization(orgId) {
        const allowed = get().user?.orgs?.some((org) => org.id === orgId);
        if (!allowed) throw new Error("当前用户不属于该组织");
        set({ orgId });
      },
      setToken(token) {
        set({ token });
      },
      clearAuthState() {
        set({ ...emptyAuthState });
        localStorage.removeItem(AUTH_STORAGE_KEY);
      },
    }),
    {
      name: AUTH_STORAGE_KEY,
      partialize: (state) => ({
        token: state.token,
        expiresAt: state.expiresAt,
        orgId: state.orgId,
        clientId: state.clientId,
        user: state.user,
      }),
    },
  ),
);

export function setLoginData(loginData: WanwuLoginData) {
  useAuthStore.getState().setLoginData(loginData);
}

export function selectOrganization(orgId: string) {
  useAuthStore.getState().selectOrganization(orgId);
}

export function clearAuthState() {
  useAuthStore.getState().clearAuthState();
}

export function setAuthToken(token: string) {
  useAuthStore.getState().setToken(token);
}

export function getAuthSnapshot(): AuthState {
  const { token, expiresAt, orgId, clientId, user } = useAuthStore.getState();
  return { token, expiresAt, orgId, clientId, user };
}

export function getAuthHeaders(extraHeaders: Record<string, string> = {}) {
  const state = useAuthStore.getState();
  if (!state.token) throw new Error("尚未登录");
  if (!state.orgId) throw new Error("尚未选择组织");

  const clientId = state.clientId || createClientId();
  if (!state.clientId) useAuthStore.setState({ clientId });

  return {
    Authorization: `Bearer ${state.token}`,
    "x-org-id": state.orgId,
    "x-client-id": clientId,
    "x-language": "zh",
    ...extraHeaders,
  };
}
```

- [ ] **Step 5: Run test and verify GREEN**

Run:

```bash
npm test -- tests/authStore.test.ts
```

Expected: PASS, 3 tests.

- [ ] **Step 6: Commit**

```bash
git add src/auth/authTypes.ts src/auth/authStore.ts tests/authStore.test.ts
git commit -m "Add platform auth store"
```

---

### Task 3: Add Auth API

**Files:**
- Create: `src/auth/authApi.ts`
- Test: `tests/authApi.test.ts`

- [ ] **Step 1: Write failing auth API tests**

Create `tests/authApi.test.ts`:

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getCaptcha, login } from "../src/auth/authApi";

describe("authApi", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads captcha and prefixes bare base64 with a data URL", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 0, data: { key: "k1", b64: "abc" }, msg: "" }), {
        headers: { "content-type": "application/json" },
      }),
    );

    await expect(getCaptcha({ fetchImpl })).resolves.toEqual({
      key: "k1",
      imageSrc: "data:image/png;base64,abc",
    });
    expect(fetchImpl).toHaveBeenCalledWith("/user/api/v1/base/captcha");
  });

  it("posts encrypted password during login", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 0,
          data: { token: "jwt-token", expiresAt: 1760000000000, orgs: [{ id: "org_1" }] },
        }),
        { headers: { "content-type": "application/json" } },
      ),
    );

    await login({
      username: "joy",
      password: "secret",
      captchaKey: "captcha-key",
      captchaCode: "1234",
    }, { fetchImpl });

    const [, init] = fetchImpl.mock.calls[0];
    expect(fetchImpl.mock.calls[0][0]).toBe("/user/api/v1/base/login");
    expect(JSON.parse(init.body)).toEqual({
      username: "joy",
      password: "mEZESerjMVB6P2bjNTd2OA%3D%3D",
      key: "captcha-key",
      code: "1234",
    });
  });
});
```

- [ ] **Step 2: Run test and verify RED**

Run:

```bash
npm test -- tests/authApi.test.ts
```

Expected: FAIL because `src/auth/authApi.ts` does not exist.

- [ ] **Step 3: Implement auth API**

Create `src/auth/authApi.ts`:

```ts
import type { Captcha, LoginInput, WanwuLoginData } from "./authTypes";
import { setLoginData } from "./authStore";
import { urlEncrypt } from "./wanwuCrypto";

type FetchLike = typeof fetch;

export const PLATFORM_API_BASE = import.meta.env.VITE_WANWU_PLATFORM_API_BASE_URL || "/user/api/v1";

function readMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object") {
    const data = payload as Record<string, unknown>;
    return typeof data.msg === "string" ? data.msg : typeof data.message === "string" ? data.message : fallback;
  }
  return fallback;
}

export async function getCaptcha({ fetchImpl = globalThis.fetch, baseUrl = PLATFORM_API_BASE }: { fetchImpl?: FetchLike; baseUrl?: string } = {}): Promise<Captcha> {
  const response = await fetchImpl(`${baseUrl}/base/captcha`);
  const payload = await response.json();
  if (!response.ok || Number(payload.code) !== 0) {
    throw new Error(readMessage(payload, `获取验证码失败：HTTP ${response.status}`));
  }

  const b64 = String(payload.data?.b64 || "");
  return {
    key: String(payload.data?.key || ""),
    imageSrc: b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`,
  };
}

export async function login(
  input: LoginInput,
  { fetchImpl = globalThis.fetch, baseUrl = PLATFORM_API_BASE }: { fetchImpl?: FetchLike; baseUrl?: string } = {},
): Promise<WanwuLoginData> {
  const response = await fetchImpl(`${baseUrl}/base/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: input.username,
      password: urlEncrypt(input.password),
      key: input.captchaKey,
      code: input.captchaCode,
    }),
  });
  const payload = await response.json();
  if (!response.ok || Number(payload.code) !== 0) {
    throw new Error(readMessage(payload, `登录失败：HTTP ${response.status}`));
  }

  setLoginData(payload.data);
  return payload.data;
}
```

- [ ] **Step 4: Run test and verify GREEN**

Run:

```bash
npm test -- tests/authApi.test.ts tests/authStore.test.ts tests/wanwuCrypto.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/auth/authApi.ts tests/authApi.test.ts
git commit -m "Add platform login API"
```

---

### Task 4: Add Platform API Transport

**Files:**
- Create: `src/api/platformApi.ts`
- Test: `tests/platformApi.test.ts`

- [ ] **Step 1: Write failing transport tests**

Create `tests/platformApi.test.ts`:

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearAuthState, selectOrganization, setLoginData } from "../src/auth/authStore";
import { PlatformApiError, apiFetch, streamAssistant } from "../src/api/platformApi";

describe("platformApi", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("crypto", { randomUUID: () => "client_1" });
    clearAuthState();
    setLoginData({
      uid: "u1",
      username: "joy",
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1" }],
    });
    selectOrganization("org_1");
  });

  it("sends protected JSON requests and accepts refreshed tokens", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 0, data: { ok: true } }), {
        headers: { "content-type": "application/json", "new-token": "jwt-token-2" },
      }),
    );

    await expect(apiFetch("/assistant/conversation/list", { query: { assistantId: "agent_1" }, fetchImpl })).resolves.toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0];

    expect(String(url)).toBe("http://localhost/user/api/v1/assistant/conversation/list?assistantId=agent_1");
    expect(init.headers).toEqual(expect.objectContaining({
      Authorization: "Bearer jwt-token",
      "x-org-id": "org_1",
      "x-client-id": "client_1",
    }));
  });

  it("throws PlatformApiError when payload code is non-zero", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 40001, msg: "bad request", data: { field: "assistantId" } }), {
        headers: { "content-type": "application/json" },
      }),
    );

    await expect(apiFetch("/bad", { fetchImpl })).rejects.toEqual(
      expect.objectContaining({
        name: "PlatformApiError",
        message: "bad request",
        code: 40001,
      }),
    );
  });

  it("parses POST SSE frames across network chunks", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data:{"code":0,"eventType":0,"response":"hel"'));
        controller.enqueue(encoder.encode('}\n\ndata:{"code":0,"eventType":0,"response":"lo"}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    const fetchImpl = vi.fn().mockResolvedValue(new Response(stream, { headers: { "content-type": "text/event-stream" } }));
    const events: unknown[] = [];

    await streamAssistant(
      { assistantId: "agent_1", conversationId: "conv_1", prompt: "hello", fileInfo: [] },
      { fetchImpl, onEvent: (event) => events.push(event) },
    );

    expect(events).toEqual([
      expect.objectContaining({ response: "hel" }),
      expect.objectContaining({ response: "lo" }),
    ]);
    expect(fetchImpl.mock.calls[0][1].body).toBe(JSON.stringify({
      assistantId: "agent_1",
      conversationId: "conv_1",
      prompt: "hello",
      fileInfo: [],
      systemPrompt: "",
      isCompare: false,
    }));
  });
});
```

- [ ] **Step 2: Run test and verify RED**

Run:

```bash
npm test -- tests/platformApi.test.ts
```

Expected: FAIL because `src/api/platformApi.ts` does not exist.

- [ ] **Step 3: Implement transport**

Create `src/api/platformApi.ts` with these exports:

```ts
import { clearAuthState, getAuthHeaders, setAuthToken } from "../auth/authStore";
import type { UploadedFile } from "../types";

type FetchLike = typeof fetch;

export const PLATFORM_API_BASE = import.meta.env.VITE_WANWU_PLATFORM_API_BASE_URL || "/user/api/v1";

export class PlatformApiError extends Error {
  httpStatus: number;
  code: number | null;
  data: unknown;

  constructor(message: string, { httpStatus = 0, code = null, data = null }: { httpStatus?: number; code?: number | null; data?: unknown } = {}) {
    super(message);
    this.name = "PlatformApiError";
    this.httpStatus = httpStatus;
    this.code = code;
    this.data = data;
  }
}

interface JsonOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
  baseUrl?: string;
}

export interface StreamAssistantRequest {
  assistantId: string;
  conversationId: string;
  prompt: string;
  fileInfo?: Array<{ fileName: string; fileSize: number; fileUrl: string }>;
  systemPrompt?: string;
  isCompare?: boolean;
}

interface StreamOptions {
  onEvent?: (event: unknown) => void | Promise<void>;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
  baseUrl?: string;
}

function makeUrl(baseUrl: string, path: string, query?: Record<string, unknown>) {
  const url = new URL(`${baseUrl}${path}`, window.location.origin);
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  });
  return url;
}

export function acceptRefreshedToken(response: Response) {
  const token = response.headers.get("new-token");
  if (token) setAuthToken(token);
}

function readPayloadMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object") {
    const data = payload as Record<string, unknown>;
    return typeof data.msg === "string" ? data.msg : typeof data.message === "string" ? data.message : fallback;
  }
  return fallback;
}

export async function apiFetch<T>(path: string, {
  method = "GET",
  query,
  body,
  headers = {},
  signal,
  fetchImpl = globalThis.fetch,
  baseUrl = PLATFORM_API_BASE,
}: JsonOptions = {}): Promise<T> {
  const response = await fetchImpl(makeUrl(baseUrl, path, query), {
    method,
    signal,
    headers: getAuthHeaders({
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  acceptRefreshedToken(response);

  let payload: any;
  try {
    payload = await response.json();
  } catch {
    throw new PlatformApiError(`响应不是合法 JSON：HTTP ${response.status}`, { httpStatus: response.status });
  }

  if (response.status === 401) clearAuthState();
  if (!response.ok) {
    throw new PlatformApiError(readPayloadMessage(payload, `HTTP ${response.status}`), {
      httpStatus: response.status,
      code: Number.isFinite(Number(payload.code)) ? Number(payload.code) : null,
      data: payload.data,
    });
  }
  if (Number(payload.code) !== 0) {
    throw new PlatformApiError(readPayloadMessage(payload, "平台接口调用失败"), {
      httpStatus: response.status,
      code: Number(payload.code),
      data: payload.data,
    });
  }
  return payload.data as T;
}

export function toPlatformFileInfo(files: UploadedFile[] = []) {
  return files.map((file) => ({
    fileName: file.fileId || file.fileName || "upload",
    fileSize: file.size || 0,
    fileUrl: file.url || "",
  }));
}

export async function streamAssistant(
  request: StreamAssistantRequest,
  {
    onEvent,
    signal,
    fetchImpl = globalThis.fetch,
    baseUrl = PLATFORM_API_BASE,
  }: StreamOptions = {},
) {
  const response = await fetchImpl(`${baseUrl}/assistant/stream`, {
    method: "POST",
    signal,
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      assistantId: request.assistantId,
      conversationId: request.conversationId,
      prompt: request.prompt,
      fileInfo: request.fileInfo || [],
      systemPrompt: request.systemPrompt || "",
      isCompare: request.isCompare || false,
    }),
  });
  acceptRefreshedToken(response);

  if (response.status === 401) clearAuthState();
  if (!response.ok) {
    const text = await response.text();
    throw new PlatformApiError(text || `SSE 请求失败：HTTP ${response.status}`, { httpStatus: response.status });
  }
  if (!response.body) throw new PlatformApiError("当前浏览器不支持流式响应");

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let ended = false;

  async function processFrame(frame: string) {
    const dataText = frame
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n")
      .trim();
    if (!dataText) return;
    if (dataText === "[DONE]") {
      ended = true;
      return;
    }

    let event: any;
    try {
      event = JSON.parse(dataText);
    } catch {
      throw new PlatformApiError("无法解析 SSE JSON", { data: dataText });
    }
    if (Number(event.code) !== 0) {
      throw new PlatformApiError(event.message || event.msg || "智能体流返回错误", {
        code: Number(event.code),
        data: event,
      });
    }
    await onEvent?.(event);
  }

  try {
    while (!ended) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      while (true) {
        const boundary = /\r?\n\r?\n/.exec(buffer);
        if (!boundary) break;
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        await processFrame(frame);
        if (ended) break;
      }
    }
    buffer += decoder.decode();
    if (!ended && buffer.trim()) await processFrame(buffer);
  } finally {
    reader.releaseLock();
  }
}
```

- [ ] **Step 4: Run test and verify GREEN**

Run:

```bash
npm test -- tests/platformApi.test.ts tests/authStore.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/api/platformApi.ts tests/platformApi.test.ts
git commit -m "Add authenticated platform transport"
```

---

### Task 5: Add Platform Conversation API And Mappers

**Files:**
- Create: `src/api/platformConversationApi.ts`
- Test: `tests/platformConversationApi.test.ts`
- Modify: `src/types.ts`

- [ ] **Step 1: Write failing conversation API tests**

Create `tests/platformConversationApi.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";

import {
  mapConversationDetail,
  mapConversationList,
  createPlatformConversation,
  listPlatformConversations,
} from "../src/api/platformConversationApi";

describe("platformConversationApi", () => {
  it("maps backend conversation list into frontend conversations", () => {
    expect(
      mapConversationList({
        total: 1,
        list: [{ conversationId: "conv_1", assistantId: "agent_1", title: "Trip", createdAt: 1760000000000 }],
      }),
    ).toEqual([
      expect.objectContaining({
        id: "conv_1",
        agentId: "agent_1",
        title: "Trip",
        messages: [],
        createdAt: "2025-10-09T08:53:20.000Z",
      }),
    ]);
  });

  it("maps backend detail into user and assistant messages", () => {
    expect(
      mapConversationDetail({
        list: [
          {
            id: "detail_1",
            prompt: "hello",
            responseList: ["hi", " there"],
            responseFiles: [{ fileName: "poster.png", fileUrl: "https://cdn.test/poster.png" }],
            subConversationList: [{ id: "trace_1", eventType: 6, name: "thinking", response: "work", status: 3 }],
          },
        ],
      }),
    ).toEqual([
      expect.objectContaining({ id: "detail_1-user", role: "user", content: "hello" }),
      expect.objectContaining({
        id: "detail_1-assistant",
        role: "assistant",
        content: "hi there",
        status: "completed",
        files: [expect.objectContaining({ fileName: "poster.png", url: "https://cdn.test/poster.png" })],
        traces: [expect.objectContaining({ id: "trace_1", type: "think", status: "completed" })],
      }),
    ]);
  });

  it("calls backend list and create endpoints", async () => {
    const apiFetch = vi.fn()
      .mockResolvedValueOnce({ total: 0, list: [] })
      .mockResolvedValueOnce({ conversationId: "conv_1" });

    await listPlatformConversations("agent_1", { apiFetch });
    await createPlatformConversation("agent_1", "hello", { apiFetch });

    expect(apiFetch).toHaveBeenNthCalledWith(1, "/assistant/conversation/list", { query: { assistantId: "agent_1", pageNo: 1, pageSize: 20 } });
    expect(apiFetch).toHaveBeenNthCalledWith(2, "/assistant/conversation", {
      method: "POST",
      body: { assistantId: "agent_1", prompt: "hello" },
    });
  });
});
```

- [ ] **Step 2: Run test and verify RED**

Run:

```bash
npm test -- tests/platformConversationApi.test.ts
```

Expected: FAIL because `src/api/platformConversationApi.ts` does not exist.

- [ ] **Step 3: Extend `Conversation` type**

Modify `src/types.ts`:

```ts
export interface Conversation {
  id: string;
  title: string;
  agentId: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
  isDraft?: boolean;
  isDetailLoaded?: boolean;
}
```

- [ ] **Step 4: Implement conversation API**

Create `src/api/platformConversationApi.ts`:

```ts
import type { AssistantTrace, AssistantTraceType, ChatMessage, Conversation, TraceStatus, UploadedFile } from "../types";
import { apiFetch as defaultApiFetch } from "./platformApi";

type ApiFetch = typeof defaultApiFetch;

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readNumber(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function toIsoTime(value: unknown) {
  const number = readNumber(value);
  return new Date(number || Date.now()).toISOString();
}

export function mapConversationList(payload: any): Conversation[] {
  return (Array.isArray(payload?.list) ? payload.list : []).map((item: any) => ({
    id: readString(item.conversationId),
    title: readString(item.title) || "New conversation",
    agentId: readString(item.assistantId),
    messages: [],
    createdAt: toIsoTime(item.createdAt),
    updatedAt: toIsoTime(item.updatedAt ?? item.createdAt),
    isDetailLoaded: false,
  })).filter((conversation: Conversation) => conversation.id);
}

function mapTraceType(eventType: unknown): AssistantTraceType {
  switch (Number(eventType)) {
    case 1: return "subAgent";
    case 2: return "knowledge";
    case 3:
    case 5: return "tool";
    case 4: return "skill";
    case 6: return "think";
    default: return "unknown";
  }
}

function mapTraceStatus(status: unknown): TraceStatus {
  switch (Number(status)) {
    case 1:
    case 2: return "running";
    case 4: return "failed";
    default: return "completed";
  }
}

function mapFile(file: any): UploadedFile {
  const url = readString(file?.fileUrl) || readString(file?.url) || readString(file?.filePath) || readString(file?.output_file_url);
  const fileName = readString(file?.fileName) || readString(file?.file_name) || url.split("/").pop() || "file";
  return {
    fileName,
    mimeType: readString(file?.mimeType) || "application/octet-stream",
    url,
    displayUrl: readString(file?.displayUrl) || url,
    size: readNumber(file?.fileSize ?? file?.size),
    status: readString(file?.status),
  };
}

function mapTrace(trace: any): AssistantTrace {
  return {
    id: readString(trace?.id) || `trace_${readNumber(trace?.order)}`,
    type: mapTraceType(trace?.eventType),
    label: readString(trace?.name) || "Process",
    content: readString(trace?.response) || readString(trace?.content) || "",
    status: mapTraceStatus(trace?.status),
    order: readNumber(trace?.order) || undefined,
    parentId: readString(trace?.parentId) || undefined,
  };
}

function readResponse(detail: any) {
  if (Array.isArray(detail?.responseList)) return detail.responseList.map(String).join("");
  return readString(detail?.response);
}

export function mapConversationDetail(payload: any): ChatMessage[] {
  return (Array.isArray(payload?.list) ? payload.list : []).flatMap((detail: any) => {
    const id = readString(detail?.id) || `detail_${readNumber(detail?.createdAt)}`;
    const userFiles = (Array.isArray(detail?.requestFiles) ? detail.requestFiles : []).map(mapFile);
    const assistantFiles = (Array.isArray(detail?.responseFiles) ? detail.responseFiles : []).map(mapFile);
    const traces = (Array.isArray(detail?.subConversationList) ? detail.subConversationList : []).map(mapTrace);

    return [
      {
        id: `${id}-user`,
        role: "user",
        content: readString(detail?.prompt),
        files: userFiles,
      },
      {
        id: `${id}-assistant`,
        role: "assistant",
        content: readResponse(detail),
        files: assistantFiles,
        traces,
        status: "completed",
      },
    ] as ChatMessage[];
  });
}

export async function listPlatformConversations(
  assistantId: string,
  { pageNo = 1, pageSize = 20, apiFetch = defaultApiFetch }: { pageNo?: number; pageSize?: number; apiFetch?: ApiFetch } = {},
) {
  const data = await apiFetch<any>("/assistant/conversation/list", { query: { assistantId, pageNo, pageSize } });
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
  return data.conversationId;
}

export async function getPlatformConversationDetail(
  conversationId: string,
  { pageNo = 1, pageSize = 20, apiFetch = defaultApiFetch }: { pageNo?: number; pageSize?: number; apiFetch?: ApiFetch } = {},
) {
  const data = await apiFetch<any>("/assistant/conversation/detail", { query: { conversationId, pageNo, pageSize } });
  return mapConversationDetail(data);
}

export function deletePlatformConversation(conversationId: string, { apiFetch = defaultApiFetch }: { apiFetch?: ApiFetch } = {}) {
  return apiFetch("/assistant/conversation", { method: "DELETE", body: { conversationId } });
}

export function clearPlatformConversation(conversationId: string, detailId?: string, { apiFetch = defaultApiFetch }: { apiFetch?: ApiFetch } = {}) {
  return apiFetch("/assistant/conversation/clear", {
    method: "DELETE",
    body: { conversationId, ...(detailId ? { detailId } : {}) },
  });
}
```

- [ ] **Step 5: Run test and verify GREEN**

Run:

```bash
npm test -- tests/platformConversationApi.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/api/platformConversationApi.ts src/types.ts tests/platformConversationApi.test.ts
git commit -m "Add platform conversation mapping"
```

---

### Task 6: Switch Turn Adapter To Platform Stream

**Files:**
- Modify: `src/chat/assistantTurn.ts`
- Modify: `src/api/wanwuTurnAdapter.ts`
- Test: `tests/assistantTurn.test.ts`
- Test: `tests/wanwuTurnAdapter.test.ts`

- [ ] **Step 1: Write failing adapter test for conversation id and fileInfo**

Modify `tests/wanwuTurnAdapter.test.ts` to use a platform stream dependency:

```ts
import { describe, expect, it, vi } from "vitest";

import { createWanwuTurnAdapter } from "../src/api/wanwuTurnAdapter";
import type { AssistantTurnRemoteUpdate } from "../src/chat/assistantTurn";

describe("createWanwuTurnAdapter", () => {
  it("passes backend conversation id and fileInfo to platform stream", async () => {
    const streamAssistant = vi.fn(async (_request, options) => {
      await options.onEvent?.({ code: 0, eventType: 0, response: "answer" });
    });
    const updates: AssistantTurnRemoteUpdate[] = [];
    const adapter = createWanwuTurnAdapter({ streamAssistant });

    await adapter.execute({
      conversationId: "conv_1",
      agentId: "agent_1",
      prompt: "hello",
      attachments: [{
        fileName: "draft.pdf",
        mimeType: "application/pdf",
        url: "https://cdn.test/draft.pdf",
        displayUrl: "https://cdn.test/draft.pdf",
        size: 10,
      }],
      signal: new AbortController().signal,
      onUpdate(update) {
        updates.push(update);
      },
    });

    expect(streamAssistant).toHaveBeenCalledWith(
      {
        assistantId: "agent_1",
        conversationId: "conv_1",
        prompt: "hello",
        fileInfo: [{ fileName: "draft.pdf", fileSize: 10, fileUrl: "https://cdn.test/draft.pdf" }],
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(updates).toEqual([{ delta: "answer" }]);
  });
});
```

- [ ] **Step 2: Add `conversationId` to remote port tests**

Update every `remote.execute` expectation or invocation in `tests/assistantTurn.test.ts` only where TypeScript requires it. Add this focused test:

```ts
it("passes the backend conversation id to the remote adapter", async () => {
  const conversation = createMemoryConversationPort();
  let remoteConversationId = "";
  const remote: AssistantTurnRemotePort = {
    async execute({ conversationId, onUpdate }) {
      remoteConversationId = conversationId;
      onUpdate({ delta: "answer" });
    },
  };
  const assistantTurn = createAssistantTurn({
    conversation,
    remote,
    createId: createSequentialId(),
  });

  await assistantTurn.run({
    conversationId: "conv_backend_1",
    agentId: "agent_1",
    prompt: "hello",
  });

  expect(remoteConversationId).toBe("conv_backend_1");
});
```

- [ ] **Step 3: Run tests and verify RED**

Run:

```bash
npm test -- tests/wanwuTurnAdapter.test.ts tests/assistantTurn.test.ts
```

Expected: FAIL because `AssistantTurnRemotePort.execute` does not accept `conversationId` and `createWanwuTurnAdapter` still depends on the old client.

- [ ] **Step 4: Modify `AssistantTurnRemotePort`**

In `src/chat/assistantTurn.ts`, change the remote input type and call:

```ts
export interface AssistantTurnRemotePort {
  execute(input: {
    conversationId: string;
    agentId: string;
    prompt: string;
    attachments: UploadedFile[];
    signal: AbortSignal;
    onUpdate: (update: AssistantTurnRemoteUpdate) => void;
  }): Promise<void>;
}
```

Inside `remote.execute({ ... })`, include:

```ts
conversationId: input.conversationId,
```

- [ ] **Step 5: Replace `createWanwuTurnAdapter` dependency**

Modify `src/api/wanwuTurnAdapter.ts`:

```ts
import {
  extractAssistantTrace,
  extractGeneratedFiles,
  hasInlineToolCallText,
  extractAssistantDelta,
} from "./agentApi";
import { streamAssistant, toPlatformFileInfo } from "./platformApi";
import type { AssistantTurnRemotePort, AssistantTurnRemoteUpdate } from "../chat/assistantTurn";

export interface PlatformStreamDependencies {
  streamAssistant?: typeof streamAssistant;
}

export function createWanwuTurnAdapter({
  streamAssistant: stream = streamAssistant,
}: PlatformStreamDependencies = {}): AssistantTurnRemotePort {
  return {
    async execute({ conversationId, agentId, prompt, attachments, signal, onUpdate }) {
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
            if (update.clearContent || update.trace || update.files?.length) onUpdate(update);
          },
        },
      );
    },
  };
}

function readEventText(event: unknown) {
  if (!event || typeof event !== "object") return "";
  const data = event as Record<string, unknown>;
  const value = data.response ?? data.delta ?? data.output ?? data.answer ?? data.content;
  return typeof value === "string" ? value : "";
}
```

- [ ] **Step 6: Run tests and verify GREEN**

Run:

```bash
npm test -- tests/wanwuTurnAdapter.test.ts tests/assistantTurn.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/chat/assistantTurn.ts src/api/wanwuTurnAdapter.ts tests/assistantTurn.test.ts tests/wanwuTurnAdapter.test.ts
git commit -m "Stream assistant turns through platform API"
```

---

### Task 7: Refactor Chat Store For Backend Projection

**Files:**
- Modify: `src/store/useChatStore.ts`
- Modify: `src/store/chatConversationAdapter.ts`
- Test: `tests/chatStore.test.ts`

- [ ] **Step 1: Write failing store tests for backend projection**

Replace or extend `tests/chatStore.test.ts` with these cases:

```ts
import { beforeEach, describe, expect, it } from "vitest";

import { useChatStore } from "../src/store/useChatStore";

describe("useChatStore", () => {
  beforeEach(() => {
    useChatStore.setState({
      conversations: [],
      currentId: "",
      activeAgentId: "agent_1",
      isLoadingConversations: false,
      loadError: "",
    });
  });

  it("sets backend conversations without persisting old local messages", () => {
    useChatStore.getState().setConversations([
      {
        id: "conv_1",
        title: "Trip",
        agentId: "agent_1",
        messages: [],
        createdAt: "2026-06-23T00:00:00.000Z",
        updatedAt: "2026-06-23T00:00:00.000Z",
      },
    ]);

    expect(useChatStore.getState().currentId).toBe("conv_1");
    expect(useChatStore.getState().conversations[0].title).toBe("Trip");
  });

  it("creates a local draft conversation before backend creation", () => {
    const draft = useChatStore.getState().createDraftConversation("agent_1");

    expect(draft.isDraft).toBe(true);
    expect(useChatStore.getState().currentId).toBe(draft.id);
  });

  it("promotes a draft to a backend conversation id", () => {
    const draft = useChatStore.getState().createDraftConversation("agent_1");

    useChatStore.getState().promoteDraftConversation(draft.id, {
      id: "conv_backend_1",
      title: "hello",
      agentId: "agent_1",
      messages: [],
      createdAt: "2026-06-23T00:00:00.000Z",
      updatedAt: "2026-06-23T00:00:00.000Z",
    });

    expect(useChatStore.getState().currentId).toBe("conv_backend_1");
    expect(useChatStore.getState().conversations[0].isDraft).toBe(false);
  });
});
```

- [ ] **Step 2: Run test and verify RED**

Run:

```bash
npm test -- tests/chatStore.test.ts
```

Expected: FAIL because new store methods do not exist.

- [ ] **Step 3: Modify store interface**

In `src/store/useChatStore.ts`, add state and actions:

```ts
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
  selectConversation: (id: string) => void;
  deleteConversation: (id: string) => void;
  setActiveAgent: (agentId: string) => void;
  addMessage: (conversationId: string, message: ChatMessage) => void;
  updateMessage: (conversationId: string, messageId: string, patch: Partial<ChatMessage>) => void;
  removeMessage: (conversationId: string, messageId: string) => void;
}
```

- [ ] **Step 4: Implement projection actions**

Keep message mutation actions. Replace local persistence partialization to store only `currentId` and `activeAgentId`:

```ts
partialize: (state) => ({
  currentId: state.currentId,
  activeAgentId: state.activeAgentId,
}),
```

Implement these action bodies:

```ts
setConversations: (conversations) => {
  set((state) => {
    const currentStillExists = conversations.some((conversation) => conversation.id === state.currentId);
    const currentId = currentStillExists ? state.currentId : conversations[0]?.id || "";
    return { conversations, currentId, activeAgentId: conversations.find((item) => item.id === currentId)?.agentId || state.activeAgentId };
  });
},
createDraftConversation: (agentId = get().activeAgentId) => {
  const conversation = createConversationDraft("New conversation", agentId);
  conversation.isDraft = true;
  set((state) => ({ conversations: [conversation, ...state.conversations], currentId: conversation.id, activeAgentId: agentId }));
  return conversation;
},
promoteDraftConversation: (draftId, conversation) => {
  set((state) => ({
    conversations: state.conversations.map((item) => item.id === draftId ? { ...conversation, isDraft: false } : item),
    currentId: state.currentId === draftId ? conversation.id : state.currentId,
  }));
},
setConversationMessages: (conversationId, messages) => {
  set((state) => ({
    conversations: state.conversations.map((conversation) =>
      conversation.id === conversationId ? { ...conversation, messages, isDetailLoaded: true } : conversation,
    ),
  }));
},
clearChatProjection: () => {
  set({ conversations: [], currentId: "", loadError: "" });
},
```

- [ ] **Step 5: Run test and verify GREEN**

Run:

```bash
npm test -- tests/chatStore.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/store/useChatStore.ts src/store/chatConversationAdapter.ts tests/chatStore.test.ts
git commit -m "Project backend conversations in chat store"
```

---

### Task 8: Add Auth Gate UI

**Files:**
- Create: `src/auth/AuthGate.tsx`
- Modify: `src/styles.css`
- Test: `tests/AuthGate.test.tsx`

- [ ] **Step 1: Write failing AuthGate tests**

Create `tests/AuthGate.test.tsx`:

```tsx
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearAuthState, useAuthStore } from "../src/auth/authStore";
import { AuthGate } from "../src/auth/AuthGate";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  clearAuthState();
});

describe("AuthGate", () => {
  beforeEach(() => {
    useAuthStore.setState({ token: "", orgId: "", user: null, clientId: "", expiresAt: 0 });
  });

  it("renders login and submits credentials", async () => {
    const getCaptcha = vi.fn().mockResolvedValue({ key: "captcha-key", imageSrc: "data:image/png;base64,abc" });
    const login = vi.fn().mockResolvedValue({
      token: "jwt-token",
      expiresAt: 1760000000000,
      orgs: [{ id: "org_1", name: "Org One" }],
    });

    render(<AuthGate getCaptcha={getCaptcha} login={login}><div>Chat Shell</div></AuthGate>);

    expect(await screen.findByAltText("验证码")).toHaveAttribute("src", "data:image/png;base64,abc");
    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "joy" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "secret" } });
    fireEvent.change(screen.getByLabelText("验证码"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() => expect(login).toHaveBeenCalledWith({
      username: "joy",
      password: "secret",
      captchaKey: "captcha-key",
      captchaCode: "1234",
    }));
  });

  it("shows children when authenticated and organization is selected", () => {
    useAuthStore.setState({
      token: "jwt-token",
      orgId: "org_1",
      clientId: "client_1",
      expiresAt: 1760000000000,
      user: { token: "jwt-token", expiresAt: 1760000000000, orgs: [{ id: "org_1", name: "Org One" }] },
    });

    render(<AuthGate><div>Chat Shell</div></AuthGate>);

    expect(screen.getByText("Chat Shell")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test and verify RED**

Run:

```bash
npm test -- tests/AuthGate.test.tsx
```

Expected: FAIL because `AuthGate.tsx` does not exist.

- [ ] **Step 3: Implement AuthGate**

Create `src/auth/AuthGate.tsx`:

```tsx
import { type FormEvent, type ReactNode, useEffect, useState } from "react";

import type { Captcha, LoginInput, WanwuLoginData } from "./authTypes";
import { getCaptcha as defaultGetCaptcha, login as defaultLogin } from "./authApi";
import { selectOrganization, useAuthStore } from "./authStore";

interface AuthGateProps {
  children: ReactNode;
  getCaptcha?: typeof defaultGetCaptcha;
  login?: (input: LoginInput) => Promise<WanwuLoginData>;
}

export function AuthGate({ children, getCaptcha = defaultGetCaptcha, login = defaultLogin }: AuthGateProps) {
  const { token, orgId, user } = useAuthStore();
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captchaCode, setCaptchaCode] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (token) return;
    getCaptcha().then(setCaptcha).catch((error) => setError(error instanceof Error ? error.message : "获取验证码失败"));
  }, [getCaptcha, token]);

  if (token && orgId) return <>{children}</>;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!captcha) return;
    setError("");
    setIsSubmitting(true);
    try {
      const loginData = await login({ username, password, captchaKey: captcha.key, captchaCode });
      if (loginData.orgs?.length === 1) selectOrganization(loginData.orgs[0].id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "登录失败");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (token && !orgId && user?.orgs?.length) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>选择组织</h1>
          <div className="org-list">
            {user.orgs.map((org) => (
              <button key={org.id} type="button" onClick={() => selectOrganization(org.id)}>
                {org.name || org.orgName || org.id}
              </button>
            ))}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit}>
        <h1>登录万悟平台</h1>
        <label>
          <span>用户名</span>
          <input value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>
        <label>
          <span>密码</span>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        <label>
          <span>验证码</span>
          <input value={captchaCode} onChange={(event) => setCaptchaCode(event.target.value)} />
        </label>
        {captcha && <img className="captcha-image" alt="验证码" src={captcha.imageSrc} />}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button type="submit" disabled={isSubmitting}>{isSubmitting ? "登录中" : "登录"}</button>
      </form>
    </main>
  );
}
```

- [ ] **Step 4: Add styles**

Append to `src/styles.css`:

```css
.auth-page {
  display: grid;
  min-height: 100dvh;
  place-items: center;
  padding: 24px;
  background: var(--bg);
}

.auth-card {
  display: grid;
  gap: 14px;
  width: min(420px, 100%);
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow);
}

.auth-card label {
  display: grid;
  gap: 6px;
  color: var(--muted);
  font-weight: 650;
}

.auth-card input {
  height: 40px;
  padding: 0 12px;
  border: 1px solid #dbe4ea;
  border-radius: 8px;
}

.auth-card button,
.org-list button {
  min-height: 40px;
  border: 0;
  border-radius: 8px;
  background: var(--primary);
  color: #ffffff;
  font-weight: 760;
}

.captcha-image {
  height: 44px;
  width: max-content;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.auth-error {
  margin: 0;
  color: var(--danger);
  font-size: 13px;
  font-weight: 650;
}

.org-list {
  display: grid;
  gap: 10px;
}
```

- [ ] **Step 5: Run test and verify GREEN**

Run:

```bash
npm test -- tests/AuthGate.test.tsx
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/auth/AuthGate.tsx src/styles.css tests/AuthGate.test.tsx
git commit -m "Add platform login gate"
```

---

### Task 9: Integrate Backend Conversations In App

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/ChatHeader.tsx`
- Modify: `src/components/Sidebar.tsx`
- Test: `tests/App.test.tsx`

- [ ] **Step 1: Write failing App integration test**

Add this test to `tests/App.test.tsx`:

```tsx
it("logs in, creates backend conversation, and streams the first turn", async () => {
  const fetchImpl = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { key: "captcha-key", b64: "abc" } })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { token: "jwt-token", expiresAt: 1760000000000, orgs: [{ id: "org_1", name: "Org One" }] } })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { total: 0, list: [] } })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { conversationId: "conv_1" } })))
    .mockResolvedValueOnce(new Response('data:{"code":0,"eventType":0,"response":"answer"}\n\ndata: [DONE]\n\n', { headers: { "content-type": "text/event-stream" } }));
  vi.stubGlobal("fetch", fetchImpl);
  vi.resetModules();

  const { App } = await import("../src/App");
  const { container } = render(<App />);

  fireEvent.change(await screen.findByLabelText("用户名"), { target: { value: "joy" } });
  fireEvent.change(screen.getByLabelText("密码"), { target: { value: "secret" } });
  fireEvent.change(screen.getByLabelText("验证码"), { target: { value: "1234" } });
  fireEvent.click(screen.getByRole("button", { name: "登录" }));

  expect(await screen.findByText("当前智能体")).toBeInTheDocument();
  fireEvent.change(container.querySelector("textarea") as HTMLTextAreaElement, { target: { value: "hello" } });
  fireEvent.click(container.querySelector(".icon-button.send") as HTMLButtonElement);

  expect(await screen.findByText(/answer/)).toBeInTheDocument();
  expect(fetchImpl.mock.calls.map((call) => String(call[0]))).toEqual([
    "/user/api/v1/base/captcha",
    "/user/api/v1/base/login",
    "http://localhost/user/api/v1/assistant/conversation/list?assistantId=2059844409142284288&pageNo=1&pageSize=20",
    "http://localhost/user/api/v1/assistant/conversation",
    "/user/api/v1/assistant/stream",
  ]);
});
```

- [ ] **Step 2: Run test and verify RED**

Run:

```bash
npm test -- tests/App.test.tsx
```

Expected: FAIL because `App` does not render `AuthGate`, does not load backend conversations, and does not create backend conversations before streaming.

- [ ] **Step 3: Update ChatHeader logout prop**

Modify `src/components/ChatHeader.tsx`:

```tsx
import { LogOut, Pencil, Trash2 } from "lucide-react";

interface ChatHeaderProps {
  agentName: string;
  onRename: () => void;
  onDelete: () => void;
  onLogout: () => void;
}

export function ChatHeader({ agentName, onRename, onDelete, onLogout }: ChatHeaderProps) {
  return (
    <header className="chat-header">
      <div className="title-group">
        <span className="agent-context">当前智能体：{agentName}</span>
      </div>
      <div className="header-actions">
        <button className="header-icon-button" type="button" aria-label="重命名" title="重命名" onClick={onRename}>
          <Pencil aria-hidden="true" />
        </button>
        <button className="header-icon-button danger" type="button" aria-label="删除" title="删除" onClick={onDelete}>
          <Trash2 aria-hidden="true" />
        </button>
        <button className="header-icon-button" type="button" aria-label="退出登录" title="退出登录" onClick={onLogout}>
          <LogOut aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
```

- [ ] **Step 4: Update App shell**

Modify `src/App.tsx` with these structural changes:

```tsx
import { useEffect, type FormEvent, useMemo, useRef, useState } from "react";
import { AuthGate } from "./auth/AuthGate";
import { clearAuthState, useAuthStore } from "./auth/authStore";
import {
  createPlatformConversation,
  deletePlatformConversation,
  getPlatformConversationDetail,
  listPlatformConversations,
} from "./api/platformConversationApi";
```

Add a child component so `AuthGate` can wrap the shell:

```tsx
export function App() {
  return (
    <AuthGate>
      <ChatApp />
    </AuthGate>
  );
}

function ChatApp() {
  // move the existing App body here
}
```

Inside `ChatApp`, load backend conversations when authenticated org or active agent changes:

```tsx
const { token, orgId } = useAuthStore();

useEffect(() => {
  if (!token || !orgId) return;
  listPlatformConversations(activeAgentId)
    .then((items) => useChatStore.getState().setConversations(items))
    .catch((error) => setTurnError(error instanceof Error ? error.message : "加载会话失败"));
}, [token, orgId, activeAgentId]);
```

In `handleSend`, create backend conversation before `assistantTurn.run`:

```tsx
let conversation = current;
let draftId = conversation?.isDraft ? conversation.id : "";
if (!conversation || conversation.isDraft) {
  const conversationId = await createPlatformConversation(activeAgent.id, prompt.slice(0, 50) || "New conversation");
  const created = {
    id: conversationId,
    title: prompt.slice(0, 24) || "New conversation",
    agentId: activeAgent.id,
    messages: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isDraft: false,
  };
  if (draftId) {
    useChatStore.getState().promoteDraftConversation(draftId, created);
  } else {
    useChatStore.getState().setConversations([created, ...useChatStore.getState().conversations]);
  }
  conversation = created;
}
```

When selecting a conversation, load detail if needed:

```tsx
async function handleSelectConversation(id: string) {
  selectConversation(id);
  const selected = useChatStore.getState().conversations.find((item) => item.id === id);
  if (!selected || selected.isDraft || selected.isDetailLoaded) return;
  const messages = await getPlatformConversationDetail(id);
  useChatStore.getState().setConversationMessages(id, messages);
}
```

When deleting a backend conversation:

```tsx
await deletePlatformConversation(current.id);
deleteConversation(current.id);
```

When logging out:

```tsx
function handleLogout() {
  assistantTurn.cancel();
  clearAuthState();
  useChatStore.getState().clearChatProjection();
}
```

- [ ] **Step 5: Update Sidebar create behavior**

Change App `onCreate` prop:

```tsx
onCreate={() => createDraftConversation(activeAgentId)}
```

Change App `onSelect` prop:

```tsx
onSelect={handleSelectConversation}
```

- [ ] **Step 6: Run App test and verify GREEN**

Run:

```bash
npm test -- tests/App.test.tsx
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/App.tsx src/components/ChatHeader.tsx src/components/Sidebar.tsx tests/App.test.tsx
git commit -m "Integrate platform auth and conversations"
```

---

### Task 10: Update Vite Proxy And Old API Tests

**Files:**
- Modify: `vite.config.ts`
- Modify: `tests/viteProxy.test.ts`
- Modify: `src/api/agentApi.ts`
- Modify: `tests/agentApi.test.ts`

- [ ] **Step 1: Write failing proxy test**

Replace `tests/viteProxy.test.ts` with:

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("vite proxy", () => {
  it("forwards platform API calls to the configured backend", () => {
    const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");

    expect(config).toMatch(/["']\/user\/api\/v1["']\s*:/);
    expect(config).toMatch(/WANWU_PLATFORM_API_TARGET/);
    expect(config).toMatch(/http:\/\/localhost:8081/);
    expect(config).toMatch(/target:\s*platformTarget/);
    expect(config).toMatch(/changeOrigin:\s*true/);
  });

  it("does not inject browser-facing OpenAPI Authorization headers", () => {
    const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");

    expect(config).not.toMatch(/WANWU_API_KEY/);
    expect(config).not.toMatch(/Authorization/);
  });
});
```

- [ ] **Step 2: Run test and verify RED**

Run:

```bash
npm test -- tests/viteProxy.test.ts
```

Expected: FAIL because current config proxies `/service` and injects server-side Authorization.

- [ ] **Step 3: Update Vite config**

Modify `vite.config.ts`:

```ts
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const platformTarget = env.WANWU_PLATFORM_API_TARGET || "http://localhost:8081";

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/user/api/v1": {
          target: platformTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
      port: 4173,
    },
  };
});
```

- [ ] **Step 4: Keep old OpenAPI helpers only where still used**

In `src/api/agentApi.ts`, keep:

- `generateId`
- `buildUserMessage`
- `normalizeUploadedFile`
- `isUploadedFileReady`
- SSE parsing/extraction helpers still used by `wanwuTurnAdapter`
- file upload helper until a platform upload endpoint is documented

Remove only constants and tests that claim `/service/api/openapi/v1/agent/chat` is the active chat path.

- [ ] **Step 5: Run proxy and API tests**

Run:

```bash
npm test -- tests/viteProxy.test.ts tests/agentApi.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add vite.config.ts tests/viteProxy.test.ts src/api/agentApi.ts tests/agentApi.test.ts
git commit -m "Proxy platform API through Vite"
```

---

### Task 11: Final Verification

**Files:**
- Verify only.

- [ ] **Step 1: Run full test suite**

Run:

```bash
npm test
```

Expected: all test files pass.

- [ ] **Step 2: Run typecheck**

Run:

```bash
npm run typecheck
```

Expected: exit 0.

- [ ] **Step 3: Run production build**

Run:

```bash
npm run build
```

Expected: TypeScript build and Vite build succeed.

- [ ] **Step 4: Check diff hygiene**

Run:

```bash
git diff --check
git status --short --branch
```

Expected: no whitespace errors; branch shows only intended committed work or a clean working tree.

- [ ] **Step 5: Manual smoke test command**

Run:

```bash
npm run dev
```

Manual browser check:

- login screen appears before chat
- captcha image loads from `/user/api/v1/base/captcha`
- login sends encrypted password to `/user/api/v1/base/login`
- after login, conversation list request includes `Authorization`, `x-org-id`, and `x-client-id`
- first prompt creates `/assistant/conversation`
- stream request goes to `/assistant/stream` with non-empty `conversationId`

- [ ] **Step 6: Completion commit if needed**

If final verification changes snapshots, lock files, or small cleanup:

```bash
git add <changed-files>
git commit -m "Verify platform agent integration"
```
