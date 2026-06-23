// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MessageList } from "../src/components/MessageList";
import type { ChatMessage } from "../src/types";

const originalScrollToDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTo");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();

  if (originalScrollToDescriptor) {
    Object.defineProperty(HTMLElement.prototype, "scrollTo", originalScrollToDescriptor);
  } else {
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
  }
});

describe("MessageList", () => {
  it("renders every trace as an independent collapsible card", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "done",
        traces: [
          {
            id: "tool_1",
            type: "tool",
            label: "tool search_strategy",
            content: "result one",
            status: "completed",
            order: 1,
          },
          {
            id: "tool_2",
            type: "tool",
            label: "tool query_weather",
            content: "result two",
            status: "completed",
            order: 2,
          },
        ],
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    const cards = container.querySelectorAll(".trace-card");

    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveAttribute("data-open", "false");
    expect(cards[1]).toHaveAttribute("data-open", "false");

    fireEvent.click(screen.getByRole("button", { name: /search_strategy/ }));

    expect(cards[0]).toHaveAttribute("data-open", "true");
    expect(cards[1]).toHaveAttribute("data-open", "false");
  });

  it("renders non-tool trace details as markdown content", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "done",
        traces: [
          {
            id: "think_1",
            type: "think",
            label: "thinking",
            content: "param: `keyword`\nresult: **ok**",
            status: "completed",
            order: 1,
          },
        ],
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /thinking/ }));

    expect(container.querySelector(".trace-markdown-content")).toBeInTheDocument();
    expect(screen.getByText("keyword")).toHaveProperty("tagName", "CODE");
    expect(screen.getByText("ok")).toHaveProperty("tagName", "STRONG");
  });

  it("renders tool traces as parameter and result code panels", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "done",
        traces: [
          {
            id: "tool_1",
            type: "tool",
            label: "tool tourism_poi_search",
            content: JSON.stringify({
              input: { category: "景点", location: "敦煌", limit: 10 },
              output: { code: 0, data: { results: [{ name: "莫高窟", rating: 4.9 }] } },
            }),
            status: "completed",
            order: 1,
          },
        ],
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    const summary = screen.getByRole("button", { name: /tourism_poi_search/ });

    expect(summary).toHaveTextContent("tourism_poi_search");
    expect(summary).toHaveTextContent("已完成");
    fireEvent.click(summary);

    expect(container.querySelector(".tool-trace-panel")).toBeInTheDocument();
    expect(screen.getByText("工具参数：")).toBeInTheDocument();
    expect(screen.getByText("工具调用结果：")).toBeInTheDocument();
    expect(screen.getByText(/"category"/)).toBeInTheDocument();
    expect(screen.getByText(/"results"/)).toBeInTheDocument();
    expect(container.querySelectorAll(".tool-trace-panel .tool-section-header button")).toHaveLength(2);
  });

  it("hides trace metadata JSON blocks in saved trace content", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "processing",
        traces: [
          {
            id: "think_1",
            type: "think",
            label: "thinking",
            content:
              'analyzing\n{\n  "profile": "/v1/static/icon/agent-thinking-default-icon.png",\n  "timeCost": "383ms",\n  "errMessage": ""\n}',
            status: "completed",
            order: 1,
          },
        ],
      },
    ];

    render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /thinking/ }));

    expect(screen.getByText("analyzing")).toBeInTheDocument();
    expect(screen.queryByText(/profile/)).not.toBeInTheDocument();
    expect(screen.queryByText(/timeCost/)).not.toBeInTheDocument();
    expect(screen.queryByText(/errMessage/)).not.toBeInTheDocument();
  });

  it("renders saved inline tool-call markers as tool card text instead of message text", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: '[TOOL_CALL] {tool => "tourism_scenic_spot_search", args => { --q "hotel" --num 10 }} [/TOOL_CALL]',
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(container.querySelector(".message-content")?.textContent).not.toContain("[TOOL_CALL]");
    expect(screen.getByRole("button", { name: /tourism_scenic_spot_search/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /tourism_scenic_spot_search/ }));

    expect(container.querySelector(".tool-trace-panel")).toBeInTheDocument();
    expect(screen.getByText("工具参数：")).toBeInTheDocument();
    expect(screen.getByText(/"q"/)).toBeInTheDocument();
    expect(screen.getByText(/"num"/)).toBeInTheDocument();
  });

  it("renders saved minimax xml tool calls as trace text and keeps only the real reply", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content:
          'checking\n<minimax:tool_call><invoke name="travel_api-search_scenery"><parameter name="keyword">hotel</parameter></invoke></minimax:tool_call>\nfinal answer',
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(container.querySelector(".message-content")?.textContent).not.toContain("minimax:tool_call");
    expect(container.querySelector(".message-content")?.textContent).not.toContain("checking");
    expect(screen.getByText(/final answer/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /travel_api-search_scenery/ })).toBeInTheDocument();
  });

  it("shows a final-answer notice when a saved assistant message only contains a tool call", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content:
          '<minimax:tool_call><invoke name="travel_api-search_scenery"><parameter name="keyword">hotel</parameter></invoke></minimax:tool_call>',
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    const messageText = container.querySelector(".message-content")?.textContent || "";

    expect(messageText).not.toContain("minimax:tool_call");
    expect(messageText.length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /travel_api-search_scenery/ })).toBeInTheDocument();
  });

  it("shows a final-answer notice for saved tool_call xml with pre-tool thinking", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content:
          'I need to call a tool.\n<tool_call> <tool name="travel_search_nearby" keyword="hotel" type="hotel" city="dunhuang"/> </tool_call>',
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    const messageText = container.querySelector(".message-content")?.textContent || "";

    expect(messageText).not.toContain("tool_call");
    expect(messageText).not.toContain("I need to call a tool");
    expect(messageText.length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /travel_search_nearby/ })).toBeInTheDocument();
  });

  it("renders assistant markdown as HTML", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "## Mogao Caves\n\n**Mogao** is a world heritage site.",
      },
    ];

    render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(screen.getByRole("heading", { level: 2, name: "Mogao Caves" })).toBeInTheDocument();
    expect(screen.getByText("Mogao")).toHaveProperty("tagName", "STRONG");
  });

  it("repairs generated image markdown when the URL is split by whitespace", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content:
          "这是您上传文物的线稿图：![线稿图](http://10.22.142.86:8081/minio/download/api/file-upload/file-expire/67ff6e17-e767-4bcd-a7d2-\n\n1f0dbc35c\n\n218.png)这张线稿保留了文物的外轮廓。",
      },
    ];

    render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(screen.getByAltText("线稿图")).toHaveAttribute(
      "src",
      "http://10.22.142.86:8081/minio/download/api/file-upload/file-expire/67ff6e17-e767-4bcd-a7d2-1f0dbc35c218.png",
    );
    expect(screen.getByText(/这张线稿保留了文物的外轮廓/)).toBeInTheDocument();
  });

  it("renders generated assistant image files", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "Here is the poster.",
        files: [
          {
            fileName: "poster.png",
            mimeType: "image/png",
            url: "https://cdn.example.test/poster.png",
            displayUrl: "https://cdn.example.test/poster.png",
            size: 0,
            status: "generated",
          },
        ],
      },
    ];

    render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(screen.getByAltText("poster.png")).toHaveAttribute("src", "https://cdn.example.test/poster.png");
  });

  it("hides assistant actions while a response is still streaming", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "partial answer",
        status: "streaming",
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(container.querySelector(".message-actions")).not.toBeInTheDocument();
    expect(screen.getByText("生成中")).toBeInTheDocument();
  });

  it("shows assistant actions after a response is complete", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "final answer",
        status: "completed",
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(container.querySelector(".message-actions")).toBeInTheDocument();
  });

  it("hides assistant actions after a response fails", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "request failed",
        status: "failed",
      },
    ];

    const { container } = render(
      <MessageList messages={messages} onSuggestion={vi.fn()} />,
    );

    expect(container.querySelector(".message-actions")).not.toBeInTheDocument();
    expect(screen.getByText("请求失败")).toBeInTheDocument();
  });

  it("renders uploaded user documents as a separate file card before the text bubble", () => {
    const messages: ChatMessage[] = [
      {
        id: "user_1",
        role: "user",
        content: "帮我完成心电特征提取研究现状章节，就像写一篇综述一样",
        files: [
          {
            fileName: "241330037-刘东阳-毕业论文初稿.docx",
            mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            url: "https://cdn.example.test/thesis.docx",
            displayUrl: "https://cdn.example.test/thesis.docx",
            size: 1024,
            status: "uploaded",
          },
        ],
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    const fileCard = screen.getByText("241330037-刘东阳-毕业论文初稿.docx").closest(".message-file");
    const messageBubble = screen.getByText(/帮我完成心电特征提取/).closest(".message-bubble");

    expect(fileCard).toBeInTheDocument();
    expect(screen.getByText("Document")).toBeInTheDocument();
    expect(fileCard?.compareDocumentPosition(messageBubble as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(container.querySelector(".message.user .message-files")).toBeInTheDocument();
  });

  it("renders uploaded user images as direct image previews", () => {
    const messages: ChatMessage[] = [
      {
        id: "user_1",
        role: "user",
        content: "帮我生成此物的线稿",
        files: [
          {
            fileName: "Bronze_Divine_Tree.png",
            mimeType: "image/png",
            url: "https://cdn.example.test/bronze.png",
            displayUrl: "https://cdn.example.test/bronze.png",
            size: 2048,
            status: "uploaded",
          },
        ],
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    const image = screen.getByAltText("Bronze_Divine_Tree.png");

    expect(image).toHaveClass("message-image-preview");
    expect(image).toHaveAttribute("src", "https://cdn.example.test/bronze.png");
    expect(container.querySelector(".message.user .message-file")).not.toBeInTheDocument();
    expect(screen.queryByText("Image")).not.toBeInTheDocument();
  });

  it("recovers compact markdown tables with stripped whitespace", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content:
          "##Hotel Recommendations|Hotel|Rating|Feature|Audience||------|------|------|----------||Dunhuang Lodge|4.8|Near dunes|Vacation||Dunhuang Hotel|4.7|Downtown|Family|---##Attractions|Spot|Rating|Highlight|Advice||------|------|------|----------||Mogao Caves|4.9|World heritage|Half day|---Tip: choose downtown for food.",
      },
    ];

    render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(screen.getByRole("heading", { level: 2, name: "Hotel Recommendations" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Attractions" })).toBeInTheDocument();
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getByText("Dunhuang Lodge")).toBeInTheDocument();
    expect(screen.getByText("Mogao Caves")).toBeInTheDocument();
    expect(screen.getByText(/Tip: choose downtown/)).toBeInTheDocument();
  });

  it("preserves assistant line breaks including escaped newline sequences", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "line one\\nline two\nline three",
      },
    ];

    const { container } = render(<MessageList messages={messages} onSuggestion={vi.fn()} />);

    expect(container.querySelectorAll(".message-content br")).toHaveLength(2);
    expect(screen.getByText(/line one/)).toBeInTheDocument();
    expect(screen.getByText(/line two/)).toBeInTheDocument();
    expect(screen.getByText(/line three/)).toBeInTheDocument();
  });

  it("renders trace markdown output as HTML and keeps its line breaks", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "done",
        traces: [
          {
            id: "think_1",
            type: "think",
            label: "thinking",
            content: "### Tool result\\n- param: `keyword`\\n- **result**: ok",
            status: "completed",
            order: 1,
          },
        ],
      },
    ];

    render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /thinking/ }));

    expect(screen.getByRole("heading", { level: 3, name: "Tool result" })).toBeInTheDocument();
    expect(screen.getByText("keyword")).toHaveProperty("tagName", "CODE");
    expect(screen.getByText("result")).toHaveProperty("tagName", "STRONG");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("recovers collapsed numbered markdown lists in trace output", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant_1",
        role: "assistant",
        content: "done",
        traces: [
          {
            id: "think_1",
            type: "think",
            label: "thinking",
            content: "Rules:1.first item2.second item",
            status: "completed",
            order: 1,
          },
        ],
      },
    ];

    render(<MessageList messages={messages} onSuggestion={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /thinking/ }));

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("first item")).toBeInTheDocument();
    expect(screen.getByText("second item")).toBeInTheDocument();
  });

  it("scrolls to the latest message when messages change", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: scrollTo,
    });

    const firstMessages: ChatMessage[] = [{ id: "user_1", role: "user", content: "hello" }];
    const nextMessages: ChatMessage[] = [
      ...firstMessages,
      { id: "assistant_1", role: "assistant", content: "world" },
    ];

    const { rerender } = render(<MessageList messages={firstMessages} onSuggestion={vi.fn()} />);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });

    scrollTo.mockClear();
    rerender(<MessageList messages={nextMessages} onSuggestion={vi.fn()} />);

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });
});
