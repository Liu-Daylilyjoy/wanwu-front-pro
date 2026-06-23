// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CREATIVE_DESIGN_PROMPT,
  CREATIVE_OUTLINE_PROMPT,
  CreativeWorkspace,
} from "../src/components/CreativeWorkspace";
import type { ChatMessage, UploadedFile } from "../src/types";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const sourceImage: UploadedFile = {
  fileName: "Bronze_Divine_Tree.png",
  mimeType: "image/png",
  url: "https://cdn.example.test/source.png",
  displayUrl: "https://cdn.example.test/source.png",
  size: 1024,
  status: "已上传",
};

const messages: ChatMessage[] = [
  {
    id: "assistant_1",
    role: "assistant",
    content: "线稿已生成。",
    files: [
      {
        fileName: "outline.png",
        mimeType: "image/png",
        url: "https://cdn.example.test/outline.png",
        displayUrl: "https://cdn.example.test/outline.png",
        size: 0,
        status: "已生成",
      },
    ],
  },
];

describe("CreativeWorkspace", () => {
  it("renders a turn validation message in the workspace", () => {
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
    expect(screen.getByText("请先上传图片").closest(".creative-toolbar")).toBeInTheDocument();
  });

  it("renders an image workspace with action buttons and no text input", () => {
    const onAction = vi.fn();

    render(
      <CreativeWorkspace
        files={[sourceImage]}
        isStreaming={false}
        messages={messages}
        onAction={onAction}
        onFileSelect={vi.fn()}
        onRemoveFile={vi.fn()}
      />,
    );

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "线稿生成" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "文创生成" })).toBeEnabled();
    expect(screen.getByAltText("Bronze_Divine_Tree.png")).toHaveAttribute("src", sourceImage.displayUrl);
    expect(screen.getByAltText("outline.png")).toHaveAttribute("src", "https://cdn.example.test/outline.png");

    fireEvent.click(screen.getByRole("button", { name: "线稿生成" }));
    fireEvent.click(screen.getByRole("button", { name: "文创生成" }));

    expect(onAction).toHaveBeenNthCalledWith(1, CREATIVE_OUTLINE_PROMPT);
    expect(onAction).toHaveBeenNthCalledWith(2, CREATIVE_DESIGN_PROMPT);
  });

  it("disables actions until an uploaded image is ready", () => {
    render(
      <CreativeWorkspace
        files={[{ ...sourceImage, url: "", status: "上传中" }]}
        isStreaming={false}
        messages={[]}
        onAction={vi.fn()}
        onFileSelect={vi.fn()}
        onRemoveFile={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "线稿生成" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "文创生成" })).toBeDisabled();
  });

  it("keeps the waiting result card concise without helper copy", () => {
    const { container } = render(
      <CreativeWorkspace
        files={[]}
        isStreaming={false}
        messages={[]}
        onAction={vi.fn()}
        onFileSelect={vi.fn()}
        onRemoveFile={vi.fn()}
      />,
    );

    const emptyCard = container.querySelector(".creative-result-empty");

    expect(emptyCard).toBeInTheDocument();
    expect(emptyCard?.querySelector("strong")).toBeInTheDocument();
    expect(emptyCard?.querySelector("span")).not.toBeInTheDocument();
  });

  it("extracts result images from markdown output instead of showing raw markdown", () => {
    render(
      <CreativeWorkspace
        files={[sourceImage]}
        isStreaming={false}
        messages={[
          {
            id: "assistant_markdown",
            role: "assistant",
            content:
              "##线稿图生成完成![线稿图](https://cdn.example.test/generated/line-\n\nart.png)---###线稿保留说明\n这是一张线稿。",
          },
        ]}
        onAction={vi.fn()}
        onFileSelect={vi.fn()}
        onRemoveFile={vi.fn()}
      />,
    );

    expect(screen.getByAltText("线稿图")).toHaveAttribute("src", "https://cdn.example.test/generated/line-art.png");
    expect(screen.getByRole("heading", { level: 2, name: "线稿图生成完成" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "线稿保留说明" })).toBeInTheDocument();
    expect(screen.queryByText(/!\[线稿图]/)).not.toBeInTheDocument();
  });
});
