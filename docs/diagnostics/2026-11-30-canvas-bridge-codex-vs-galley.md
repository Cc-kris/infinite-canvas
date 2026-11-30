# Codex（原生）vs Galley（桥接）画布链路对照

日期：2026-11-30 · 基线提交 58c3d58c · 代码位置 `canvas-agent/`

## 1. 底座

| | Codex | Galley / Claude（桥接） |
|---|---|---|
| 前端入口 | `POST /agent/codex/turn`（`web/src/components/agent/local-agent-panel.tsx:755`），三条链路共用 | 同左，由 `startBridgeTurn`（`canvas-agent/src/server/http.ts:67`）分发 |
| 驱动方式 | codex app-server JSON-RPC（`agent/codex-client.ts`），流式事件 | 子进程 CLI：`galley session new/send` + 轮询 `session show --tail`（`agent/galley.ts:207-268`），`GALLEY_TURN_TIMEOUT_MS` 默认 15 分钟 |
| 工具通道 | MCP stdio（`server/mcp.ts`，`agent/runtime-mcp.ts` 注入 mcp_servers） | 无 MCP（`galley mcp` 子命令不存在；GA 的 MCP 是内置 Python handler，仅 runpod/flyenv 一类） |
| 画布回写 | `canvas_apply_ops` 等 30+ 工具，逐个同步返回结果 | 回答末尾 `canvas-ops` 代码块，回合结束后一次性 `canvas_apply_ops`（`agent/galley.ts:66-79`） |
| 指令 | workspace `AGENTS.md`（= `agent-instructions.md`，`config.ts:15-37,99-106`） | 同一份 `AGENT_PROMPT` + `CANVAS_OPS_PROTOCOL` + 回合快照（`galley.ts:65`） |

结论：两者不是同一代设计——Codex 是「在线工具调用」，桥接是「文本指令 + 回合末回放」。桥接能覆盖常见建/改/生成，但闭环能力（读回、反馈、附件）明显弱。

## 2. 逐项对照

| 维度 | Codex | Galley 桥接 | 差距 |
|---|---|---|---|
| 读画布 | `canvas_get_state` 每步实时（快照 + 选区 + 视口） | 仅回合开始时注入一次 `compactCanvasState`（0.28.5 新增） | 回合内无法重读：生成后拿不到新节点、无法自查结果 |
| 工具结果 / 重试 | 每次调用同步拿 result/error，可当场重试 | 回合末一次 apply，失败只把原因追加到回答文本 | 无重试机会；批量里一条错整批不动 |
| 原子操作覆盖 | 8 类 op + 全部工具名 | 8 类 op + `TOOL_ALIASES`（text/config/generation flow，`agent/ops-protocol.ts:16-33`） | 附件 / workbench / assets / prompts / site_navigate 未覆盖 |
| 附件 | `setTurnAttachments`（`http.ts:452`）→ `canvas_create_attachment_nodes` 落成带 attachmentId 的图片节点，再作参考图 | 只把 `attachmentId/name` 写进 prompt（`http.ts:764-772`），**未登记 turn 附件** → 调用必然报「找不到本轮图片附件」 | 硬缺口，且影响 claude 桥接（同一分支） |
| 指令一致性 | AGENTS.md 工具都真实存在 | AGENTS.md 提到 `canvas_create_attachment_nodes` / `workbench_*` / `imagegen`，桥接里不可用 | 模型会输出画布不认的类型，整批被拒 |
| 审批 | permission mode + `/agent/codex/approval` 事件 | 无审批事件；写工具仍走网页 `confirmTools` 确认（`local-agent-panel.tsx:861`） | 可接受，确认在网页侧 |
| 中断 | `/agent/codex/interrupt` | `/agent/interrupt` → `interruptGalleyTurn`（`http.ts:547`，`galley.ts:153`） | 已对齐 |
| 进度可见 | item/tool 事件流 | 只有 `turn.started/completed` + `agent_log`，中间静默 | 长任务体验差 |
| 会话上下文 | 原生 thread 历史 | 复用 `currentSessionId` + `session send`；换模型强制新建（`galley.ts:104-110`） | 基本够用 |
| 工具行渲染 | tool_call 事件带 formatter | `callTool` → `requestCanvasTool` 走同一套事件与 formatter | 已对齐 |
| 超时 | 无显式上限 | 15 分钟轮询 | 长视频生成可能撞线 |

## 3. 缺口优先级

