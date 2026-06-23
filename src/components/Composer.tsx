import { ArrowUp, FileText, Mic, Plus, SlidersHorizontal, Square, Volume2, X } from "lucide-react";
import { useRef } from "react";

import { AGENTS, DOCUMENT_FILE_ACCEPT } from "../config/agents";
import type { UploadedFile } from "../types";
import { AgentSelector } from "./AgentSelector";

interface ComposerProps {
  value: string;
  activeAgentId: string;
  error?: string;
  files: UploadedFile[];
  isStreaming: boolean;
  onAgentChange: (agentId: string) => void;
  onChange: (value: string) => void;
  onFileSelect: (files: File[]) => void;
  onRemoveFile: (file: UploadedFile) => void;
  onSend: () => void;
}

export function Composer({
  value,
  activeAgentId,
  error,
  files,
  isStreaming,
  onAgentChange,
  onChange,
  onFileSelect,
  onRemoveFile,
  onSend,
}: ComposerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const canSend = isStreaming || value.trim().length > 0 || files.length > 0;
  const activeAgent = AGENTS.find((agent) => agent.id === activeAgentId) || AGENTS[0];
  const supportedFileTypes = activeAgent.acceptedFileTypes || DOCUMENT_FILE_ACCEPT;

  return (
    <section className="composer-panel" aria-label="消息输入">
      <AgentSelector agents={AGENTS} activeAgentId={activeAgentId} onChange={onAgentChange} />
      {error && (
        <p className="composer-error" role="alert">
          {error}
        </p>
      )}
      <div className="file-strip" aria-live="polite">
        {files.map((file) => (
          <div className={`file-chip ${file.error ? "is-error" : ""}`} key={file.id || file.displayUrl}>
            {file.mimeType.startsWith("image/") ? (
              <img alt={file.fileName} src={file.displayUrl} />
            ) : (
              <span className="file-icon" aria-hidden="true">
                <FileText />
              </span>
            )}
            <div className="file-meta">
              <strong>{file.fileName}</strong>
              <span>{file.status}</span>
            </div>
            <button className="chip-remove" type="button" aria-label={`移除 ${file.fileName}`} onClick={() => onRemoveFile(file)}>
              <X aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <div className="composer">
        <label className="sr-only" htmlFor="messageInput">
          输入消息
        </label>
        <textarea
          id="messageInput"
          rows={1}
          placeholder="输入问题..."
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              onSend();
            }
          }}
        />
        <div className="composer-toolbar">
          <div className="composer-left-actions">
            <input
              accept={supportedFileTypes}
              hidden
              multiple
              ref={fileRef}
              type="file"
              onChange={(event) => {
                onFileSelect(Array.from(event.target.files || []));
                event.target.value = "";
              }}
            />
            <button className="composer-tool icon-only" type="button" aria-label="上传文件" title="上传文件" onClick={() => fileRef.current?.click()}>
              <Plus aria-hidden="true" />
            </button>
            <button className="composer-tool" type="button" aria-label="朗读关闭" title="朗读关闭">
              <Volume2 aria-hidden="true" />
              <span>朗读关闭</span>
            </button>
            <button className="composer-tool" type="button" aria-label="初始配置" title="初始配置">
              <SlidersHorizontal aria-hidden="true" />
              <span>初始配置</span>
            </button>
          </div>
          <div className="composer-right-actions">
            <button className="icon-button mic" type="button" aria-label="语音输入" title="语音输入">
              <Mic aria-hidden="true" />
            </button>
            <button
              className={`icon-button send ${isStreaming ? "is-stop" : ""}`}
              type="button"
              aria-label={isStreaming ? "停止生成" : "发送"}
              title={isStreaming ? "停止生成" : "发送"}
              disabled={!canSend}
              onClick={() => onSend()}
            >
              {isStreaming ? <Square aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
