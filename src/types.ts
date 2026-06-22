export type AgentStatus = "ready" | "placeholder";
export type AgentModality = "text" | "image" | "document" | "video";

export interface AgentOption {
  id: string;
  name: string;
  description: string;
  status: AgentStatus;
  inputModalities?: AgentModality[];
  outputModalities?: AgentModality[];
  acceptedFileTypes?: string;
}

export interface UploadedFile {
  id?: string;
  fileId?: string;
  fileName: string;
  mimeType: string;
  url: string;
  displayUrl: string;
  size: number;
  status?: string;
  error?: string;
}

export type AssistantTraceType = "subAgent" | "knowledge" | "tool" | "skill" | "think" | "unknown";

export interface AssistantTrace {
  id: string;
  type: AssistantTraceType;
  label: string;
  content: string;
  status?: string;
  order?: number;
  parentId?: string;
}

export type MessageContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "binary"; mimeType: string; url: string; fileName: string }
    >;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: MessageContent;
  files?: UploadedFile[];
  traces?: AssistantTrace[];
  status?: string;
}

export interface Conversation {
  id: string;
  title: string;
  agentId: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}
