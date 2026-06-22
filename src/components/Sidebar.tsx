import { MessageSquarePlus, MessageSquareText, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import type { Conversation } from "../types";

interface SidebarProps {
  conversations: Conversation[];
  currentId: string;
  isCollapsed: boolean;
  onCreate: () => void;
  onSelect: (id: string) => void;
  onToggle: () => void;
}

export function Sidebar({ conversations, currentId, isCollapsed, onCreate, onSelect, onToggle }: SidebarProps) {
  const ToggleIcon = isCollapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside className={`sidebar ${isCollapsed ? "is-collapsed" : ""}`} aria-label="对话管理" data-collapsed={isCollapsed}>
      <div className="sidebar-header">
        <h1 className="brand-title">文旅助手</h1>
        <button
          className="sidebar-collapse"
          type="button"
          aria-label={isCollapsed ? "展开侧栏" : "收起侧栏"}
          title={isCollapsed ? "展开侧栏" : "收起侧栏"}
          onClick={onToggle}
        >
          <ToggleIcon aria-hidden="true" />
        </button>
      </div>
      <button className="new-chat-button" type="button" onClick={onCreate}>
        <MessageSquarePlus aria-hidden="true" />
        创建新对话
      </button>
      <nav className="conversation-list" aria-label="历史对话">
        {conversations.map((conversation) => (
          <button
            className={`conversation-item ${conversation.id === currentId ? "active" : ""}`}
            key={conversation.id}
            type="button"
            onClick={() => onSelect(conversation.id)}
          >
            <MessageSquareText aria-hidden="true" />
            <span className="conversation-title">{conversation.title}</span>
            <span className="conversation-time">{formatDate(conversation.updatedAt)}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
