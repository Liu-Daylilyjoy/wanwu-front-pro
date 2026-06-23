import { ImageUp, Loader2, PencilLine, RefreshCw, Sparkles, Upload, X } from "lucide-react";
import { useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { isUploadedFileReady } from "../api/agentApi";
import { AGENTS, CREATIVE_AGENT_ID, IMAGE_FILE_ACCEPT } from "../config/agents";
import type { ChatMessage, UploadedFile } from "../types";
import { AgentSelector } from "./AgentSelector";

export const CREATIVE_OUTLINE_PROMPT = "请基于上传图片生成此物的线稿图，并简要说明线稿保留的主要轮廓、结构线和装饰细节。";
export const CREATIVE_DESIGN_PROMPT = "请基于上传图片生成文创设计图，并简要说明设计理念、适合的文创载体和视觉元素。";

interface CreativeWorkspaceProps {
  activeAgentId?: string;
  error?: string;
  files: UploadedFile[];
  isStreaming: boolean;
  messages: ChatMessage[];
  onAction: (prompt: string) => void;
  onAgentChange?: (agentId: string) => void;
  onFileSelect: (files: File[]) => void;
  onRemoveFile: (file: UploadedFile) => void;
}

export function CreativeWorkspace({
  activeAgentId = CREATIVE_AGENT_ID,
  error,
  files,
  isStreaming,
  messages,
  onAction,
  onAgentChange,
  onFileSelect,
  onRemoveFile,
}: CreativeWorkspaceProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const sourceImage = getSourceImage(files, messages);
  const result = getLatestCreativeResult(messages);
  const resultText = getMessageText(result);
  const resultImage = result?.files?.find((file) => file.mimeType.startsWith("image/")) || extractMarkdownImage(resultText);
  const resultDescription = prepareCreativeResultMarkdown(resultText);
  const pendingSource = files.find((file) => file.mimeType.startsWith("image/"));
  const canRun = Boolean(sourceImage && isUploadedFileReady(sourceImage) && !isStreaming);

  function selectImage(nextFiles: File[]) {
    const image = nextFiles.find((file) => file.type.startsWith("image/"));
    if (image) onFileSelect([image]);
  }

  return (
    <section className="creative-workspace" aria-label="文创生成工作台">
      <div className="creative-toolbar">
        <AgentSelector agents={AGENTS} activeAgentId={activeAgentId} onChange={onAgentChange || (() => undefined)} />
        {error && (
          <p className="creative-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="creative-board">
        <section className="creative-panel">
          <div className="creative-panel-header">
            <span>上传文物图片</span>
            {sourceImage && (
              <button className="creative-panel-action" type="button" onClick={() => fileRef.current?.click()}>
                <RefreshCw aria-hidden="true" />
                更换图片
              </button>
            )}
          </div>

          <div className="creative-canvas is-source">
            {sourceImage ? (
              <>
                <img alt={sourceImage.fileName} src={sourceImage.displayUrl || sourceImage.url} />
                {pendingSource?.error && <p className="creative-file-error">{pendingSource.error}</p>}
                {pendingSource && !isUploadedFileReady(pendingSource) && !pendingSource.error && (
                  <p className="creative-file-status">
                    <Loader2 aria-hidden="true" />
                    {pendingSource.status || "上传中"}
                  </p>
                )}
                {pendingSource && (
                  <button
                    className="creative-remove-image"
                    type="button"
                    aria-label={`移除 ${pendingSource.fileName}`}
                    onClick={() => onRemoveFile(pendingSource)}
                  >
                    <X aria-hidden="true" />
                  </button>
                )}
              </>
            ) : (
              <button className="creative-upload-empty" type="button" onClick={() => fileRef.current?.click()}>
                <ImageUp aria-hidden="true" />
                <strong>选择一张文物图片</strong>
                <span>支持 PNG、JPG、WEBP</span>
              </button>
            )}
          </div>

          <input
            accept={IMAGE_FILE_ACCEPT}
            hidden
            ref={fileRef}
            type="file"
            onChange={(event) => {
              selectImage(Array.from(event.target.files || []));
              event.target.value = "";
            }}
          />

          <div className="creative-actions">
            <button type="button" className="creative-button outline" disabled={!canRun} onClick={() => onAction(CREATIVE_OUTLINE_PROMPT)}>
              <PencilLine aria-hidden="true" />
              线稿生成
            </button>
            <button type="button" className="creative-button design" disabled={!canRun} onClick={() => onAction(CREATIVE_DESIGN_PROMPT)}>
              <Sparkles aria-hidden="true" />
              文创生成
            </button>
          </div>

          {!sourceImage && (
            <button className="creative-secondary-upload" type="button" onClick={() => fileRef.current?.click()}>
              <Upload aria-hidden="true" />
              上传图片
            </button>
          )}
        </section>

        <section className="creative-panel">
          <div className="creative-panel-header">
            <span>生成结果</span>
            {isStreaming && <em>生成中</em>}
          </div>
          <div className="creative-canvas is-result">
            {resultImage ? (
              <img alt={resultImage.fileName} src={resultImage.displayUrl || resultImage.url} />
            ) : (
              <div className="creative-result-empty">
                <Sparkles aria-hidden="true" />
                <strong>{isStreaming ? "正在生成结果" : "等待生成"}</strong>
              </div>
            )}
          </div>
          {resultDescription && (
            <div className="creative-result-text markdown-content">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{resultDescription}</ReactMarkdown>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

function getSourceImage(files: UploadedFile[], messages: ChatMessage[]) {
  return (
    files.find((file) => file.mimeType.startsWith("image/")) ||
    [...messages]
      .reverse()
      .find((message) => message.role === "user" && message.files?.some((file) => file.mimeType.startsWith("image/")))
      ?.files?.find((file) => file.mimeType.startsWith("image/"))
  );
}

function getLatestCreativeResult(messages: ChatMessage[]) {
  return [...messages]
    .reverse()
    .find((message) => message.role === "assistant" && (Boolean(message.files?.length) || Boolean(getMessageText(message).trim()) || Boolean(message.status)));
}

function getMessageText(message?: ChatMessage) {
  if (!message) return "";
  if (typeof message.content === "string") return message.content;

  return message.content
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("\n");
}

function extractMarkdownImage(content: string): UploadedFile | undefined {
  const image = getMarkdownImageMatch(content);
  if (!image) return undefined;

  return {
    fileName: image.alt || getFileNameFromUrl(image.url) || "generated-image",
    mimeType: inferImageMimeType(image.url),
    url: image.url,
    displayUrl: image.url,
    size: 0,
    status: "已生成",
  };
}

function prepareCreativeResultMarkdown(content: string) {
  return normalizeCreativeMarkdown(stripMarkdownImages(content)).trim();
}

function normalizeCreativeMarkdown(content: string) {
  return repairMarkdownResourceTargets(content)
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/---(?=#{1,6}\s*\S)/g, "\n\n---\n\n")
    .replace(/([^\n#])(\s*#{1,6})(?=[^\s#])/g, "$1\n$2 ")
    .replace(/^(#{1,6})(?=[^\s#])/gm, "$1 ");
}

function stripMarkdownImages(content: string) {
  return repairMarkdownResourceTargets(content)
    .replace(/!\[[^\]\n]*\]\([^)]*\)/g, "")
    .replace(/\n{3,}/g, "\n\n");
}

function getMarkdownImageMatch(content: string) {
  const repaired = repairMarkdownResourceTargets(content);
  const match = repaired.match(/!\[([^\]\n]*)\]\(([^)\s]+)\)/);
  if (!match) return null;

  return {
    alt: match[1].trim(),
    url: match[2].trim(),
  };
}

function repairMarkdownResourceTargets(content: string) {
  return content
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/(!?\[[^\]\n]*\])\s*\(\s*([\s\S]*?)\s*\)/g, (match, prefix: string, target: string) => {
      const repaired = repairMarkdownTarget(target);
      return repaired ? `${prefix}(${repaired})` : match;
    });
}

function repairMarkdownTarget(target: string) {
  const trimmed = target.trim();
  if (!trimmed) return "";

  const repaired = trimmed.replace(/\s+/g, "");
  if (!/^(https?:\/\/|\/|\.\/|\.\.\/|data:image\/)/i.test(repaired)) return "";
  return repaired;
}

function getFileNameFromUrl(url: string) {
  const cleanPath = url.split(/[?#]/)[0] || "";
  const fileName = cleanPath.split("/").filter(Boolean).pop() || "";

  try {
    return decodeURIComponent(fileName);
  } catch {
    return fileName;
  }
}

function inferImageMimeType(url: string) {
  const path = url.split(/[?#]/)[0].toLowerCase();
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".gif")) return "image/gif";
  if (path.endsWith(".svg")) return "image/svg+xml";
  return "image/png";
}