- **P0 附件登记**：`startBridgeTurn` 对 galley/claude 调 `session.setTurnAttachments(clientId, attachments)`，回合结束 `clearTurnAttachments`。否则 prompt 里承诺的 `canvas_create_attachment_nodes` 永远失败。
- **P0 别名补齐**：`TOOL_ALIASES` 增 `canvas_create_attachment_nodes`（服务端执行，不经网页）、`create_attachment_nodes`，并在协议里注明 workbench/assets/prompts 类不可用，避免模型输出无效类型。
- **P1 策略对齐**：给桥接注入一段「无 MCP 现实」的补充说明（可用工具清单、别名写法、建议自己指定 node id 以便后续连线）。
- **P2 回读闭环**：允许模型在回答里输出 `canvas-get-state` 请求块，bridge 取快照后以第二次 `session send` 续跑（伪多轮），或直接由 bridge 在 apply 成功后回灌一份新快照。

## 4. 已补齐（0.28.6，工具回环）

Galley 引擎没有可注册的 MCP 通道（`managed-ga` 里只有 ACP bridge 提到 mcp 字样），所以没有走真 MCP，而是把 MCP 的往返换成「回答里写工具块 → bridge 立即执行 → 结果+新快照回灌下一轮」。执行面直接复用 `session.callTool`，因此工具名与 Codex 完全一致（读快照/附件节点服务端执行，其余发往网页）。

- `src/agent/ops-protocol.ts`：新增 `CANVAS_TOOL_PROTOCOL`（工具清单 + 规则）与 `extractCanvasToolCalls()`（支持单对象/数组/`{tool,args}`，坏 JSON 不吞原文）。
- `src/agent/galley.ts`：`runGalleyTurn` 改成回环（`GALLEY_TOOL_ROUNDS`，默认 3 轮；结果 4000 字符截断），每轮把最新画布快照一起注入；每轮 emit `item.started/completed` 显示「画布工具：xxx」。
- `src/agent/galley.ts` `waitForAnswer`：改用 Galley 消息的 `finalAnswer` 字段判回合结束。**这是本轮最关键的修复**——同一个 turn 里 GA 会写多条过程消息（只有 `content`/`summary`），旧实现拿到第一条就当成最终答案，工具块永远读不到。
- `src/server/http.ts`：桥接分支补 `setTurnAttachments` / `clearTurnAttachments`（附件节点此前必然失败），`canvasState` 改为每轮回调。

E2E（真实 Galley CLI，假 callTool 记录调用）：

```
CALLS=["canvas_get_state","canvas_create_text_node"]  N=2
画布工具：canvas_get_state
画布工具：canvas_create_text_node
[answer] 已完成，本轮只加了一个节点。…画布返回新节点 node-2
```

模型的最终回答里正确复述了 `node-2`，说明结果回灌与快照刷新都生效。

## 5. 仍与 Codex 不同的地方

- 每轮多一次 CLI 往返（数秒级），不是流式工具事件。
- 工具调用依赖模型遵从文本协议；Codex 是结构化 tool call，稳定性更高。协议里已加规则与 few-shot，但仍属概率行为。
- 中断只在本轮边界生效（`interrupted` 检查在轮询里）。

## 6. Claude Code 运行时同样改成自注入（0.28.6+）

原来 Claude 依赖用户手动 `claude mcp add infinite-canvas ...` 的全局注册，且本机那条指向 `desktop/agent/canvas-agent.mjs` + 固定 17371——换构建、换端口、换机器就废，用户看到的就是「Claude 调不动画布」。

现在与 Codex 同源：`src/agent/canvas-mcp.ts` 导出 `canvasAgentMcpCommand()`（按存在性挑 `index.ts`/`index.js`、带 `ELECTRON_RUN_AS_NODE`/`CANVAS_AGENT_ENTRY`、非默认配置目录时透传 `CANVAS_AGENT_CONFIG_DIR`），Codex 用它写 `mcp_servers`，Claude 用它生成 `--mcp-config '<JSON>'` 内联注入（工具名仍是 `mcp__infinite-canvas__*`，`--allowedTools` 不变）。

真实验证（claude CLI 2.1.332）：

```
init: "infinite-canvas","status":"connected","source":"dynamic"   ← 来自 --mcp-config，不是全局注册
tool_use: mcp__infinite-canvas__canvas_get_state → tool_result: "当前没有已连接画布"
```

第二条返回的是**服务端业务文案**而不是 `fetch failed`，说明 MCP→HTTP→session 全链路通（临时服务起在 17899，`CANVAS_AGENT_CONFIG_DIR=/tmp/ic-e2ecfg`，用完即关）。与用户全局注册同名不冲突：init 里只出现 dynamic 那一条，我们的配置覆盖全局。

注意：不要在 Claude 上加 `--strict-mcp-config`，那会把用户自己的 playwright 等 MCP 一起关掉。
