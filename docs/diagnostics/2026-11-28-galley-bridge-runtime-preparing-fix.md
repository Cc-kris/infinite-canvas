# 修复：连接 Galley / Claude 后 Agent 一直“正在初始化”、发送按钮不可用

日期：2026-11-28
提交：`8e8e0156 fix(canvas-agent): bridge 运行时切换后会话直接就绪，修复 Galley/Claude 一直转圈`

## 现象

本机安装的 Infinite Canvas 0.29.0，在 Agent 面板把运行时切到 Galley 后，面板长期显示“正在初始化”，
输入框/发送按钮被禁用，任何消息都发不出去。

## 根因

`canvas-agent/src/server/http.ts` 的 `POST /api/agent/runtime` 在切换到 bridge 运行时
（Claude / Galley）时调用 `session.beginConversation()`，把会话状态置为 `preparing`。
但 `preparing → ready` 只能由 Codex MCP 的预热事件（`codex.preparing` / `mcp.startup` / `mcp.complete`）推进；
bridge 运行时直连 CLI，没有这套预热流程，启动分支甚至会直接 `return`。
于是状态永远停在 `preparing`，而前端 `local-agent-panel.tsx` 用
`conversationBusy / conversationReady` 门禁发送按钮，形成死锁。

现场基线（修复前）：

```
GET http://127.0.0.1:17371/health
conversation: { threadId: "", status: "preparing", mcpStatuses: {} }
POST /api/agent/runtime {"runtime":"galley"} 之后 status 仍是 preparing
```

## 改动

- `canvas-agent/src/server/http.ts`：bridge 分支改为调用
  `setActiveThread(next, { runtimeSwitched, sourceClientId }, false)`，内部走
  `activateConversation()` → 直接 `ready`，`threadId = claude | galley`。
  同运行时重复连接时，若状态仍是 `preparing / idle / failed`（旧版本遗留），也补一次恢复。
- `canvas-agent/src/server/runtime-switch.ts`（新增）：纯函数
  `shouldActivateBridgeConversation(next, previous, status)` 承载上述决策，便于单测。
- `canvas-agent/src/server/runtime-switch.test.ts`（新增）：3 组单测 + 1 个 HTTP 端到端测试
  （独立端口、独立 `CANVAS_AGENT_CONFIG_DIR` 临时目录，不污染真实配置）。
- `canvas-agent/package.json`：把新测试加入 `pnpm test` 列表。
- `desktop/agent/canvas-agent.mjs`：`pnpm --dir desktop build:agent` 重打 bundle。

## 验证

1. 单元 + HTTP 端到端：新逻辑 4/4 通过。
2. 反向验证：临时还原旧逻辑，端到端用例失败（`preparing !== ready`），证明用例确实抓住缺陷；随后恢复补丁。
3. 全量回归：`canvas-agent` 134/134 测试通过，`tsc --noEmit` 无错误。
4. 本机已安装客户端热修后实测：
   - 重启客户端后 `/health` → `status=ready, threadId=galley`；
   - `POST /api/agent/runtime` 在 claude / galley 间切换，状态始终保持 `ready`；
   - 通过 SSE 绑定 clientId 后 `POST /agent/codex/turn`（前端同一入口）真实发送一条消息，
     收到 `turn.started → item.completed(agent_message: "连接正常。") → turn.completed`，
     会话回到 `ready`。
     此验证在 Galley 中生成了测试会话（s-mx0ay2cb-fgholzk0 等两条）。

## 本机热修与回滚

- 已把新 bundle 覆盖到 `/Applications/Infinite Canvas.app/Contents/Resources/agent/canvas-agent.mjs`，
  并重启客户端使其生效。
- 原文件备份：`canvas-agent.mjs.bak-0.29.0-20261128`（同目录）。
- 回滚：把备份文件改回 `canvas-agent.mjs`，再重启客户端。

## 已知遗留（本次未改）

- 从 bridge 运行时切回 Codex 时，`activeThreadId` 仍可能是 `galley/claude`，
  前端在 `runtime.changed` 事件里只刷新模型缓存、不会重新 prepare Codex 线程，
  需要新建/恢复会话才能继续；属另一条独立缺陷。
- 正式发布需走 CI 打包发版，本机热修只影响当前安装目录。
