# Assistant Turn Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move one user-to-assistant lifecycle behind a small `run()/cancel()` interface while preserving conversation history and making cancellation, failure, and incomplete responses explicit.

**Architecture:** A framework-neutral Assistant Turn module owns validation, global concurrency, message assembly, remote execution, cancellation, and terminal state. Wanwu and conversation persistence sit behind injected ports with production adapters; tests use in-memory adapters. Conversation list management and attachment upload remain outside this module.

**Tech Stack:** TypeScript 6, React 19, Zustand 5, Vitest 4, Testing Library

---

### Task 1: Typed lifecycle and persisted-state migration

**Files:**
- Modify: `src/types.ts`
- Create: `src/store/chatPersistence.ts`
- Modify: `src/store/useChatStore.ts`
- Create: `tests/chatPersistence.test.ts`

- [ ] **Step 1: Write failing migration tests**

```typescript
import { describe, expect, it } from "vitest";
import { migratePersistedChatState } from "../src/store/chatPersistence";

describe("migratePersistedChatState", () => {
  it("maps legacy localized lifecycle labels to typed states", () => {
    const state = migratePersistedChatState({
      conversations: [{
        id: "conv_1",
        messages: [{
          id: "assistant_1",
          role: "assistant",
          content: "partial",
          status: "生成中",
          traces: [{ id: "trace_1", type: "think", label: "thinking", content: "", status: "进行中" }],
        }],
      }],
    });

    expect(state.conversations[0].messages[0].status).toBe("streaming");
    expect(state.conversations[0].messages[0].traces[0].status).toBe("running");
  });

  it("treats unknown legacy trace states as completed", () => {
    const state = migratePersistedChatState({
      conversations: [{
        id: "conv_1",
        messages: [{
          id: "assistant_1",
          role: "assistant",
          content: "done",
          traces: [{ id: "trace_1", type: "tool", label: "tool", content: "", status: "legacy" }],
        }],
      }],
    });

    expect(state.conversations[0].messages[0].traces[0].status).toBe("completed");
  });
});
```

- [ ] **Step 2: Verify RED**

Run: `npm test -- tests/chatPersistence.test.ts`

Expected: FAIL because `src/store/chatPersistence.ts` does not exist.

- [ ] **Step 3: Add lifecycle types and minimal migration**

```typescript
export type MessageStatus =
  | "pending"
  | "streaming"
  | "completed"
  | "incomplete"
  | "cancelled"
  | "failed";

export type TraceStatus = "running" | "completed" | "failed";
```

```typescript
export function migratePersistedChatState(value: unknown) {
  // Clone the persisted object and map message/trace status values.
  // Preserve unknown fields so Zustand can hydrate forward-compatible state.
}
```

Configure Zustand persistence with `version: 1` and `migrate: migratePersistedChatState`.

- [ ] **Step 4: Verify GREEN**

Run: `npm test -- tests/chatPersistence.test.ts tests/chatStore.test.ts`

Expected: both test files PASS.

### Task 2: Framework-neutral Assistant Turn module

**Files:**
- Create: `src/chat/assistantTurn.ts`
- Create: `tests/assistantTurn.test.ts`

- [ ] **Step 1: Write the first failing interface test**

```typescript
it("records one completed Assistant Turn through its interface", async () => {
  const conversation = createMemoryConversationPort();
  const remote = createMemoryRemotePort(({ onUpdate }) => {
    onUpdate({ delta: "final answer" });
  });
  const assistantTurn = createAssistantTurn({ conversation, remote, createId: nextId() });

  const result = await assistantTurn.run({
    conversationId: "conv_1",
    agentId: "agent_1",
    prompt: "hello",
    attachments: [],
  });

  expect(result.status).toBe("completed");
  expect(conversation.messages("conv_1")).toEqual([
    expect.objectContaining({ role: "user", content: "hello" }),
    expect.objectContaining({ role: "assistant", content: "final answer", status: "completed" }),
  ]);
});
```

- [ ] **Step 2: Verify RED**

Run: `npm test -- tests/assistantTurn.test.ts`

Expected: FAIL because `createAssistantTurn` does not exist.

- [ ] **Step 3: Add the minimal interface and ports**

```typescript
export interface AssistantTurnInput {
  conversationId: string;
  agentId: string;
  prompt: string;
  attachments?: UploadedFile[];
}

export interface AssistantTurnRemotePort {
  execute(input: {
    agentId: string;
    prompt: string;
    attachments: UploadedFile[];
    signal: AbortSignal;
    onUpdate: (update: AssistantTurnRemoteUpdate) => void;
  }): Promise<void>;
}

export interface AssistantTurnConversationPort {
  appendMessage(conversationId: string, message: ChatMessage): void;
  updateMessage(conversationId: string, messageId: string, patch: Partial<ChatMessage>): void;
  removeMessage(conversationId: string, messageId: string): void;
}
```

The external module interface exposes only `run(input)` and `cancel()`.

- [ ] **Step 4: Verify GREEN**

Run: `npm test -- tests/assistantTurn.test.ts`

