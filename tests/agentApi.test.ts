import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_AGENT_ID,
  buildHttpErrorMessage,
  buildStreamRequest,
  buildUserMessage,
  createWanwuClient,
  extractAssistantDelta,
  extractGeneratedFiles,
  extractAssistantTrace,
  normalizeUploadedFile,
  parseSsePayload,
  readSseStream,
  hasInlineToolCallText,
  stripInlineToolCallsFromText,
  stripTraceMetadataFromText,
} from "../src/api/agentApi";
import { CREATIVE_AGENT_ID, RESEARCH_AGENT_ID } from "../src/config/agents";

describe("agentApi", () => {
  it("keeps plain text user messages simple", () => {
    const message = buildUserMessage("介绍一下秦始皇陵", []);

    expect(message.id).toMatch(/^msg_/);
    expect(message).toEqual({
      id: message.id,
      role: "user",
      content: "介绍一下秦始皇陵",
    });
  });

  it("adds image uploads as binary content", () => {
    const message = buildUserMessage("看看这张图", [
      {
        fileName: "terracotta.png",
        mimeType: "image/png",
        url: "https://example.test/terracotta.png",
        displayUrl: "blob:preview",
        size: 128,
      },
    ]);

    expect(message.content).toEqual([
      { type: "text", text: "看看这张图" },
      {
        type: "binary",
        mimeType: "image/png",
        url: "https://example.test/terracotta.png",
        fileName: "terracotta.png",
      },
    ]);
  });

  it("targets the documented OpenAPI agent chat endpoint", () => {
    const request = buildStreamRequest({
      agentId: DEFAULT_AGENT_ID,
      conversationId: "conv_1",
      prompt: "推荐一条文旅路线",
      files: [
        {
          fileName: "route.jpg",
          mimeType: "image/jpeg",
          url: "/uploads/route.jpg",
          displayUrl: "/uploads/route.jpg",
          size: 2048,
        },
      ],
      clientId: "client_1",
    });

    expect(request.url).toBe("/service/api/openapi/v1/agent/chat");
    expect(request.headers).toEqual({ "Content-Type": "application/json" });
    expect(request.headers).not.toHaveProperty("Authorization");
    expect(request.body).toEqual({
      uuid: "2059844409142284288",
      conversation_id: "conv_1",
      query: "推荐一条文旅路线",
      stream: true,
      file_info: [
        {
          fileName: "route.jpg",
          fileSize: 2048,
          fileUrl: "/uploads/route.jpg",
        },
      ],
    });
  });

  it("targets the creative generation agent with image input", () => {
    const request = buildStreamRequest({
      agentId: CREATIVE_AGENT_ID,
      prompt: "generate a cultural creative poster",
      files: [
        {
          fileId: "uploaded-reference.png",
          fileName: "reference.png",
          mimeType: "image/png",
          url: "https://example.test/uploads/reference.png",
          displayUrl: "blob:reference",
          size: 4096,
        },
      ],
    });

    expect(request.body).toEqual({
      uuid: "2059799402406481920",
      query: "generate a cultural creative poster",
      stream: true,
      file_info: [
        {
          fileName: "uploaded-reference.png",
          fileSize: 4096,
          fileUrl: "https://example.test/uploads/reference.png",
        },
      ],
    });
  });

  it("targets the research literature agent with the standard chat request", () => {
    const request = buildStreamRequest({
      agentId: RESEARCH_AGENT_ID,
      prompt: "检索近三年心电特征提取相关论文并生成综述",
    });

    expect(request.body).toEqual({
      uuid: "2066365063798722560",
      query: "检索近三年心电特征提取相关论文并生成综述",
      stream: true,
    });
  });

  it("extracts generated image files from Wanwu responses", () => {
    const files = extractGeneratedFiles(
      {
        code: 0,
        gen_file_url_list: [
          { output_file_url: "https://cdn.example.test/generated/poster.png?token=1" },
          { output_file_url: "https://cdn.example.test/generated/poster.png?token=1" },
        ],
        data: {
          gen_file_url_list: ["https://cdn.example.test/generated/copy.webp"],
        },
      },
      "assistant_1",
    );

    expect(files).toHaveLength(2);
    expect(files[0]).toMatchObject({
      id: "assistant_1_0_poster.png",
      fileName: "poster.png",
      mimeType: "image/png",
      url: "https://cdn.example.test/generated/poster.png?token=1",
      displayUrl: "https://cdn.example.test/generated/poster.png?token=1",
      status: "已生成",
    });
    expect(files[1]).toMatchObject({
      fileName: "copy.webp",
      mimeType: "image/webp",
    });
  });

  it("maps uploaded file data to the documented file_info shape", () => {
    expect(
      normalizeUploadedFile({
        fileId: "59bfaef5-8609-48ad-a69d-305fcd221e93.txt",
        fileName: "original.txt",
        mimeType: "text/plain",
        url: "http://minio-wanwu:9000/file-upload/file-expire/59bfaef5-8609-48ad-a69d-305fcd221e93.txt",
        displayUrl: "http://minio-wanwu:9000/file-upload/file-expire/59bfaef5-8609-48ad-a69d-305fcd221e93.txt",
        size: 1,
      }),
    ).toEqual({
      fileName: "59bfaef5-8609-48ad-a69d-305fcd221e93.txt",
      fileSize: 1,
      fileUrl: "http://minio-wanwu:9000/file-upload/file-expire/59bfaef5-8609-48ad-a69d-305fcd221e93.txt",
    });
  });

  it("does not pass browser preview URLs to the backend", () => {
    const request = buildStreamRequest({
      conversationId: "conv_1",
      prompt: "看看这张图",
      files: [
        {
          fileName: "local-preview.jpg",
          mimeType: "image/jpeg",
          url: "",
          displayUrl: "blob:http://localhost/local-preview",
          size: 2048,
          error: "上传失败",
        },
      ],
    });

    expect(request.body).toEqual({
      uuid: DEFAULT_AGENT_ID,
      conversation_id: "conv_1",
      query: "看看这张图",
      stream: true,
    });
  });

  it("omits conversation_id when the backend has not created one", () => {
    const request = buildStreamRequest({
      prompt: "单轮问答",
    });

    expect(request.body).toEqual({
      uuid: DEFAULT_AGENT_ID,
      query: "单轮问答",
      stream: true,
    });
  });

  it("uploads files through the documented OpenAPI file upload API and reads data.files", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({
        code: 0,
        msg: "",
        data: {
          files: [
            {
              fileName: "guide.pdf",
              fileId: "uploaded-guide.pdf",
              filePath: "http://minio-wanwu:9000/file-upload/file-expire/uploaded-guide.pdf",
              fileSize: 3,
            },
          ],
        },
      }),
    });

    const client = createWanwuClient({ fetchImpl, clientId: "client_1", baseUrl: "" });
    const file = new File([new Uint8Array([1, 2, 3])], "guide.pdf", { type: "application/pdf" });

    const uploaded = await client.uploadFile(file);

    expect(fetchImpl).toHaveBeenCalledWith(
      "/service/api/openapi/v1/file/upload/direct",
      expect.objectContaining({ method: "POST" }),
    );
    const uploadBody = fetchImpl.mock.calls[0][1]?.body as FormData;
    expect(uploadBody.get("files")).toBeInstanceOf(File);
    expect(uploadBody.get("isExpired")).toBe("0");
    expect(uploaded.fileId).toBe("uploaded-guide.pdf");
    expect(uploaded.fileName).toBe("guide.pdf");
    expect(uploaded.url).toBe("http://minio-wanwu:9000/file-upload/file-expire/uploaded-guide.pdf");
    expect(uploaded.displayUrl).toBe("http://minio-wanwu:9000/file-upload/file-expire/uploaded-guide.pdf");
    expect(uploaded.size).toBe(3);
  });

  it("turns Wanwu business errors into readable request failures", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ code: 300009, data: null, message: "获取URL失败" }),
    });

    const client = createWanwuClient({ fetchImpl, clientId: "client_1", baseUrl: "" });

    await expect(
      client.sendMessage({
        conversationId: "conv_1",
        prompt: "看看这张图",
        stream: false,
      }),
    ).rejects.toThrow("获取URL失败");
  });

  it("turns streamed Wanwu business errors into readable request failures", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response('data:{"code":300009,"message":"获取URL失败"}\n\n', {
        headers: { "content-type": "text/event-stream" },
      }),
    );

    const client = createWanwuClient({ fetchImpl, clientId: "client_1", baseUrl: "" });

    await expect(
      client.sendMessage({
        prompt: "看看这张图",
        stream: true,
      }),
    ).rejects.toThrow("获取URL失败");
  });

  it("parses stream responses as SSE even if the content type is JSON", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response('data:{"code":0,"message":"success","response":"第一段","finish":0}\n\n', {
        headers: { "content-type": "application/json" },
      }),
    );

    const deltas: string[] = [];
    const client = createWanwuClient({ fetchImpl, clientId: "client_1", baseUrl: "" });
    const event = await client.sendMessage({
      prompt: "你好",
      stream: true,
      onDelta(delta) {
        deltas.push(delta);
      },
    });

    expect(deltas).toEqual(["第一段"]);
    expect(event).toEqual({ code: 0, message: "success", response: "第一段", finish: 0 });
  });

  it("accepts Wanwu SSE response shapes", () => {
    const event = parseSsePayload('data: {"code":0,"response":"第一段","finish":0}\n\n');

    expect(event).toEqual({ code: 0, response: "第一段", finish: 0 });
    expect(extractAssistantDelta(event)).toBe("第一段");
    expect(extractAssistantDelta({ type: "TEXT_MESSAGE_CONTENT", delta: "第二段" })).toBe("第二段");
  });

  it("keeps non-main Wanwu stream events out of the assistant answer", () => {
    expect(
      extractAssistantDelta({
        code: 0,
        eventType: 6,
        response: "这是一段思考过程",
        eventData: { id: "think_1", name: "智能体思考" },
      }),
    ).toBe("");
    expect(
      extractAssistantDelta({
        code: 0,
        eventType: 2,
        response: "正在检索知识库",
        eventData: { id: "kb_1", name: "智能体知识库检索" },
      }),
    ).toBe("");
  });

  it("keeps main and sub-text Wanwu stream events in the assistant answer", () => {
    expect(extractAssistantDelta({ code: 0, eventType: 0, response: "正文" })).toBe("正文");
    expect(extractAssistantDelta({ code: 0, eventType: 20, response: "子会话正文" })).toBe("子会话正文");
    expect(extractAssistantDelta({ code: 0, response: "兼容旧响应" })).toBe("兼容旧响应");
  });

  it("keeps inline tool-call markers out of the assistant answer", () => {
    expect(
      extractAssistantDelta({
        code: 0,
        eventType: 0,
        response: '[TOOL_CALL] {tool => "tourism_scenic_spot_search", args => { --q "敦煌 酒店" --num 10 }} [/TOOL_CALL]',
      }),
    ).toBe("");
  });

  it("extracts inline tool-call markers from main stream events as tool traces", () => {
    const trace = extractAssistantTrace({
      code: 0,
      eventType: 0,
      response: '[TOOL_CALL] {tool => "tourism_scenic_spot_search", args => { --q "敦煌 酒店" --num 10 }} [/TOOL_CALL]',
      order: 3,
    });

    expect(trace).toEqual(
      expect.objectContaining({
        type: "tool",
        label: "工具 tourism_scenic_spot_search",
        status: "completed",
        order: 3,
      }),
    );
    expect(trace?.content).toContain("[TOOL_CALL]");
    expect(trace?.content).toContain('--q "敦煌 酒店" --num 10');
  });

  it("keeps minimax xml tool-call markers and pre-tool thinking out of the assistant answer", () => {
    const delta = extractAssistantDelta({
      code: 0,
      response:
        '正在查询。\n<minimax:tool_call><invoke name="travel_api-search_scenery"><parameter name="keyword">月牙泉 餐厅</parameter></invoke></minimax:tool_call>\n月牙泉附近有几家餐厅可以参考。',
    });

    expect(delta).not.toContain("正在查询。");
    expect(delta).toContain("月牙泉附近有几家餐厅可以参考。");
    expect(delta).not.toContain("minimax:tool_call");
    expect(delta).not.toContain("<invoke");
  });

  it("extracts minimax xml tool calls from main stream events as generic tool traces", () => {
    const trace = extractAssistantTrace({
      code: 0,
      response:
        '<minimax:tool_call><invoke name="travel_api-search_scenery"><parameter name="keyword">月牙泉 餐厅</parameter></invoke></minimax:tool_call>',
      order: 4,
    });

    expect(trace).toEqual(
      expect.objectContaining({
        type: "tool",
        label: "工具 travel_api-search_scenery",
        status: "completed",
        order: 4,
      }),
    );
    expect(trace?.content).toContain("<minimax:tool_call>");
    expect(trace?.content).toContain('<parameter name="keyword">月牙泉 餐厅</parameter>');
  });

  it("hides an incomplete minimax tool-call tail while streaming", () => {
    expect(
      stripInlineToolCallsFromText(
        '正在查询。\n<minimax:tool_call><invoke name="travel_api-search_scenery"><parameter name="keyword">月牙泉',
      ),
    ).toBe("");
  });

  it("keeps standalone invoke tool calls out of assistant text", () => {
    const raw = '正在查找。\n<invoke name="tool-res-search"><parameter name="keyword">月牙泉</parameter></invoke>';

    expect(stripInlineToolCallsFromText(raw)).toBe("");
    expect(hasInlineToolCallText(raw)).toBe(true);
  });

  it("keeps tool_call xml and pre-tool thinking out of assistant text", () => {
    const raw =
      '用户问的是在月牙泉附近有什么酒店。根据我的工作原则，我需要调用旅游景区榜单搜索工具。\n<tool_call> <tool name="travel_search_nearby" keyword="敦煌 月牙泉 酒店" type="酒店" city="敦煌"/> </tool_call>';

    expect(stripInlineToolCallsFromText(raw)).toBe("");
    expect(hasInlineToolCallText(raw)).toBe(true);

    const trace = extractAssistantTrace({ code: 0, eventType: 0, response: raw });
    expect(trace).toEqual(expect.objectContaining({ type: "tool", label: "工具 travel_search_nearby" }));
    expect(trace?.content).toContain("<tool_call>");
  });

  it("keeps compact persisted invoke tool calls out of assistant text", () => {
    const raw =
      '结果:\n\n<invokename="tool-res-search"><parametername="keyword">月牙泉</parameter>\n<parametername="type">餐厅</parameter>\n</invoke></';

    expect(stripInlineToolCallsFromText(raw)).toBe("");
    expect(hasInlineToolCallText(raw)).toBe(true);
  });

  it("extracts process traces from non-main Wanwu stream events", () => {
    expect(
      extractAssistantTrace({
        code: 0,
        detailId: "detail_1",
        order: 2,
        parentId: "parent_1",
        eventType: 6,
        response: "正在分析问题",
        eventData: { id: "think_1", name: "智能体思考", status: 1 },
      }),
    ).toEqual({
      id: "think_1",
      type: "think",
      label: "智能体思考",
      content: "正在分析问题",
      status: "running",
      order: 2,
      parentId: "parent_1",
    });
  });

  it("falls back to raw eventData text when trace response is empty", () => {
    const trace = extractAssistantTrace({
      code: 0,
      eventType: 3,
      eventData: {
        id: "tool_1",
        name: "工具 search_strategy",
        status: 2,
        input: { query_text: "敦煌三日游行程安排", days: 3 },
        output: "找到 2 条路线",
      },
    });

    expect(trace?.content).toContain('"input"');
    expect(trace?.content).toContain('"query_text": "敦煌三日游行程安排"');
    expect(trace?.content).toContain('"output": "找到 2 条路线"');
    expect(trace?.content).not.toContain("参数:");
  });

  it("ignores trace metadata-only eventData", () => {
    const trace = extractAssistantTrace({
      code: 0,
      eventType: 6,
      eventData: {
        id: "think_1",
        name: "智能体思考",
        status: 2,
        profile: "/v1/static/icon/agent-thinking-default-icon.png",
        timeCost: "383ms",
        errMessage: "",
      },
    });

    expect(trace).toEqual(
      expect.objectContaining({
        id: "think_1",
        type: "think",
        content: "",
      }),
    );
  });

  it("strips trace metadata JSON blocks from trace text", () => {
    expect(
      stripTraceMetadataFromText(
        '正在调用工具\n{\n  "profile": "/v1/static/icon/agent-tool-default-icon.png",\n  "timeCost": "",\n  "errMessage": ""\n}',
      ),
    ).toBe("正在调用工具");
  });

  it("strips BOM and leading whitespace before parsing Wanwu SSE data lines", () => {
    const event = parseSsePayload('\ufeff  data: {"code":0,"response":"第一段","finish":0}\n\n');

    expect(event).toEqual({ code: 0, response: "第一段", finish: 0 });
  });

  it("ignores empty Wanwu SSE data frames", () => {
    expect(parseSsePayload("data:\n\n")).toBeNull();
  });

  it("continues streaming after empty SSE data frames", async () => {
    const response = new Response(
      [
        "data:",
        "",
        'data:{"code":0,"response":"第一段","finish":0}',
        "",
        'data:{"code":0,"response":"第二段","finish":1}',
        "",
      ].join("\n"),
      { headers: { "content-type": "text/event-stream" } },
    );
    const deltas: string[] = [];

    const event = await readSseStream(response, {
      onDelta(delta) {
        deltas.push(delta);
      },
    });

    expect(deltas).toEqual(["第一段", "第二段"]);
    expect(event).toEqual({ code: 0, response: "第二段", finish: 1 });
  });

  it("reads multiple SSE events from text-only responses", async () => {
    const response = {
      body: undefined,
      text: async () =>
        [
          'data:{"code":0,"response":"第一段","finish":0}',
          "",
          'data:{"code":0,"response":"第二段","finish":1}',
          "",
        ].join("\n"),
    } as unknown as Response;
    const deltas: string[] = [];

    const event = await readSseStream(response, {
      onDelta(delta) {
        deltas.push(delta);
      },
    });

    expect(deltas).toEqual(["第一段", "第二段"]);
    expect(event).toEqual({ code: 0, response: "第二段", finish: 1 });
  });

  it("uses relative API URLs so Vite proxy can forward them", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ code: 0, response: "ok" }),
    });

    const client = createWanwuClient({ fetchImpl, clientId: "client_1", baseUrl: "" });
    await client.sendMessage({
      conversationId: "conv_1",
      prompt: "你好",
      stream: false,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "/service/api/openapi/v1/agent/chat",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("explains the static-server 501 failure", () => {
    expect(buildHttpErrorMessage(501, "Unsupported method ('POST')")).toContain("npm run dev");
  });

  it("explains missing or invalid API key failures without exposing a key", () => {
    const message = buildHttpErrorMessage(401, "unauthorized");

    expect(message).toContain("WANWU_API_KEY");
    expect(message).not.toContain("ww-");
  });
});
