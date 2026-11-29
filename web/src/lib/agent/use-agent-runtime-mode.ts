import { useEffect, useSyncExternalStore } from "react";

import { useAgentStore } from "@/stores/use-agent-store";

import { agentRuntimeLabel, currentAgentRuntime, resolveAgentRuntime, subscribeAgentRuntime, type AgentRuntimeMode } from "./agent-runtime-mode";

/** 当前运行时；切换运行时后组件跟着重渲染，用于「Codex/Galley 已连接」这类文案。 */
export function useAgentRuntimeMode(): AgentRuntimeMode {
    return useSyncExternalStore(subscribeAgentRuntime, currentAgentRuntime, currentAgentRuntime);
}

/** 当前运行时展示名（Codex / Claude Code / Galley）。 */
export function useAgentRuntimeLabel(): string {
    return agentRuntimeLabel(useAgentRuntimeMode());
}

/**
 * 连上 Agent 后就解析一次运行时。
 * 之前只有打开过 Agent 面板才会解析，顶栏徽标于是永远按默认的 Codex 显示；
 * 顶栏自己挂上这个钩子，面板没开也能显示真实运行时名。
 */
export function useAgentRuntimeSync() {
    const url = useAgentStore((state) => state.url);
    const token = useAgentStore((state) => state.token);
    const connected = useAgentStore((state) => state.connected);
    useEffect(() => {
        if (!connected || !url || !token) return;
        void resolveAgentRuntime(url, token).catch(() => {});
    }, [connected, url, token]);
}