Expected: first interface test PASS.

- [ ] **Step 5: Add one failing test per terminal behavior**

```typescript
it.each([
  [{ prompt: "", attachments: [] }, "empty-input"],
  [{ prompt: "go", attachments: [{ ...readyFile, url: "" }] }, "attachment-not-ready"],
  [{ prompt: "go", attachments: [readyFile, { ...readyFile, fileName: "second.pdf" }] }, "too-many-attachments"],
])("rejects invalid input without writing history", async (input, reason) => {
  const { assistantTurn, conversation } = createHarness();
  const result = await assistantTurn.run({ conversationId: "conv_1", agentId: "agent_1", ...input });
  expect(result).toEqual(expect.objectContaining({ status: "rejected", reason }));
  expect(conversation.messages("conv_1")).toEqual([]);
});

it("rejects a concurrent run", async () => {
  let rejectGate: (error: unknown) => void = () => undefined;
  const gate = new Promise<void>((_resolve, reject) => {
    rejectGate = reject;
  });
  const { assistantTurn } = createHarness(async () => gate);
  const first = assistantTurn.run(validInput);
  await Promise.resolve();
  await expect(assistantTurn.run(validInput)).resolves.toEqual(
    expect.objectContaining({ status: "rejected", reason: "busy" }),
  );
  assistantTurn.cancel();
  rejectGate(new DOMException("Aborted", "AbortError"));
  await first;
});

it("merges delta, trace, and generated files", async () => {
  const { assistantTurn, conversation } = createHarness(async ({ onUpdate }) => {
    onUpdate({ delta: "answer" });
    onUpdate({ trace: runningTrace });
    onUpdate({ files: [generatedFile] });
  });
  await assistantTurn.run(validInput);
  expect(conversation.messages("conv_1")[1]).toEqual(expect.objectContaining({
    content: "answer",
    traces: [runningTrace],
    files: [generatedFile],
    status: "completed",
  }));
});

it("retains a failed assistant message", async () => {
  const { assistantTurn, conversation } = createHarness(async () => {
    throw new Error("remote failed");
  });
  await expect(assistantTurn.run(validInput)).resolves.toEqual(
    expect.objectContaining({ status: "failed", error: "remote failed" }),
  );
  expect(conversation.messages("conv_1")[1]).toEqual(
    expect.objectContaining({ content: "remote failed", status: "failed" }),
  );
});

it("keeps partial output when cancelled", async () => {
  const { assistantTurn, conversation } = createAbortableHarness({ delta: "partial" });
  const running = assistantTurn.run(validInput);
  await Promise.resolve();
  assistantTurn.cancel();
  await expect(running).resolves.toEqual(expect.objectContaining({ status: "cancelled" }));
  expect(conversation.messages("conv_1")[1]).toEqual(
    expect.objectContaining({ content: "partial", status: "cancelled" }),
  );
});

it("removes an empty assistant placeholder when cancelled", async () => {
  const { assistantTurn, conversation } = createAbortableHarness();
  const running = assistantTurn.run(validInput);
  await Promise.resolve();
  assistantTurn.cancel();
  await running;
  expect(conversation.messages("conv_1")).toHaveLength(1);
});

it("marks a response without answer or files as incomplete without retrying", async () => {
  const execute = vi.fn(async ({ onUpdate }) => onUpdate({ trace: runningTrace }));
  const { assistantTurn, conversation } = createHarness(execute);
  await expect(assistantTurn.run(validInput)).resolves.toEqual(
    expect.objectContaining({ status: "incomplete" }),
  );
  expect(execute).toHaveBeenCalledTimes(1);
  expect(conversation.messages("conv_1")[1]).toEqual(
    expect.objectContaining({ status: "incomplete" }),
  );
});
```

- [ ] **Step 6: Run RED after each test, then add minimal implementation**

Run after each new test: `npm test -- tests/assistantTurn.test.ts`

Expected: the new test fails for the missing behavior, then the minimal implementation makes it pass.

### Task 3: Wanwu and Zustand adapters

**Files:**
- Create: `src/api/wanwuTurnAdapter.ts`
- Create: `src/store/chatConversationAdapter.ts`
- Modify: `src/store/useChatStore.ts`
- Create: `tests/wanwuTurnAdapter.test.ts`
- Modify: `tests/chatStore.test.ts`

- [ ] **Step 1: Write failing adapter tests**

```typescript
it("projects Wanwu callbacks into semantic turn updates", async () => {
  const updates: AssistantTurnRemoteUpdate[] = [];
  const client = {
    sendMessage: async ({ onEvent, onDelta }: SendMessageInput) => {
      onEvent?.({ code: 0, eventType: 6, response: "thinking", eventData: { id: "t1", status: 1 } });
      onDelta?.("answer", { code: 0, response: "answer" });
    },
  };

  await createWanwuTurnAdapter(client).execute({
    agentId: "agent_1",
    prompt: "hello",
    attachments: [],
    signal: new AbortController().signal,
    onUpdate: (update) => updates.push(update),
  });

  expect(updates).toEqual(expect.arrayContaining([
    expect.objectContaining({ trace: expect.objectContaining({ status: "running" }) }),
    expect.objectContaining({ delta: "answer" }),
  ]));
});
```

