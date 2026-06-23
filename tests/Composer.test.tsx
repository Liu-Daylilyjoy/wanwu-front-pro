// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Composer } from "../src/components/Composer";
import { CREATIVE_AGENT_ID, DEFAULT_AGENT_ID, RESEARCH_AGENT_ID } from "../src/config/agents";

const defaultProps = {
  value: "",
  files: [],
  isStreaming: false,
  onAgentChange: vi.fn(),
  onChange: vi.fn(),
  onFileSelect: vi.fn(),
  onRemoveFile: vi.fn(),
  onSend: vi.fn(),
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Composer", () => {
  it("renders a turn validation message near the composer", () => {
    const { container } = render(
      <Composer
        {...defaultProps}
        activeAgentId={DEFAULT_AGENT_ID}
        error="文件尚未上传完成"
      />,
    );

    expect(container.querySelector(".composer-error")).toHaveTextContent(
      "文件尚未上传完成",
    );
  });

  it("accepts document files for the default knowledge agent", () => {
    const { container } = render(<Composer {...defaultProps} activeAgentId={DEFAULT_AGENT_ID} />);
    const input = container.querySelector('input[type="file"]');

    expect(input).toHaveAttribute("accept", expect.stringContaining(".pdf"));
  });

  it("accepts image files for the creative generation agent", () => {
    const { container } = render(<Composer {...defaultProps} activeAgentId={CREATIVE_AGENT_ID} />);
    const input = container.querySelector('input[type="file"]');

    expect(input).toHaveAttribute("accept", expect.stringContaining("image/png"));
    expect(input).toHaveAttribute("accept", expect.stringContaining(".webp"));
  });

  it("accepts document files for the research literature agent", () => {
    const { container } = render(<Composer {...defaultProps} activeAgentId={RESEARCH_AGENT_ID} />);
    const input = container.querySelector('input[type="file"]');

    expect(input).toHaveAttribute("accept", expect.stringContaining(".pdf"));
    expect(input).toHaveAttribute("accept", expect.stringContaining(".docx"));
  });

  it("calls onSend without forwarding the click event", () => {
    const onSend = vi.fn();
    const { container } = render(
      <Composer {...defaultProps} activeAgentId={DEFAULT_AGENT_ID} value="hello" onSend={onSend} />,
    );
    const sendButton = container.querySelector(".icon-button.send");

    expect(sendButton).toBeInTheDocument();
    fireEvent.click(sendButton as HTMLButtonElement);

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith();
  });
});
