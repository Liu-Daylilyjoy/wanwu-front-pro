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
export type TraceStatus = "running" | "completed" | "failed";

export interface AssistantTrace {
  id: string;
  type: AssistantTraceType;
  label: string;
  content: string;
  status?: TraceStatus;
  order?: number;
  parentId?: string;
}

export type MessageContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "binary"; mimeType: string; url: string; fileName: string }
    >;

export type MessageStatus =
  | "pending"
  | "streaming"
  | "completed"
  | "incomplete"
  | "cancelled"
  | "failed";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: MessageContent;
  files?: UploadedFile[];
  traces?: AssistantTrace[];
  status?: MessageStatus;
}

export interface Conversation {
  id: string;
  title: string;
  agentId: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
  isDraft?: boolean;
  isDetailLoaded?: boolean;
}
