# Platform Agent Integration Design

## Goal

Refactor the frontend from a local-storage-first chat demo into a platform-authenticated Wanwu assistant client. The first implementation phase must support platform login, organization-scoped authenticated requests, backend conversation creation, POST SSE streaming, and backend-backed conversation history.

## Source Document

The backend contract is documented in `D:/work/week3/wanwu/docs/frontend-agent-integration.md`. The frontend will treat that file as the source of truth for endpoint paths, request headers, stream semantics, and persistence constraints.

## First-Phase Scope

- Add a login flow using platform username, password, captcha key/code, and the existing `urlEncrypt(password)` protocol.
- Persist only authentication state, selected organization, stable `clientId`, and transient UI preferences locally.
- Replace the current `/service/api/openapi/v1/agent/chat` chat path with `/user/api/v1/assistant/stream`.
- Create a backend conversation with `POST /assistant/conversation` before the first turn in a conversation.
- Send `assistantId`, non-empty `conversationId`, `prompt`, and optional `fileInfo` to the stream endpoint.
- Load backend conversation list with `GET /assistant/conversation/list`.
- Load backend conversation detail with `GET /assistant/conversation/detail` when a conversation is selected.
- Keep current Assistant Turn semantics for validation, active-turn cancellation, failed turns, cancelled partial output, and incomplete responses.

## Out Of Scope For First Phase

- Full recursive multi-agent `messageSequence` UI.
- A complete Markdown incremental rendering engine using `stableChunks` and `activeResponse`.
- Replacing file upload, because the backend integration document does not define the platform upload endpoint.
- OAuth, OpenAPI API keys, OpenURL, draft assistants, or email two-factor flows.
- Server-side session storage. The first phase uses localStorage for JWT as the backend document's browser example does, with clear code boundaries so storage can be replaced later.

## Architecture

The refactor should keep the recently introduced Assistant Turn module as the main lifecycle module. Backend details move behind adapters so UI components do not learn endpoint shapes, header rules, or stream parsing.

### Auth Module

New files under `src/auth/` own authentication state and operations.

- `wanwuCrypto.ts` exposes `urlEncrypt(password)` copied from the existing Wanwu frontend implementation.
- `authTypes.ts` defines login data, organization, and persisted auth state.
- `authStore.ts` persists token, expiration, selected organization, user profile, and stable client id.
- `authApi.ts` fetches captcha and logs in.
- `AuthGate.tsx` renders login and organization selection before the chat shell.

The Auth module interface should be small:

```ts
getCaptcha(): Promise<Captcha>
login(input: LoginInput): Promise<void>
selectOrganization(orgId: string): void
logout(): void
useAuthStore()
```

Callers should not build `Authorization`, `x-org-id`, or `x-client-id` themselves.

### Platform API Module

New `src/api/platformApi.ts` becomes the authenticated transport module for `/user/api/v1`.

Responsibilities:

- Resolve `API_BASE` from `VITE_WANWU_PLATFORM_API_BASE_URL`, defaulting to `/user/api/v1`.
- Build auth headers from the Auth module.
- Accept refreshed tokens from `new-token`.
- Expose JSON fetch with platform error handling.
- Expose POST SSE streaming without consuming the body as JSON.

The Platform API module should expose a deep interface:

```ts
apiFetch<T>(path: string, options?: JsonOptions): Promise<T>
streamAssistant(request: StreamAssistantRequest, options?: StreamOptions): Promise<void>
```

### Conversation Module

The existing `useChatStore` currently owns local conversation creation and persistence. First phase changes it into a frontend projection of backend conversations plus local in-flight messages.

Conversation IDs should be backend `conversationId` values. Local-only draft conversations should exist only before backend creation succeeds; if creation fails, no fake persisted history should be created.

Required operations:

