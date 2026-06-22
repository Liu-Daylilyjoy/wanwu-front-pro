import { Bot, CheckCircle2, Clock3 } from "lucide-react";

import type { AgentOption } from "../types";

interface AgentSelectorProps {
  agents: AgentOption[];
  activeAgentId: string;
  onChange: (agentId: string) => void;
}

export function AgentSelector({ agents, activeAgentId, onChange }: AgentSelectorProps) {
  const activeAgent = agents.find((agent) => agent.id === activeAgentId) || agents[0];

  return (
    <div className="agent-row">
      <label className="agent-label" htmlFor="agentSelect">
        <Bot aria-hidden="true" />
        智能体
      </label>
      <div className="select-shell">
        <select id="agentSelect" value={activeAgentId} onChange={(event) => onChange(event.target.value)}>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
      </div>
      <span className={`agent-status ${activeAgent.status !== "ready" ? "is-placeholder" : ""}`}>
        {activeAgent.status === "ready" ? <CheckCircle2 aria-hidden="true" /> : <Clock3 aria-hidden="true" />}
        {activeAgent.status === "ready" ? "已接入" : "占位"}
      </span>
    </div>
  );
}