Add a store test proving `removeMessage` removes only the targeted message.

- [ ] **Step 2: Verify RED**

Run: `npm test -- tests/wanwuTurnAdapter.test.ts tests/chatStore.test.ts`

Expected: FAIL because the adapters and `removeMessage` do not exist.

- [ ] **Step 3: Implement thin production adapters**

```typescript
export function createChatConversationAdapter(): AssistantTurnConversationPort {
  return {
    appendMessage: (conversationId, message) =>
      useChatStore.getState().addMessage(conversationId, message),
    updateMessage: (conversationId, messageId, patch) =>
      useChatStore.getState().updateMessage(conversationId, messageId, patch),
    removeMessage: (conversationId, messageId) =>
      useChatStore.getState().removeMessage(conversationId, messageId),
  };
}
```

The Wanwu adapter owns raw event interpretation and emits only semantic delta/trace/files updates.

- [ ] **Step 4: Verify GREEN**

Run: `npm test -- tests/wanwuTurnAdapter.test.ts tests/chatStore.test.ts tests/agentApi.test.ts`

Expected: all selected test files PASS.

### Task 4: App integration and typed presentation

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/Composer.tsx`
- Modify: `src/components/CreativeWorkspace.tsx`
- Modify: `src/components/MessageList.tsx`
- Modify: `tests/Composer.test.tsx`
- Modify: `tests/CreativeWorkspace.test.tsx`
- Modify: `tests/MessageList.test.tsx`

- [ ] **Step 1: Write failing presentation tests**

```typescript
it("renders typed streaming status as localized text", () => {
  render(<MessageList messages={[{
    id: "assistant_1",
    role: "assistant",
    content: "partial",
    status: "streaming",
  }]} onSuggestion={vi.fn()} />);

  expect(screen.getByText("生成中")).toBeInTheDocument();
});
```

```typescript
it("renders a turn validation message near the composer", () => {
  const { container } = render(
    <Composer {...defaultProps} activeAgentId={DEFAULT_AGENT_ID} error="文件尚未上传完成" />,
  );
  expect(container.querySelector(".composer-error")).toHaveTextContent("文件尚未上传完成");
});

it("renders a turn validation message in the creative workspace", () => {
  render(
    <CreativeWorkspace
      error="请先上传图片"
      files={[]}
      isStreaming={false}
      messages={[]}
      onAction={vi.fn()}
      onFileSelect={vi.fn()}
      onRemoveFile={vi.fn()}
    />,
  );
  expect(screen.getByText("请先上传图片")).toBeInTheDocument();
});
```

- [ ] **Step 2: Verify RED**

Run: `npm test -- tests/MessageList.test.tsx tests/Composer.test.tsx tests/CreativeWorkspace.test.tsx`

Expected: new assertions FAIL before presentation mappings/props exist.

- [ ] **Step 3: Integrate the deep module**

At module scope, construct Assistant Turn with the Wanwu and Zustand adapters. In `handleSend`:

- keep conversation creation/selection/rename in App;
- call `run({ conversationId, agentId, prompt, attachments })`;
- derive display-only `isStreaming` from the returned Promise;
- restore input/files and show inline validation text for rejected runs;
- call `cancel()` for the global stop action;
- cancel before deleting the conversation that owns the active turn;
- remove raw Wanwu event parsing, trace merge, generated-file merge, and fallback code from App.

Map typed message and trace states to Chinese labels only inside presentation modules.

- [ ] **Step 4: Verify GREEN**

Run: `npm test -- tests/MessageList.test.tsx tests/Composer.test.tsx tests/CreativeWorkspace.test.tsx tests/assistantTurn.test.ts`

Expected: all selected test files PASS.

### Task 5: Cleanup and full verification

**Files:**
- Modify: `src/api/agentApi.ts`
- Modify: `tests/agentApi.test.ts`
- Review: all files above

- [ ] **Step 1: Remove App-only exports and fallback code**

Keep Wanwu protocol parsing and upload behavior in `agentApi.ts`; remove exports only when no production or test caller remains. Do not move `uploadFile` into Assistant Turn.

- [ ] **Step 2: Run focused regression tests**

Run: `npm test -- tests/assistantTurn.test.ts tests/wanwuTurnAdapter.test.ts tests/agentApi.test.ts tests/chatStore.test.ts tests/MessageList.test.tsx`

Expected: selected files PASS with no warnings.

- [ ] **Step 3: Run full verification**

Run:

```powershell
npm test
npm run typecheck
npm run build
git diff --check
```

Expected: 0 test failures, typecheck exit 0, build exit 0, and no whitespace errors.

- [ ] **Step 4: Review the diff**

Run: `git status --short` and `git diff --stat`.

Expected: only the planned source, test, plan, and previously confirmed agent/domain documentation files are changed.
