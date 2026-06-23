// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("App Assistant Turn integration", () => {
  it("does not repeat a request when Wanwu returns traces without a final answer", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          'data:{"code":0,"eventType":6,"response":"thinking","eventData":{"id":"trace_1","name":"thinking","status":2}}\n\n',
          { headers: { "content-type": "text/event-stream" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 0, response: "" }), {
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchImpl);
    vi.resetModules();
    const { App } = await import("../src/App");
    const { container } = render(<App />);

    fireEvent.change(container.querySelector("textarea") as HTMLTextAreaElement, {
      target: { value: "hello" },
    });
    fireEvent.click(container.querySelector(".icon-button.send") as HTMLButtonElement);

    expect(await screen.findByText("未返回最终回答")).toBeInTheDocument();
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
  });
});
