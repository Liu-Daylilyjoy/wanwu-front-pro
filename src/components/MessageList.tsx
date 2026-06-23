import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  BrainCircuit,
  ChevronDown,
  Copy,
  Database,
  FileText,
  MessagesSquare,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Wrench,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  extractInlineToolCallTracesFromText,
  stripInlineToolCallsFromText,
  stripTraceMetadataFromText,
} from "../api/agentApi";
import type { AssistantTrace, ChatMessage, MessageStatus, TraceStatus } from "../types";

interface MessageListProps {
  messages: ChatMessage[];
  onSuggestion: (value: string) => void;
}

export function MessageList({ messages, onSuggestion }: MessageListProps) {
  const listRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !messages.length) return;

    const scrollToBottom = () => {
      if (typeof list.scrollTo === "function") {
        list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
        return;
      }

      list.scrollTop = list.scrollHeight;
    };
    const requestFrame = window.requestAnimationFrame ?? ((callback: FrameRequestCallback) => window.setTimeout(callback, 0));
    const cancelFrame = window.cancelAnimationFrame ?? window.clearTimeout;
    const frame = requestFrame(scrollToBottom);

    return () => cancelFrame(frame);
  }, [messages]);

  if (!messages.length) {
    return (
      <section className="message-area" aria-live="polite" ref={listRef}>
        <div className="empty-state">
          <div className="empty-badge">文旅</div>
          <h3>今天想探索哪里？</h3>
          <div className="suggestions">
            {["推荐一条西安三日文旅路线", "介绍一下故宫的代表性文创", "这张图片可能是什么文物？"].map((item) => (
              <button key={item} type="button" onClick={() => onSuggestion(item)}>
                {item}
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="message-area" aria-live="polite" ref={listRef}>
      {messages.map((message) => {
        const displayContent = formatDisplayMessageContent(message);
        const displayTraces = getDisplayTraces(message);
        const finalContent = getFinalDisplayContent(message, displayContent, displayTraces);
        const statusLabel = getMessageStatusLabel(message.status);
        const canShowActions = message.role === "assistant" && Boolean(finalContent) && isAssistantMessageComplete(message);

        return (
          <article className={`message ${message.role}`} key={message.id}>
            <div className="message-avatar">{message.role === "user" ? "你" : "AI"}</div>
            <div className="message-stack">
              {message.role === "user" && Boolean(message.files?.length) && <MessageFiles files={message.files || []} />}
              {(message.role !== "user" || finalContent || message.status) && (
                <div className="message-bubble">
                  {message.role === "assistant" && Boolean(displayTraces.length) && (
                    <TraceStack traces={displayTraces} isMessageActive={isProcessActive(message)} />
                  )}
                  <MessageContent message={message} content={finalContent} />
                  {message.role === "assistant" && Boolean(message.files?.length) && <MessageFiles files={message.files || []} />}
                  {statusLabel && <span className="message-status">{statusLabel}</span>}
                  {canShowActions && (
                    <div className="message-actions" aria-label="消息操作">
                      <button type="button" aria-label="点赞" title="点赞">
                        <ThumbsUp aria-hidden="true" />
                      </button>
                      <button type="button" aria-label="点踩" title="点踩">
                        <ThumbsDown aria-hidden="true" />
                      </button>
                      <button type="button" aria-label="复制" title="复制" onClick={() => navigator.clipboard?.writeText(finalContent)}>
                        <Copy aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}

function MessageFiles({ files }: { files: NonNullable<ChatMessage["files"]> }) {
  return (
    <div className="message-files">
      {files.map((file) =>
        file.mimeType.startsWith("image/") ? (
          <img
            alt={file.fileName}
            className="message-image-preview"
            key={`${file.fileName}-${file.displayUrl || file.url}`}
            src={file.displayUrl || file.url}
          />
        ) : (
          <div className="message-file" key={`${file.fileName}-${file.displayUrl || file.url}`}>
            <span className="message-file-preview">
              <FileText aria-hidden="true" />
            </span>
            <span className="message-file-meta">
              <strong>{file.fileName}</strong>
              <span>{getFileKindLabel(file)}</span>
            </span>
          </div>
        ),
      )}
    </div>
  );
}

function MessageContent({ message, content }: { message: ChatMessage; content: string }) {
  if (!content) return <div className="message-content" />;

  if (message.role !== "assistant") {
    return <div className="message-content">{content}</div>;
  }

  return <MarkdownBlock className="message-content markdown-content" content={content} />;
}

function formatMessageContent(message: ChatMessage) {
  if (Array.isArray(message.content)) {
    return message.content
      .filter((part): part is { type: "text"; text: string } => part.type === "text")
      .map((part) => part.text)
      .join("\n");
  }

  return message.content;
}

function formatDisplayMessageContent(message: ChatMessage) {
  const content = formatMessageContent(message);
  return message.role === "assistant" ? stripInlineToolCallsFromText(content) : content;
}

function getDisplayTraces(message: ChatMessage) {
  const traces = message.traces || [];
  if (message.role !== "assistant") return traces;

  const inlineTraces = extractInlineToolCallTracesFromText(formatMessageContent(message), {
    idPrefix: `tool-inline-${message.id}`,
  });
  if (!inlineTraces.length) return traces;

  return [...traces, ...inlineTraces.filter((inlineTrace) => !hasEquivalentTrace(traces, inlineTrace))];
}

function getFinalDisplayContent(message: ChatMessage, content: string, traces: AssistantTrace[]) {
  if (message.role !== "assistant") return content;
  if (content.trim() || isProcessActive(message) || !traces.length) return content;

  return "智能体已完成思考或工具调用，但本次接口没有返回最终回答。请稍后重试，或联系后端检查该智能体的工具执行配置。";
}

function hasEquivalentTrace(traces: AssistantTrace[], next: AssistantTrace) {
  return traces.some(
    (trace) =>
      trace.id === next.id || (trace.type === next.type && trace.label === next.label && trace.content === next.content),
  );
}

function TraceStack({ traces, isMessageActive }: { traces: AssistantTrace[]; isMessageActive: boolean }) {
  const orderedTraces = [...traces].sort(sortTraceByOrder);
  const latestTraceId = isMessageActive ? orderedTraces[orderedTraces.length - 1]?.id : "";

  return (
    <div className="trace-stack" aria-label="智能体思考过程">
      {orderedTraces.map((trace) => (
        <TraceCard
          trace={trace}
          autoOpen={isTraceActive(trace) || trace.id === latestTraceId}
          key={trace.id}
        />
      ))}
    </div>
  );
}

function TraceCard({ trace, autoOpen }: { trace: AssistantTrace; autoOpen: boolean }) {
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(autoOpen);
  const Icon = getTraceIcon(trace.type);
  const title = getTraceTitle(trace);

  useEffect(() => {
    setIsOpen(autoOpen);
  }, [autoOpen, trace.id]);

  return (
    <section className={`trace-card trace-${trace.type} ${isOpen ? "is-open" : ""}`} data-open={isOpen}>
      <button
        className="trace-card-summary"
        type="button"
        aria-controls={panelId}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((value) => !value)}
      >
        <span className="trace-card-title">
          <span className="trace-card-icon" aria-hidden="true">
            <Icon />
          </span>
          <span>{title}</span>
          {trace.status && <em>{getTraceStatusLabel(trace.status)}</em>}
        </span>
        <ChevronDown className="trace-chevron" aria-hidden="true" />
      </button>
      <div className="trace-card-body-shell" id={panelId}>
        <div className="trace-card-body">
          <div className="trace-card-content">
            <TraceRawContent trace={trace} />
          </div>
        </div>
      </div>
    </section>
  );
}

function TraceRawContent({ trace }: { trace: AssistantTrace }) {
  const trimmed = stripTraceMetadataFromText(trace.content);
  if (!trimmed) return <p className="trace-empty">暂无过程内容</p>;
  if (trace.type === "tool") return <ToolTraceContent content={trimmed} />;
  return <MarkdownBlock className="trace-markdown-content markdown-content" content={trimmed} />;
}

function ToolTraceContent({ content }: { content: string }) {
  const sections = getToolTraceSections(content);

  return (
    <div className="tool-trace-panel">
      {sections.map((section) => (
        <section className="tool-trace-section" key={section.title}>
          <div className="tool-section-header">
            <span>{section.title}：</span>
            <button type="button" onClick={() => navigator.clipboard?.writeText(section.value)}>
              复制
            </button>
          </div>
          <ToolCodeBlock value={section.value} />
        </section>
      ))}
    </div>
  );
}

function ToolCodeBlock({ value }: { value: string }) {
  const formatted = formatToolCodeValue(value);
  const lines = formatted.split("\n");
  const isJson = isJsonLike(formatted);

  return (
    <pre className="tool-code-block">
      <code>
        {lines.map((line, index) => (
          <span className="tool-code-line" key={`${index}-${line}`}>
            <span className="tool-line-number">{index + 1}</span>
            <span className="tool-code-text">{isJson ? renderJsonLine(line) : line || " "}</span>
          </span>
        ))}
      </code>
    </pre>
  );
}

function getToolTraceSections(content: string) {
  const parsed = parseToolTraceContent(content);
  const sections: Array<{ title: string; value: string }> = [];

  if (parsed.params) sections.push({ title: "工具参数", value: parsed.params });
  if (parsed.result) sections.push({ title: "工具调用结果", value: parsed.result });
  if (!sections.length) sections.push({ title: "工具调用结果", value: content });

  return sections;
}

function parseToolTraceContent(content: string) {
  const json = parseLooseJson(content);
  if (isRecordValue(json)) {
    const params = pickToolValue(json, ["input", "inputs", "params", "parameters", "arguments", "args", "query", "request"]);
    const result = pickToolValue(json, ["output", "outputs", "result", "results", "response", "data", "observation"]);
    return {
      params: typeof params === "undefined" ? parseToolParamsFromMarkup(content) : stringifyToolValue(params),
      result: typeof result === "undefined" ? undefined : stringifyToolValue(result),
    };
  }

  const labeled = parseLabeledToolSections(content);
  if (labeled.params || labeled.result) return labeled;

  return {
    params: parseToolParamsFromMarkup(content),
    result: undefined,
  };
}

function parseLabeledToolSections(content: string) {
  const clean = stripToolCodeFences(content);
  const params = matchToolSection(
    clean,
    /(?:工具参数|参数|tool\s*parameters?|params?|arguments?|args)\s*[:：]\s*/i,
    /(?:工具调用结果|工具结果|调用结果|结果|tool\s*results?|results?)\s*[:：]\s*/i,
  );
  const result = matchToolSection(clean, /(?:工具调用结果|工具结果|调用结果|结果|tool\s*results?|results?)\s*[:：]\s*/i);

  return {
    params: params ? stringifyToolValue(parseLooseJson(params) ?? params) : undefined,
    result: result ? stringifyToolValue(parseLooseJson(result) ?? result) : undefined,
  };
}

function matchToolSection(content: string, startPattern: RegExp, endPattern?: RegExp) {
  const start = startPattern.exec(content);
  if (!start) return undefined;

  const startIndex = start.index + start[0].length;
  const rest = content.slice(startIndex);
  const end = endPattern?.exec(rest);
  return stripToolCodeFences((end ? rest.slice(0, end.index) : rest).trim());
}

function parseToolParamsFromMarkup(content: string) {
  const toolAttrs = content.match(/<tool\b([^>]*)\/?>/i)?.[1];
  if (toolAttrs) {
    const attrs = parseXmlAttributes(toolAttrs);
    const { name: _name, ...params } = attrs;
    if (Object.keys(params).length) return stringifyToolValue(params);
  }

  const invokeParams = [...content.matchAll(/<parameter\b[^>]*\bname\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/parameter>/gi)];
  if (invokeParams.length) {
    return stringifyToolValue(Object.fromEntries(invokeParams.map((match) => [match[1], stripToolCodeFences(match[2].trim())])));
  }

  const bracketArgs = content.match(/args?\s*=>\s*\{([\s\S]*?)\}/i)?.[1];
  if (bracketArgs) {
    return stringifyToolValue(parseCliLikeArgs(bracketArgs) || bracketArgs.trim());
  }

  return undefined;
}

function parseXmlAttributes(value: string) {
  return Object.fromEntries([...value.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map((match) => [match[1], match[2]]));
}

function parseCliLikeArgs(value: string) {
  const matches = [...value.matchAll(/--?([\w-]+)\s+(?:"([^"]*)"|'([^']*)'|([^\s]+))/g)];
  if (!matches.length) return undefined;
  return Object.fromEntries(matches.map((match) => [match[1], match[2] ?? match[3] ?? match[4] ?? ""]));
}

function pickToolValue(value: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    if (typeof value[key] !== "undefined") return value[key];
  }
  return undefined;
}

function stringifyToolValue(value: unknown) {
  if (typeof value === "string") {
    const parsed = parseLooseJson(value);
    if (typeof parsed !== "undefined") return stringifyToolValue(parsed);
    return stripToolCodeFences(value.trim());
  }

  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === null) return "null";
  return JSON.stringify(value, null, 2);
}

function stripToolCodeFences(value: string) {
  return value
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();
}

function parseLooseJson(value: string) {
  const clean = stripToolCodeFences(value).trim();
  if (!clean || !/^[{[]/.test(clean)) return undefined;

  try {
    return JSON.parse(clean);
  } catch {
    return undefined;
  }
}

function formatToolCodeValue(value: string) {
  const parsed = parseLooseJson(value);
  if (typeof parsed !== "undefined") return JSON.stringify(parsed, null, 2);
  return value.trim();
}

function isJsonLike(value: string) {
  return /^[\s]*[{[]/.test(value);
}

function renderJsonLine(line: string) {
  const nodes: ReactNode[] = [];
  const tokenPattern = /("(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|true|false|null|-?\d+(?:\.\d+)?)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(line)) !== null) {
    if (match.index > lastIndex) nodes.push(line.slice(lastIndex, match.index));
    const token = match[0];
    const isKey = /^\s*:/.test(line.slice(match.index + token.length));
    nodes.push(
      <span className={getJsonTokenClass(token, isKey)} key={`${match.index}-${token}`}>
        {token}
      </span>,
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) nodes.push(line.slice(lastIndex));
  return nodes.length ? nodes : " ";
}

function getJsonTokenClass(token: string, isKey: boolean) {
  if (token.startsWith('"')) return isKey ? "json-key" : "json-string";
  if (/^-?\d/.test(token)) return "json-number";
  return "json-literal";
}

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function MarkdownBlock({ className, content }: { className: string; content: string }) {
  return (
    <div className={className}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{prepareMarkdownContent(content)}</ReactMarkdown>
    </div>
  );
}

function prepareMarkdownContent(content: string) {
  return preserveMarkdownLineBreaks(normalizeMarkdownStructure(content));
}

function normalizeMarkdownStructure(content: string) {
  const basic = content
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\|---(?=#{1,6}\s*\S)/g, "|\n\n---\n\n")
    .replace(/\|---(?=[^\n|#-]\S*)/g, "|\n\n---\n\n")
    .replace(/---(?=#{1,6}\s*\S)/g, "---\n\n")
    .replace(/([^\n#])(\s*#{1,6})(?=[^\s#])/g, "$1\n$2 ")
    .replace(/^(#{1,6})(?=[^\s#])/gm, "$1 ");

  const normalized = normalizeCompactMarkdownTables(basic)
    .replace(/([:：])\s*(?=[1-9]\d*[.、][^\d\s])/g, "$1\n")
    .replace(/([^\n\s])([1-9]\d*[.、])(?=[^\d\s])/g, "$1\n$2")
    .replace(/(^|\n)([1-9]\d*)、(?=\S)/g, "$1$2. ")
    .replace(/(^|\n)([1-9]\d*\.)\s*(?=[^\d\s])/g, "$1$2 ");

  return repairMarkdownResourceTargets(normalized);
}

function repairMarkdownResourceTargets(content: string) {
  const normalized = content.replace(/\\n/g, "\n").replace(/\r\n/g, "\n");

  return normalized.replace(/(!?\[[^\]\n]*\]\()([\s\S]*?)(\))/g, (match, prefix: string, target: string, suffix: string) => {
    const repairedTarget = repairMarkdownTarget(target);
    return repairedTarget ? `${prefix}${repairedTarget}${suffix}` : match;
  });
}

function repairMarkdownTarget(target: string) {
  const trimmed = target.trim();
  if (!trimmed) return target;

  const isAngleWrapped = trimmed.startsWith("<") && trimmed.endsWith(">");
  const value = isAngleWrapped ? trimmed.slice(1, -1) : trimmed;
  if (!/\s/.test(value)) return target;

  const repaired = value.replace(/\s+/g, "");
  if (!isRepairableMarkdownUrl(repaired)) return target;

  return isAngleWrapped ? `<${repaired}>` : repaired;
}

function isRepairableMarkdownUrl(value: string) {
  return /^(https?:\/\/|\/|\.\/|\.\.\/|data:image\/)/i.test(value);
}

function normalizeCompactMarkdownTables(content: string) {
  if (!content.includes("|")) return content;

  return content.replace(
    /(^|\n)(#{1,6}\s+[^\n|]+)(\|[\s\S]*?\|\|[\s\S]*?)(?=\n\n---\n\n|\n#{1,6}\s|$)/g,
    (_match: string, prefix: string, heading: string, table: string) => {
      const rows = table
        .split("||")
        .map((row) => row.trim())
        .filter(Boolean)
        .map((row) => {
          const withStart = row.startsWith("|") ? row : `|${row}`;
          return withStart.endsWith("|") ? withStart : `${withStart}|`;
        });

      return `${prefix}${heading}\n${rows.join("\n")}`;
    },
  );
}

function normalizeCollapsedMarkdown(content: string) {
  return content
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/([:：])\s*(?=[1-9]\d*[.、][^\d\s])/g, "$1\n")
    .replace(/([^\n\s])([1-9]\d*[.、])(?=[^\d\s])/g, "$1\n$2")
    .replace(/(^|\n)([1-9]\d*)、(?=\S)/g, "$1$2. ")
    .replace(/(^|\n)([1-9]\d*\.)\s*(?=\S)/g, "$1$2 ")
    .replace(/([^\n#])(\s*#{1,6}\s+)/g, "$1\n$2")
    .replace(/([^\n])(```|~~~)/g, "$1\n$2");
}

function preserveMarkdownLineBreaks(content: string) {
  const lines = content.split("\n");
  let isInFence = false;

  return lines
    .map((line, index) => {
      const isFenceLine = /^\s*(```|~~~)/.test(line);
      const wasInFence = isInFence;

      if (isFenceLine) {
        isInFence = !isInFence;
      }

      if (index === lines.length - 1 || wasInFence || isFenceLine || isMarkdownTableLine(line) || !line.trim()) {
        return line;
      }

      if (line.endsWith("  ") || line.endsWith("\\")) {
        return line;
      }

      return `${line}  `;
    })
    .join("\n");
}

function isMarkdownTableLine(line: string) {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.includes("|", 1);
}

function isProcessActive(message: ChatMessage) {
  return (
    message.status === "pending" ||
    message.status === "streaming" ||
    Boolean(message.traces?.some((trace) => trace.status === "running"))
  );
}

function isAssistantMessageComplete(message: ChatMessage) {
  return (
    !isProcessActive(message) &&
    (!message.status || message.status === "completed")
  );
}

function isTraceActive(trace: AssistantTrace) {
  return trace.status === "running";
}

function getMessageStatusLabel(status: MessageStatus | undefined) {
  switch (status) {
    case "pending":
      return "思考中";
    case "streaming":
      return "生成中";
    case "incomplete":
      return "未返回最终回答";
    case "cancelled":
      return "已取消";
    case "failed":
      return "请求失败";
    default:
      return "";
  }
}

function getTraceStatusLabel(status: TraceStatus) {
  switch (status) {
    case "running":
      return "进行中";
    case "completed":
      return "已完成";
    case "failed":
      return "失败";
  }
}

function sortTraceByOrder(left: AssistantTrace, right: AssistantTrace) {
  return (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER);
}

function getFileExtension(fileName: string) {
  const extension = fileName.split(".").pop();
  return extension ? extension.slice(0, 4).toUpperCase() : "FILE";
}

function getFileKindLabel(file: NonNullable<ChatMessage["files"]>[number]) {
  if (file.mimeType.startsWith("image/")) return "Image";
  if (file.mimeType.includes("pdf")) return "PDF";
  if (file.mimeType.includes("spreadsheet") || /\.(xlsx|csv)$/i.test(file.fileName)) return "Spreadsheet";
  if (file.mimeType.includes("presentation") || /\.pptx$/i.test(file.fileName)) return "Presentation";
  if (file.mimeType.includes("word") || /\.(doc|docx)$/i.test(file.fileName)) return "Document";
  return getFileExtension(file.fileName);
}

function getTraceTitle(trace: AssistantTrace) {
  if (trace.type !== "tool") return trace.label;
  return trace.label.replace(/^(工具|tool)\s+/i, "").trim() || trace.label;
}

function getTraceIcon(type: AssistantTrace["type"]) {
  switch (type) {
    case "think":
      return BrainCircuit;
    case "knowledge":
      return Database;
    case "tool":
      return Wrench;
    case "skill":
      return Sparkles;
    case "subAgent":
      return MessagesSquare;
    default:
      return FileText;
  }
}
