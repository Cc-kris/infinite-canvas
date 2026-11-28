/**
 * 0.29.1: bridge（Claude / Galley）运行时的会话激活决策。
 *
 * 这两个运行时由 canvas-agent 直连 CLI，没有 Codex 的 MCP 预热流程。
 * 旧代码在切换运行时后调用 beginConversation()，会话状态会永远停在 preparing：
 * 没有任何 MCP 事件把它推进到 ready，网页端于是始终显示“正在初始化”并禁用发送按钮。
 * 所以 bridge 运行时必须直接激活成 ready；同一运行时重复连接时，若状态仍是
 * preparing / idle / failed（旧版本遗留），也要补一次恢复。
 */
export function shouldActivateBridgeConversation(next: string, previous: string, status: string): boolean {
    if (next !== "claude" && next !== "galley") return false;
    if (next !== previous) return true;
    return status === "preparing" || status === "idle" || status === "failed";
}
