import { LogOut, Pencil, Trash2 } from "lucide-react";

interface ChatHeaderProps {
  agentName: string;
  onRename: () => void;
  onDelete: () => void;
  onLogout: () => void;
}

export function ChatHeader({ agentName, onRename, onDelete, onLogout }: ChatHeaderProps) {
  return (
    <header className="chat-header">
      <div className="title-group">
        <span className="agent-context">当前智能体：{agentName}</span>
      </div>
      <div className="header-actions">
        <button className="header-icon-button" type="button" aria-label="重命名" title="重命名" onClick={onRename}>
          <Pencil aria-hidden="true" />
        </button>
        <button className="header-icon-button danger" type="button" aria-label="删除" title="删除" onClick={onDelete}>
          <Trash2 aria-hidden="true" />
        </button>
        <button className="header-icon-button" type="button" aria-label="退出登录" title="退出登录" onClick={onLogout}>
          <LogOut aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
