import type { AgentOption } from "../types";

export const DEFAULT_AGENT_ID = "2059844409142284288";
export const CREATIVE_AGENT_ID = "2059799402406481920";
export const RESEARCH_AGENT_ID = "2066365063798722560";
export const DOCUMENT_FILE_ACCEPT = ".txt,.csv,.xlsx,.docx,.html,.pptx,.pdf";
export const IMAGE_FILE_ACCEPT = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";

export const AGENTS: AgentOption[] = [
  {
    id: DEFAULT_AGENT_ID,
    name: "文旅知识问答工具",
    description: "已接入智能体对话 API，适合景区、文化、路线与政策问答。",
    status: "ready",
    inputModalities: ["text", "document"],
    outputModalities: ["text"],
    acceptedFileTypes: DOCUMENT_FILE_ACCEPT,
  },
  {
    id: CREATIVE_AGENT_ID,
    name: "文创生成工具",
    description: "已接入文创图文生成智能体，支持图片与文本输入，输出图片与文本内容。",
    status: "ready",
    inputModalities: ["text", "image"],
    outputModalities: ["text", "image"],
    acceptedFileTypes: IMAGE_FILE_ACCEPT,
  },
  {
    id: RESEARCH_AGENT_ID,
    name: "科研文献检索及生成工具",
    description: "已接入科研文献检索与内容生成智能体，适合论文检索、综述生成与研究资料整理。",
    status: "ready",
    inputModalities: ["text", "document"],
    outputModalities: ["text"],
    acceptedFileTypes: DOCUMENT_FILE_ACCEPT,
  },
  {
    id: "face-fashion-placeholder",
    name: "AI换脸/换装工具",
    description: "前端占位，后续接入形象编辑能力。",
    status: "placeholder",
  },
  {
    id: "aigc-video-placeholder",
    name: "AIGC视频生成工具",
    description: "前端占位，后续接入视频生成能力。",
    status: "placeholder",
  },
];