- `loadConversations(agentId)` fetches backend list and maps it to frontend `Conversation[]`.
- `createBackendConversation(agentId, title)` creates a backend conversation and stores the returned id.
- `loadConversationDetail(conversationId)` fetches details and maps each saved detail into user/assistant message pairs.
- `deleteConversation(conversationId)` calls backend delete and removes local projection.
- `clearConversation(conversationId, detailId?)` calls backend clear and refreshes detail.

### Assistant Turn Integration

`AssistantTurnInput` needs a backend conversation id. If the current UI has no backend conversation yet, App or a conversation adapter creates one before calling `assistantTurn.run`.

`createWanwuTurnAdapter` should be replaced or updated to use `streamAssistant`:

- map `agentId` to `assistantId`
- pass `conversationId`
- map ready files to `fileInfo`
- project stream frames into `{ delta, trace, files }`

Main answer deltas still come from `eventType === 0` and `eventType === 20`. Sub-events continue to map into flat `AssistantTrace[]` during phase one, preserving current UI.

### UI Flow

Unauthenticated users see a login screen:

1. Load captcha on page entry.
2. User enters username, password, captcha.
3. Submit logs in with encrypted password.
4. If the user has multiple organizations, select one.
5. Chat shell loads conversations for the active agent.

Authenticated users see the current chat shell with these behavior changes:

- Sidebar conversations come from backend list.
- New chat creates a local empty draft only for UI selection; the backend conversation is created when the first prompt is sent.
- Sending a prompt creates backend conversation first if needed, then streams into that conversation.
- Selecting a conversation loads backend detail on demand.
- Logging out cancels any active turn and clears local chat projection.

## Data Mapping

### Backend Conversation List To Frontend Conversation

```ts
{
  id: item.conversationId,
  title: item.title || "New conversation",
  agentId: item.assistantId,
  messages: [],
  createdAt: toIsoTime(item.createdAt),
  updatedAt: toIsoTime(item.updatedAt ?? item.createdAt),
}
```

### Backend Detail To Frontend Messages

Each detail maps to one user message and one assistant message:

- user content from `prompt`
- assistant content from `response` or joined `responseList`
- assistant traces from `subConversationList`
- user files from `requestFiles`
- assistant files from `responseFiles`
- assistant status defaults to `completed`

The mapper must tolerate missing fields and unknown file shapes without throwing.

## Error Handling

- HTTP 401 clears auth state and returns the user to login.
- HTTP 403 shows an organization permission error and does not forge headers.
- `code !== 0` surfaces `msg` or `message`.
- SSE `code !== 0` fails the current assistant message while preserving partial output.
- Abort errors are treated as user cancellation, not system failure.
- Network interruption marks the current answer as failed or incomplete; no automatic retry of the original prompt.
- Conversation creation failure restores the input and files without writing history.

## Security

- Do not log passwords, JWTs, captcha codes, complete sensitive prompts, or uploaded file content.
- Never put OpenAPI API keys in the browser.
- Do not send `x-user-id`; backend identity comes from JWT claims.
- Use same-origin `/user/api/v1` by default.
- Keep auth storage isolated in the Auth module so token storage can be changed later.

## Testing Strategy

Use TDD for implementation.

Primary test surfaces:

- `authApi` for captcha, encrypted login payload, login errors.
- `authStore` for client id stability, organization validation, logout.
- `platformApi` for auth headers, refreshed token handling, JSON errors, SSE frame parsing across chunks.
- conversation mappers for list/detail response shapes.
- Assistant Turn adapter for conversation id, fileInfo mapping, stream frames, failure, and cancellation.
- App integration for unauthenticated login gate, post-login conversation loading, first-turn backend conversation creation, and logout cleanup.

## Open Decisions

- File upload remains on the existing adapter until a platform upload endpoint is documented.
- Full nested multi-agent UI will be a second-phase spec after the backend main chain is working.
- Token storage starts in localStorage because the backend document's browser example uses it; production hardening can replace only the Auth module storage adapter.
