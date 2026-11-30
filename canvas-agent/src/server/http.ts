import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";

import { CLAUDE_THREAD_ID, claudeSessionId, interruptClaudeTurn, resetClaudeSession, runClaudeTurn } from "../agent/claude.js";
import { interruptGalleyTurn, listGalleyModels, resetGalleySession, runGalleyTurn } from "../agent/galley.js";
import { GALLEY_EFFORT_LEVELS, defaultEffort, effortOptions, listClaudeEffortLevels } from "../agent/efforts.js";
import { listClaudeMcpServers } from "../agent/runtime-mcp.js";
import { detectRuntimes, isAgentRuntimeId, applyRuntimeDir, writeAgentPath } from "../agent/runtimes.js";
import { archiveCodexThread, CodexSkillLookupError, configureCodexSkill, generateCodexSkillDraft, interruptCodexTurn, isRecoverableThreadError, listCodexModels, listCodexSkills, listCodexThreads, readCodexThread, resolveCodexApproval, resolveCodexSkill, resumeCodexThread, runCodexTurn, startCodexThread, summarizeCodexThread } from "../agent/codex.js";
import type { CodexReasoningEffort, CodexSkillSelector } from "../agent/codex-protocol.js";
import { messageMetadataStore } from "../agent/message-metadata.js";
import type { AgentAttachment, AgentPermissionMode } from "../agent/types.js";
import { AGENT_PROTOCOL_VERSION, CanvasSession } from "../canvas/session.js";
import { DEFAULT_PORT, ensureSiteWorkspace, loadConfig, saveConfig, updateSiteWorkspace, type CanvasAgentConfig } from "../config.js";
import { logger } from "../utils/logger.js";
import { errorMessage } from "../utils/value.js";
import { checkVersions } from "../version-check.js";
import { SkillStore, SkillStoreError } from "../skills/store.js";

/** 启动仅监听本机的 Canvas Agent HTTP 服务。 */
export function startHttpServer() {
    const config = loadConfig(true);
    const port = Number(process.env.PORT) || Number(new URL(config.url).port) || DEFAULT_PORT;
    config.url = `http://127.0.0.1:${port}`;
    saveConfig(config);

    const initialWorkspace = ensureSiteWorkspace(config);
    const session = new CanvasSession(initialWorkspace.activeThreadId || "");
    const skillStore = new SkillStore(initialWorkspace.workspacePath);
    /** 将 Agent 事件广播到所属线程或全部网页。 */
    const emit = (type: string, payload: unknown) => {
        const value = payload && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : { value: payload };
        if (type === "skills_changed") {
            session.emitAll(type, value);
            return;
        }
        if (type === "agent_bootstrap" && value.phase === "preheat") {
            if (value.type === "mcp.startup") session.updateConversationMcp(String(value.name || ""), startupStatus(value.status), String(value.error || "") || null, String(value.failureReason || "") || null);
            if (value.type === "mcp.complete") session.completeConversationMcpInventory(mcpInventory(value.services));
        }
        const scope = session.codexBusy ? session.codexEventScope : { threadId: "", turnId: "", sourceClientId: "" };
        const threadId = String(value.threadId || value.thread_id || scope.threadId || ensureSiteWorkspace(config).activeThreadId || "");
        const turnId = String(value.turnId || value.turn_id || scope.turnId || "");
        const sourceClientId = String(value.sourceClientId || scope.sourceClientId || "");
        const data = {
            ...value,
            ...(threadId ? { threadId, thread_id: threadId } : {}),
            ...(turnId ? { turnId, turn_id: turnId } : {}),
            ...(sourceClientId ? { sourceClientId } : {}),
        };
        session.trackCodexEvent(type, data);
        threadId ? session.emitThread(type, threadId, data) : session.emitAll(type, data);
    };
    /** 保存并广播当前站点工作空间的活跃线程。 */
    const setActiveThread = (activeThreadId: string, payload: Record<string, unknown> = {}, preserveConversation = false) => {
        const workspace = updateSiteWorkspace(config, { activeThreadId: activeThreadId || undefined });
        if (!preserveConversation) session.activateConversation(activeThreadId, String(payload.sourceClientId || "") || undefined);
        if (!session.codexBusy && session.codexThreadId !== activeThreadId) session.setCodexState({ threadId: activeThreadId, turnId: "" });
        session.emitThread("workspace_changed", activeThreadId, { ...payload, activeThreadId, conversation: session.conversationStateSnapshot });
        return workspace;
    };
    let draftThreadStart: ReturnType<typeof startCodexThread> | null = null;
    let skillDraftRunning = false;
    /** 0.25.3: 非 Codex 运行时直接驱动 CLI，会话状态由这里维护，不再启动 codex app-server。 */
    const startBridgeTurn = (runtime: "claude" | "galley", prompt: string, model: string | undefined, clientId: string, attachments: AgentAttachment[] = [], effort?: string) => {
        const threadId = runtime;
        // 0.25.7: 与 Codex 对齐，图片附件也要把附件清单交给 Agent，否则选了图等于没选。
        const turnPrompt = withAttachmentContext(prompt, attachments.flatMap((item) => (item.id ? [{ id: String(item.id), name: String(item.name || "image") }] : [])));
        session.bindClient(clientId);
        // 0.28.6: 与 Codex 对齐——桥接也要登记本轮附件，否则 canvas_create_attachment_nodes 拿不到图。
        if (attachments.length) session.setTurnAttachments(clientId, attachments);
        session.activateConversation(threadId, clientId || undefined);
        session.markConversationRunning(threadId);
        const bridgeEmit = (type: string, payload: unknown) => {
            emit(type, payload);
            const value = payload && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : {};
            if (type === "agent_done" || (type === "agent_event" && value.type === "turn.completed")) {
                // 回合结束就清附件，避免下一轮误用到上一轮的图。
                if (type === "agent_done") session.clearTurnAttachments(clientId);
                session.finishConversationRun(threadId);
            }
        };
        // 0.28.4: 思考强度必须跟着画布侧的选择走，否则用户选了什么后端都用默认档。
        if (runtime === "claude") runClaudeTurn({ prompt: turnPrompt, emit: bridgeEmit, model, effort });
        else void runGalleyTurn({ prompt: turnPrompt, emit: bridgeEmit, model, effort, canvasState: () => session.canvasStateSummary(), callTool: (name, input) => session.callTool(name, input) });
        return threadId;
    };
    const prepareDraftThread = (clientId: string, permission: AgentPermissionMode) => {
        if (draftThreadStart) return draftThreadStart;
        const workspace = ensureSiteWorkspace(config);
        let prepared!: ReturnType<typeof startCodexThread>;
        prepared = (async () => {
            emit("agent_bootstrap", { type: "codex.preparing", sourceClientId: clientId });
            try {
                const thread = await startCodexThread(emit, workspace.workspacePath, permission, true);
                if (draftThreadStart !== prepared) return thread;
                const threadId = String((thread as Record<string, unknown>).id || "");
                if (threadId && !ensureSiteWorkspace(config).activeThreadId) {
                    session.completeConversationPreparation(threadId);
                    setActiveThread(threadId, { emptyThread: true, draftThread: true, sourceClientId: clientId }, true);
                }
                return thread;
            } catch (error) {
                if (draftThreadStart === prepared) {
                    const text = error instanceof Error ? error.message : String(error);
                    session.failConversationPreparation(text);
                    emit("agent_bootstrap", { type: "codex.prepare_failed", sourceClientId: clientId, error: text });
                }
                throw error;
            } finally {
                if (draftThreadStart === prepared) draftThreadStart = null;
            }
        })();
        draftThreadStart = prepared;
        return prepared;
    };
    /** 恢复已有线程并等待完整 MCP 清单，供启动恢复和手动切换共用。 */
    const prepareExistingThread = async (threadId: string, clientId = "", permission: AgentPermissionMode = "request") => {
        const workspace = ensureSiteWorkspace(config);
        session.beginConversation({ conversationId: threadId, threadId, sourceClientId: clientId || undefined });
        emit("agent_bootstrap", { type: "codex.preparing", threadId, sourceClientId: clientId || undefined });
        const result = await resumeCodexThread(emit, threadId, workspace.workspacePath, permission, true);
        session.completeConversationPreparation(threadId);
        return result;
    };
    const failPreparedConversation = (error: unknown, threadId: string, clientId = "") => {
        const text = error instanceof Error ? error.message : String(error);
        session.failConversationPreparation(text);
        emit("agent_bootstrap", { type: "codex.prepare_failed", threadId, sourceClientId: clientId || undefined, error: text });
    };
    const app = express();
    app.disable("x-powered-by");
    app.use(express.json({ limit: "30mb" }));
    app.use((req, res, next) => {
        if (!logger.enabled) return next();
        const startedAt = Date.now();
        const url = requestUrl(req, config);
        res.on("finish", () => {
            if (req.method === "OPTIONS" || (res.statusCode < 400 && ["/health", "/canvas/state", "/canvas/activate"].includes(url.pathname))) return;
            logger.debug(`HTTP ${req.method} ${url.pathname}`, { status: res.statusCode, durationMs: Date.now() - startedAt });
        });
        next();
    });
    app.use((req, res, next) => {
        const url = requestUrl(req, config);
        if (!setCors(req, res, url, config)) return void res.status(403).json({ ok: false, error: "origin not allowed" });
        if (req.method === "OPTIONS") return void res.json({});
        next();
    });
    app.get("/health", (_req, res) => res.json(session.health()));
    app.get("/config", (_req, res) => {
        const runtime = config.runtime || "";
        res.json({ ok: true, protocolVersion: AGENT_PROTOCOL_VERSION, url: config.url, hasToken: true, runtime, mode: bridgeRuntime(runtime) ? "bridge" : "mcp", runtimeLabel: runtimeLabel(runtime) });
    });
    app.use((req, res, next) => {
        if (validToken(req, requestUrl(req, config), config.token)) return next();
        res.status(401).json({ ok: false, error: "invalid token" });
    });
    app.get("/events", (req, res) => {
        session.openEvents(requestUrl(req, config), res, ensureSiteWorkspace(config).activeThreadId || "");
    });
    app.post("/canvas/state", (req, res) => {
        session.updateState(req.body, String(req.query.clientId || "") || undefined);
        res.json({ ok: true });
    });
    app.post("/canvas/activate", (req, res) => {
        session.activateClient(String(req.query.clientId || ""));
        res.json({ ok: true });
    });
    app.post("/canvas/result", (req, res) => {
        const ok = session.resolveResult(String(req.query.clientId || ""), req.body);
        res.status(ok ? 200 : 409).json({ ok });
    });
    app.get("/agent/attachments/:attachmentId", route(async (req, res) => {
        const attachment = session.getTurnAttachment(String(req.query.clientId || ""), routeParam(req.params.attachmentId));
        const data = attachment.dataUrl.split(",", 2)[1];
        if (!data) throw new Error("图片附件内容无效");
        res.setHeader("Cache-Control", "no-store");
        res.type(attachment.type).send(Buffer.from(data, "base64"));
    }));
    app.get("/agent/message-assets/:messageKey/:assetFile", route(async (req, res) => {
        const asset = await messageMetadataStore.readAsset(routeParam(req.params.messageKey), routeParam(req.params.assetFile));
        if (!asset) return void res.status(404).json({ ok: false, error: "message asset not found" });
        res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
        res.type(asset.contentType).send(asset.data);
    }));
    app.post("/agent/local-file/reveal", route(async (req, res) => {
        const filePath = String(req.body?.path || "");
        if (!path.isAbsolute(filePath)) return res.status(400).json({ ok: false, error: "文件路径必须是绝对路径" });
        const file = await stat(filePath);
        await revealLocalFile(filePath, file.isDirectory());
        res.json({ ok: true });
    }));
    app.post("/agent/local-image", route(async (req, res) => {
        const filePath = String(req.body?.path || "");
        if (!path.isAbsolute(filePath) || !/\.(?:avif|gif|jpe?g|png|webp)$/i.test(filePath)) return res.status(400).json({ ok: false, error: "图片路径无效" });
        const file = await stat(filePath);
        if (!file.isFile()) return res.status(400).json({ ok: false, error: "图片文件无效" });
        res.setHeader("Cache-Control", "no-store");
        res.type(path.extname(filePath)).send(await readFile(filePath));
    }));
    app.post("/api/tools", route(async (req, res) => res.json({ ok: true, result: await session.callTool(req.body?.name, req.body?.input || {}) })));
    app.get("/agent/codex/workspace", (_req, res) => {
        const workspace = ensureSiteWorkspace(config);
        res.json({ ok: true, workspace, conversation: session.conversationStateSnapshot });
    });
    app.get("/agent/codex/models", route(async (_req, res) => res.json({ ok: true, ...(await listCodexModels(emit)) })));

    /** 0.25.3: 非 Codex 运行时的会话状态，避免网页端继续走 codex 线程接口。 */
    app.get("/agent/session", (req, res) => {
        const runtime = config.runtime || "";
        if (!bridgeRuntime(runtime)) return res.status(409).json({ ok: false, error: "当前运行时使用 Codex 原生会话" });
        const clientId = String(req.query.clientId || "");
        const threadId = session.conversationStateSnapshot.threadId || runtime;
        res.json({ ok: true, runtime, conversation: session.conversationStateSnapshot, workspace: { ...ensureSiteWorkspace(config), activeThreadId: threadId }, clientId });
    });

    /** 0.25.3: 非 Codex 运行时的「新对话」只重置本地会话上下文，不启动 codex app-server。 */
    app.post("/agent/session/reset", (req, res) => {
        const runtime = config.runtime || "";
        if (!bridgeRuntime(runtime)) return res.status(409).json({ ok: false, error: "当前运行时使用 Codex 原生会话" });
        const clientId = String(req.body?.clientId || "");
        if (runtime === "claude") resetClaudeSession();
        // 0.25.7: Galley 也要断开旧会话，「新对话」才真的换一个 Galley session。
        if (runtime === "galley") resetGalleySession();
        const threadId = runtime;
        const conversation = session.activateConversation(threadId, clientId || undefined);
        const workspace = { ...ensureSiteWorkspace(config), activeThreadId: threadId };
        res.json({ ok: true, runtime, threadId, conversation, workspace });
    });

    /** 0.25.3: 按运行时返回可选模型；Claude 使用 CLI 的模型别名。 */
    app.get("/agent/models", route(async (_req, res) => {
        const runtime = config.runtime || "";
        if (runtime === "codex" || !runtime) return res.json({ ok: true, runtime: "codex", ...(await listCodexModels(emit)) });
        // 0.25.7: Galley 的模型来自 `galley llm list`，以前返回空数组会让画布继续显示上一套 Codex 模型。
        if (runtime === "galley") {
            try {
                return res.json({ ok: true, runtime, ...(await listGalleyModels()) });
            } catch (error) {
                logger.warn("Failed to list Galley models", { error });
                return res.json({ ok: true, runtime, data: [{ id: "default", model: "default", displayName: "跟随 Galley 当前模型", defaultReasoningEffort: defaultEffort(GALLEY_EFFORT_LEVELS), supportedReasoningEfforts: effortOptions(GALLEY_EFFORT_LEVELS), isDefault: true }], error: errorMessage(error) });
            }
        }
        // 0.28.4: Claude 的档位由 CLI 探针拉取，不再硬编码 low/medium/high。
        if (runtime === "claude") return res.json({ ok: true, runtime, data: await claudeModels() });
        res.json({ ok: true, runtime, data: [] });
    }));

    /** 0.25.3: 技能列表按运行时返回；Claude / Galley 暂不支持在画布侧管理。 */
    app.get("/agent/skills", route(async (req, res) => {
        const runtime = config.runtime || "";
        if (runtime === "codex" || !runtime) {
            const workspace = ensureSiteWorkspace(config);
            const result = await listCodexSkills(emit, workspace.workspacePath, String(req.query.forceReload || "") === "1");
            return res.json({ ok: true, runtime: "codex", supported: true, data: result.skills.map((skill) => ({ ...skill, managed: skillStore.isManagedPath(skill.path) })), errors: result.errors });
        }
        res.json({ ok: true, runtime, supported: false, data: [], reason: `${runtimeLabel(runtime)} 使用自己的技能目录，暂不支持在画布侧管理` });
    }));

    /** 0.25.3: MCP 服务清单按运行时返回；Claude 读 `claude mcp list`，Galley 由桌面版管理。 */
    app.get("/agent/mcp", route(async (_req, res) => {
        const runtime = config.runtime || "codex";
        if (runtime === "claude") {
            try {
                const servers = await listClaudeMcpServers();
                return res.json({ ok: true, runtime, supported: true, servers });
            } catch (error) {
                return res.json({ ok: true, runtime, supported: false, servers: [], reason: `读取 ${runtimeLabel(runtime)} MCP 清单失败：${error instanceof Error ? error.message : String(error)}` });
            }
        }
        res.json({
            ok: true,
            runtime,
            supported: false,
            servers: [],
            reason: runtime === "galley" ? "Galley 运行时的 MCP 服务由桌面版管理，画布侧暂不可读" : "Codex 运行时的 MCP 清单由 Codex 会话自行上报",
        });
    }));

    /** 0.25.3: 中断当前运行时的任务。 */
    app.post("/agent/interrupt", route(async (req, res) => {
        const runtime = config.runtime || "";
        if (runtime === "codex" || !runtime) {
            const ok = await interruptCodexTurn(skillDraftRunning ? undefined : String(req.body?.threadId || ""));
            return res.status(ok ? 200 : 409).json({ ok, ...(ok ? {} : { error: "当前没有可停止的任务" }) });
        }
        const ok = runtime === "claude" ? interruptClaudeTurn() : runtime === "galley" ? await interruptGalleyTurn() : false;
        if (ok) session.finishConversationRun(session.conversationStateSnapshot.threadId);
        res.status(ok ? 200 : 409).json({ ok, ...(ok ? {} : { error: "当前没有可停止的任务" }) });
    }));
    app.get("/agent/codex/skills", route(async (req, res) => {
        const workspace = ensureSiteWorkspace(config);
        const result = await listCodexSkills(emit, workspace.workspacePath, String(req.query.forceReload || "") === "1");
        res.json({ ok: true, data: result.skills.map((skill) => ({ ...skill, managed: skillStore.isManagedPath(skill.path) })), errors: result.errors });
    }));
    app.post("/agent/codex/skills/draft", codexMutation(async (req, res) => {
        const workspace = ensureSiteWorkspace(config);
        const source = String(req.body?.source || "");
        if (source !== "conversation" && source !== "canvas") return res.status(400).json({ ok: false, error: "Skill 草稿来源无效" });
        const clientId = String(req.body?.clientId || "");
        if (!clientId || !session.hasClient(clientId)) return res.status(409).json({ ok: false, error: "发起提炼的网页已断开，请重新连接后再试" });
        const model = String(req.body?.model || "") || undefined;
        const effort = reasoningEffort(req.body?.effort);
        const previousCodexState = session.codexStateSnapshot;
        skillDraftRunning = true;
        try {
            if (source === "conversation") {
                const threadId = String(req.body?.threadId || "");
                if (!threadId) return res.status(409).json({ ok: false, error: "当前没有可提炼的对话" });
                if (threadId !== (workspace.activeThreadId || "")) return res.status(409).json({ ok: false, error: "当前对话已在其他页面切换，请同步后重试" });
                const history = await readCodexThread(emit, threadId, workspace.workspacePath);
                if (!history.messages.some((message) => message.role === "user" && message.turnId)) return res.status(409).json({ ok: false, error: "当前对话还没有可提炼的已完成内容" });
                session.setCodexState({ busy: true, threadId, turnId: "" }, { preserveReplay: true });
                const data = await generateCodexSkillDraft(emit, workspace.workspacePath, { source, threadId, model, effort });
                if (!session.hasClient(clientId)) return res.status(409).json({ ok: false, error: "发起提炼的网页已断开，请重新连接后再试" });
                return res.json({ ok: true, data });
            }
            const snapshot = session.canvasStateForClient(clientId);
            if (!snapshot || (snapshot as Record<string, unknown>).hasCanvas === false) return res.status(409).json({ ok: false, error: "当前页面没有可提炼的画布" });
            session.setCodexState({ busy: true, threadId: workspace.activeThreadId || "", turnId: "" }, { preserveReplay: true });
            const data = await generateCodexSkillDraft(emit, workspace.workspacePath, { source, snapshot, model, effort });
            if (!session.hasClient(clientId)) return res.status(409).json({ ok: false, error: "发起提炼的网页已断开，请重新连接后再试" });
            return res.json({ ok: true, data });
        } finally {
            skillDraftRunning = false;
            session.setCodexState(previousCodexState, { preserveReplay: true });
        }
    }));
    app.get("/agent/codex/skills/:name", route(async (req, res) => {
        res.json({ ok: true, data: await skillStore.get(routeParam(req.params.name)) });
    }));
    app.post("/agent/codex/skills", codexMutation(async (req, res) => {
        const data = await skillStore.create(req.body);
        session.emitAll("skills_changed", { forceReload: true });
        res.status(201).json({ ok: true, data });
    }));
    app.post("/agent/codex/skills/:name/enabled", codexMutation(async (req, res) => {
        if (typeof req.body?.enabled !== "boolean") return res.status(400).json({ ok: false, error: "Skill 启用状态无效" });
        const workspace = ensureSiteWorkspace(config);
        const selector = skillSelector(req.body);
        if (selector.name !== routeParam(req.params.name)) return res.status(400).json({ ok: false, error: "Skill 选择无效" });
        const data = await configureCodexSkill(emit, workspace.workspacePath, selector, req.body.enabled);
        session.emitAll("skills_changed", { forceReload: true });
        res.json({ ok: true, data });
    }));
    app.post("/agent/codex/skills/:name/delete", codexMutation(async (req, res) => {
        await skillStore.delete(routeParam(req.params.name), String(req.body?.expectedRevision || ""));
        session.emitAll("skills_changed", { forceReload: true });
        res.json({ ok: true });
    }));
    app.post("/agent/codex/skills/:name", codexMutation(async (req, res) => {
        const data = await skillStore.update(routeParam(req.params.name), req.body);
        session.emitAll("skills_changed", { forceReload: true });
        res.json({ ok: true, data });
    }));
    app.get("/agent/codex/threads", route(async (req, res) => {
        const workspace = ensureSiteWorkspace(config);
        const result = await listCodexThreads(emit, { cwd: workspace.workspacePath, searchTerm: String(req.query.searchTerm || "") });
        res.json({ ok: true, workspace, conversation: session.conversationStateSnapshot, ...result });
    }));
    app.post("/agent/codex/threads/new", codexMutation(async (req, res) => {
        const clientId = String(req.body?.clientId || "");
        session.beginConversation({ sourceClientId: clientId });
        setActiveThread("", { emptyThread: true, draftThread: true, sourceClientId: clientId }, true);
        const thread = await prepareDraftThread(clientId, permissionMode(req.body?.permissionMode));
        res.json({ ok: true, workspace: ensureSiteWorkspace(config), conversation: session.conversationStateSnapshot, thread: summarizeCodexThread(thread), messages: [] });
    }));
    app.post("/agent/codex/threads/reset", codexMutation(async (req, res) => {
        const clientId = String(req.body?.clientId || "");
        session.beginConversation({ sourceClientId: clientId });
        setActiveThread("", { emptyThread: true, draftThread: true, sourceClientId: clientId }, true);
        // 0.25.7: Claude Code / Galley 不需要 Codex 草稿线程，避免新建会话时又拉起 codex 与它的 MCP 插件。
        if (bridgeRuntime(config.runtime || "")) {
            return res.json({ ok: true, runtime: config.runtime, workspace: ensureSiteWorkspace(config), conversation: session.conversationStateSnapshot });
        }
        await prepareDraftThread(clientId, permissionMode(req.body?.permissionMode));
        res.json({ ok: true, workspace: ensureSiteWorkspace(config), conversation: session.conversationStateSnapshot });
    }));
    app.get("/agent/codex/threads/:threadId", route(async (req, res) => {
        const workspace = ensureSiteWorkspace(config);
        const threadId = routeParam(req.params.threadId);
        res.json({ ok: true, workspace, conversation: session.conversationStateSnapshot, ...(await readCodexThread(emit, threadId, workspace.workspacePath)) });
    }));
    app.post("/agent/codex/history/ack", (req, res) => {
        const threadId = String(req.body?.threadId || "");
        const turnIds = Array.isArray(req.body?.turnIds) ? req.body.turnIds.map(String) : [];
        session.acknowledgeCodexHistory(threadId, turnIds);
        res.json({ ok: true });
    });
    app.post("/agent/codex/threads/:threadId/resume", codexMutation(async (req, res) => {
        const threadId = routeParam(req.params.threadId);
        const clientId = String(req.body?.clientId || "");
        // 0.25.7: Claude Code / Galley 运行时不需要 Codex 线程，直接切会话即可，
        // 否则这里会把 codex app-server 再拉起来（用户看到的就是「还是 Codex 的插件」）。
        if (bridgeRuntime(config.runtime || "")) {
            const nextWorkspace = setActiveThread(threadId, { sourceClientId: clientId }, true);
            return res.json({ ok: true, runtime: config.runtime, workspace: nextWorkspace, conversation: session.conversationStateSnapshot });
        }
        try {
            const result = await prepareExistingThread(threadId, clientId, permissionMode(req.body?.permissionMode));
            const nextWorkspace = setActiveThread(threadId, { sourceClientId: clientId }, true);
            res.json({ ok: true, workspace: nextWorkspace, conversation: session.conversationStateSnapshot, ...result });
        } catch (error) {
            failPreparedConversation(error, threadId, clientId);
            throw error;
        }
    }));
    app.post("/agent/codex/threads/:threadId/delete", codexMutation(async (req, res) => {
        const workspace = ensureSiteWorkspace(config);
        const threadId = routeParam(req.params.threadId);
        await archiveCodexThread(emit, threadId, workspace.workspacePath);
        const nextWorkspace = setActiveThread(workspace.activeThreadId === threadId ? "" : workspace.activeThreadId || "", { sourceClientId: String(req.body?.clientId || "") });
        res.json({ ok: true, workspace: nextWorkspace, conversation: session.conversationStateSnapshot });
    }));
    app.post("/agent/codex/turn", codexMutation(async (req, res) => {
        const attachments = Array.isArray(req.body?.attachments) ? (req.body.attachments as AgentAttachment[]) : [];
        const workspace = ensureSiteWorkspace(config);
        const prompt = String(req.body?.prompt || "");
        if (!prompt.trim()) return res.status(400).json({ ok: false, error: "请输入任务内容" });
        const clientId = String(req.body?.clientId || "");
        if (!clientId || !session.hasClient(clientId)) return res.status(409).json({ ok: false, error: "发起任务的网页已断开，请重新连接后再试" });
        // 0.23: 用户在连接面板选了 Claude Code / Galley 时，同一入口按运行时分派，
        // 网页端不需要区分后端，断线重连后行为也一致。
        const runtime = config.runtime;
        if (runtime === "claude" || runtime === "galley") {
            const messageId = String(req.body?.messageId || Date.now());
            await messageMetadataStore.recordPending(messageId, req.body?.messageMetadata);
            const threadId = startBridgeTurn(runtime, prompt, String(req.body?.model || "") || undefined, clientId, attachments, reasoningEffort(req.body?.effort));
            return res.json({ ok: true, threadId, runtime });
        }
        const requestedThreadId = String(req.body?.threadId || "");
        const activeThreadId = workspace.activeThreadId || "";
        const conversation = session.conversationStateSnapshot;
        const requestedConversationId = String(req.body?.conversationId || "");
        const expectedRevision = Number(req.body?.expectedRevision || 0);
        if (requestedThreadId !== activeThreadId || conversation.threadId !== activeThreadId || (requestedConversationId && requestedConversationId !== conversation.conversationId) || (expectedRevision && expectedRevision !== conversation.revision)) {
            return res.status(409).json({ ok: false, code: "CONVERSATION_STALE", error: "当前会话已切换，已同步最新状态，请确认后重试", state: conversation });
        }
        if (!activeThreadId || !["ready", "warning"].includes(conversation.status)) {
            return res.status(409).json({ ok: false, code: "CONVERSATION_NOT_READY", error: "Codex 对话仍在初始化，请等待 MCP 加载完成", state: conversation });
        }
        const model = String(req.body?.model || "") || undefined;
        const effort = reasoningEffort(req.body?.effort);
        const skill = req.body?.skill === undefined ? undefined : await resolveCodexSkill(emit, workspace.workspacePath, skillSelector(req.body.skill), true);
        const messageId = String(req.body?.messageId || Date.now());
        const messageText = String(req.body?.messageText || prompt || `发送了 ${attachments.length} 张图片`);
        const messageMetadata = await messageMetadataStore.recordPending(messageId, req.body?.messageMetadata);
        let threadId = activeThreadId;
        logger.info("Codex turn accepted", { threadId: req.body?.threadId, model: model || "default", reasoningEffort: effort || "default", promptLength: prompt.length, attachmentCount: attachments.length });
        session.bindClient(clientId);
        session.markConversationRunning(threadId);
        session.setCodexState({ busy: true, threadId, turnId: "" });
        try {
            let turnId = "";
            const attachmentRefs = session.setTurnAttachments(clientId, attachments);
            session.emitThread("chat_message", threadId, {
                sourceClientId: clientId,
                message: { id: `${threadId}:pending:synthetic:user`, itemId: "synthetic:user", clientMessageId: messageId, threadId, turnId: "", role: "user", text: messageText, ...messageMetadata },
            });
            let chatTurnId = "";
            /** 将包装层日志和兜底错误固定广播到当前 turn。 */
            const lifecycleEmit = (type: string, payload: unknown) => {
                const value = payload && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : { value: payload };
                const eventThreadId = String(value.threadId || value.thread_id || threadId);
                const eventTurnId = String(value.turnId || value.turn_id || turnId);
                const sourceClientId = String(value.sourceClientId || clientId);
                session.emitThread(type, eventThreadId, {
                    ...value,
                    threadId: eventThreadId,
                    thread_id: eventThreadId,
                    ...(eventTurnId ? { turnId: eventTurnId, turn_id: eventTurnId } : {}),
                    ...(sourceClientId ? { sourceClientId } : {}),
                });
            };
            void runCodexTurn(withAttachmentContext(prompt, attachmentRefs), lifecycleEmit, attachments, {
                threadId,
                cwd: workspace.workspacePath,
                permissionMode: permissionMode(req.body?.permissionMode),
                model,
                effort,
                ...(skill ? { skill: { name: skill.name, path: skill.path } } : {}),
                messageText,
                appEmit: emit,
                onStart: () => session.bindClient(clientId),
                onThread: (actualThreadId) => {
                    const threadChanged = actualThreadId !== threadId;
                    void messageMetadataStore.bindThread(messageId, actualThreadId).catch((error) => logger.warn("Failed to bind message metadata to thread", { clientMessageId: messageId, threadId: actualThreadId, error }));
                    if (actualThreadId !== threadId) {
                        threadId = actualThreadId;
                        setActiveThread(threadId, { emptyThread: true, sourceClientId: clientId });
                    }
                    session.markConversationRunning(threadId);
                    session.setCodexState({ busy: true, threadId, turnId: "" });
                    if (threadChanged) {
                        session.emitThread("chat_message", threadId, {
                            sourceClientId: clientId,
                            message: { id: `${threadId}:pending:synthetic:user`, itemId: "synthetic:user", clientMessageId: messageId, threadId, turnId: "", role: "user", text: messageText, ...messageMetadata },
                        });
                    }
                },
                onTurn: (actualTurnId) => {
                    turnId = actualTurnId;
                    void messageMetadataStore.bindTurn(messageId, threadId, turnId).catch((error) => logger.warn("Failed to bind message metadata to turn", { clientMessageId: messageId, threadId, turnId, error }));
                    if (chatTurnId !== turnId) {
                        chatTurnId = turnId;
                        session.emitThread("chat_message", threadId, {
                            turnId,
                            sourceClientId: clientId,
                            message: { id: `${threadId}:${turnId}:synthetic:user`, itemId: "synthetic:user", clientMessageId: messageId, threadId, turnId, role: "user", text: messageText, ...messageMetadata },
                        });
                    }
                    logger.info("Codex turn started", { threadId, turnId, model: model || "default", reasoningEffort: effort || "default" });
                    session.setCodexState({ busy: true, threadId, turnId });
                },
                onFinish: () => {
                    logger.info("Codex turn finished", { threadId, turnId });
                    if (!turnId) void messageMetadataStore.remove(messageId, threadId).catch((error) => logger.warn("Failed to remove unbound message metadata", { clientMessageId: messageId, error }));
                    session.clearTurnAttachments(clientId);
                    if (clientId) session.releaseClient(clientId);
                    session.setCodexState({ busy: false, threadId, turnId });
                    session.finishConversationRun(threadId);
                },
            });
            res.json({ ok: true, threadId });
        } catch (error) {
            await messageMetadataStore.remove(messageId, threadId).catch((metadataError) => logger.warn("Failed to remove rejected message metadata", { clientMessageId: messageId, error: metadataError }));
            session.releaseClient(clientId);
            session.setCodexState({ busy: false, threadId, turnId: "" });
            session.finishConversationRun(threadId);
            throw error;
        }
    }));

    /** 将 Codex 写操作串行化，避免多窗口在异步请求期间交叉修改会话。 */
    function codexMutation(handler: (req: Request, res: Response) => unknown | Promise<unknown>) {
        return route(async (req, res) => {
            if (!session.beginCodexMutation()) return res.status(409).json({ ok: false, code: "CONVERSATION_BUSY", error: "Codex 正在运行或正在切换会话，请稍后重试", state: session.conversationStateSnapshot });
            try {
                return await handler(req, res);
            } finally {
                session.endCodexMutation();
            }
        });
    }
    app.post("/agent/codex/approval", route(async (req, res) => {
        const decision = String(req.body?.decision || "");
        if (!["accept", "acceptForSession", "decline", "cancel"].includes(decision)) return res.status(400).json({ ok: false, error: "无效的审批决定" });
        const ok = await resolveCodexApproval(String(req.body?.requestId || ""), decision);
        res.status(ok ? 200 : 409).json({ ok, ...(ok ? {} : { error: "审批请求已失效" }) });
    }));
    app.post("/agent/codex/interrupt", route(async (req, res) => {
        const ok = await interruptCodexTurn(skillDraftRunning ? undefined : String(req.body?.threadId || ""));
        res.status(ok ? 200 : 409).json({ ok, ...(ok ? {} : { error: "当前没有可停止的任务" }) });
    }));
    app.post("/agent/claude/turn", (req, res) => {
        runClaudeTurn({ prompt: String(req.body?.prompt || ""), emit, model: String(req.body?.model || "") || undefined });
        res.json({ ok: true });
    });

    /** 0.23: 列出本机可用的本地 Agent，供连接面板渲染卡片。 */
    app.get("/api/agent/runtimes", (_req, res) => res.json({ ok: true, runtime: config.runtime || "", runtimes: detectRuntimes() }));

    /**
     * 0.26: 默认位置扫不到 Agent 时，用户手选一个安装目录，这里递归扫目标可执行文件，
     * 命中就持久化到 canvas-agent.json 的 agentPaths，之后探测/连接都按它走。
     */
    app.post("/api/agent/runtime-path", (req, res) => {
        const runtime = req.body?.runtime;
        if (!isAgentRuntimeId(runtime)) return res.status(400).json({ ok: false, error: "unknown runtime" });
        const result = applyRuntimeDir(runtime, String(req.body?.dir || ""));
        res.json({ ...result, runtimes: detectRuntimes() });
    });

    /** 清除手选目录，回到默认位置扫描。 */
    app.delete("/api/agent/runtime-path", (req, res) => {
        const runtime = String(req.query?.runtime || req.body?.runtime || "");
        if (!isAgentRuntimeId(runtime)) return res.status(400).json({ ok: false, error: "unknown runtime" });
        writeAgentPath(runtime, null);
        res.json({ ok: true, runtime, runtimes: detectRuntimes() });
    });

    /** 0.23: 记录用户选中的运行时，刷新页面后仍能还原卡片状态。 */
    app.post("/api/agent/runtime", (req, res) => {
        const runtime = req.body?.runtime;
        if (runtime && !isAgentRuntimeId(runtime)) return res.status(400).json({ ok: false, error: "unknown runtime" });
        const previous = config.runtime || "";
        config.runtime = runtime || undefined;
        saveConfig(config);
        const next = config.runtime || "";
        // 0.25.7: 换运行时就把画布侧会话切到新运行时，
        // 否则网页端仍拿着上一套 Codex 线程，连接面板会继续等 Codex 的 MCP 初始化。
        if (next !== previous) {
            resetClaudeSession();
            resetGalleySession();
            session.beginConversation();
            if (bridgeRuntime(next)) {
                // 0.28.4: bridge 运行时没有 Codex 线程，必须显式激活自己的会话 id，
                // 否则网页拿到的 threadId 仍是上一个运行时的，连接面板会一直停在初始化。
                setActiveThread(next, { runtimeSwitched: true }, true);
                session.activateConversation(next);
            } else {
                // 0.28.4: 切回 Codex 不恢复旧对话，直接清空并准备一条全新线程。
                setActiveThread("", { runtimeSwitched: true, emptyThread: true, draftThread: true }, true);
                void prepareDraftThread("", "request").catch((error) => logger.warn("Failed to prepare codex thread after runtime switch", { error }));
            }
        }
        if (next !== previous) emit("agent_bootstrap", { type: "runtime.changed", runtime: next, previous });
        res.json({ ok: true, runtime: next });
    });

    /** 0.23: Galley 运行时没有 MCP，由 canvas-agent 驱动会话并回传画布操作。 */
    app.post("/agent/galley/turn", route(async (req, res) => {
        if (session.codexBusy) return res.status(409).json({ ok: false, error: "Agent 正在运行，请稍后重试" });
        await runGalleyTurn({ prompt: String(req.body?.prompt || ""), emit, model: String(req.body?.model || "") || undefined, effort: reasoningEffort(req.body?.effort), canvasState: () => session.canvasStateSummary(), callTool: (name, input) => session.callTool(name, input) });
        res.json({ ok: true });
    }));
    app.use((_req, res) => res.status(404).json({ ok: false, error: "not found" }));
    app.use((error: Error, req: Request, res: Response, _next: NextFunction) => {
        logger.error("HTTP request failed", { method: req.method, path: req.path, error });
        if (error instanceof SkillStoreError || error instanceof CodexSkillLookupError) return void res.status(error.statusCode).json({ ok: false, error: error.message });
        res.status(500).json({ ok: false, error: error.message });
    });

    app.listen(port, "127.0.0.1", () => {
        console.log("Infinite Canvas Agent");
        checkVersions();
        console.log(`Local URL: ${config.url}`);
        console.log(`Connect token: ${config.token}`);
        console.log("Codex MCP is not installed by this command.");
        console.log("Optional MCP add: codex mcp add infinite-canvas -- npx -y @basketikun/canvas-agent@latest mcp");
        console.log("Remove manually added MCP: codex mcp remove infinite-canvas");
        if (logger.enabled) console.log(`Debug log: ${logger.filePath}`);
        logger.info("Canvas Agent started", { url: config.url, workspace: ensureSiteWorkspace(config).workspacePath, debugLog: logger.filePath });
        const activeThreadId = initialWorkspace.activeThreadId || "";
        // 0.25.7: 选了 Claude / Galley 时不再预热 Codex 线程，
        // 否则新建窗口仍会拉起 codex app-server 并加载一套 MCP 插件。
        if (bridgeRuntime(config.runtime || "")) {
            session.activateConversation(config.runtime || "", "");
            logger.info("Bridge runtime active, skip Codex prepare", { runtime: config.runtime });
            return;
        }
        if (activeThreadId && session.beginCodexMutation()) {
            void prepareExistingThread(activeThreadId).catch(async (error) => {
                if (!isRecoverableThreadError(error)) return failPreparedConversation(error, activeThreadId);
                session.beginConversation();
                setActiveThread("", { emptyThread: true, draftThread: true }, true);
                await prepareDraftThread("", "request");
            }).finally(() => session.endCodexMutation()).catch(() => undefined);
        }
    });
}

/** 将异步 Express 路由异常交给统一错误处理中间件。 */
function route(handler: (req: Request, res: Response) => Promise<unknown>) {
    return (req: Request, res: Response, next: NextFunction) => void handler(req, res).catch(next);
}

/** 从 Express 路由参数中读取单个字符串。 */
function routeParam(value: string | string[]) {
    return Array.isArray(value) ? value[0] || "" : value;
}

function permissionMode(value: unknown): AgentPermissionMode {
    return value === "automatic" || value === "full" ? value : "request";
}

function reasoningEffort(value: unknown): CodexReasoningEffort | undefined {
    return value === "minimal" || value === "low" || value === "medium" || value === "high" || value === "xhigh" || value === "max" || value === "ultra" ? value : undefined;
}

function startupStatus(value: unknown): "starting" | "ready" | "failed" | "cancelled" {
    return value === "starting" || value === "ready" || value === "failed" ? value : "cancelled";
}

function mcpInventory(value: unknown) {
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return [];
        const server = item as Record<string, unknown>;
        const name = String(server.name || "");
        return name ? [{ name, authStatus: String(server.authStatus || "") || undefined }] : [];
    });
}

/** 读取浏览器提交的 Skill 选择器；真实路径随后必须通过原生列表校验。 */
function skillSelector(value: unknown): CodexSkillSelector {
    const selector = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const name = typeof selector.name === "string" ? selector.name : "";
    const skillPath = typeof selector.path === "string" ? selector.path : "";
    if (!name || !skillPath) throw new CodexSkillLookupError("Skill 选择无效", 400);
    return { name, path: skillPath };
}

/** 使用当前操作系统的文件管理器定位本地文件。 */
function revealLocalFile(filePath: string, isDirectory: boolean) {
    const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer.exe" : "xdg-open";
    const args = process.platform === "darwin"
        ? ["-R", filePath]
        : process.platform === "win32"
            ? [isDirectory ? filePath : `/select,${filePath}`]
            : [isDirectory ? filePath : path.dirname(filePath)];
    return new Promise<void>((resolve, reject) => {
        const child = spawn(command, args, { detached: true, stdio: "ignore" });
        child.once("spawn", () => {
            child.unref();
            resolve();
        });
        child.once("error", reject);
    });
}

/** 结合服务配置解析当前请求 URL。 */
function requestUrl(req: Request, config: CanvasAgentConfig) {
    return new URL(req.originalUrl || req.url || "/", config.url);
}

/** 设置跨域响应头并记录通过 token 授权的来源。 */
function setCors(req: Request, res: Response, url: URL, config: CanvasAgentConfig) {
    const origin = req.headers.origin;
    res.setHeader("Access-Control-Allow-Origin", origin || "*");
    res.setHeader("Access-Control-Allow-Headers", "content-type,x-canvas-agent-token");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    if (!origin || req.method === "OPTIONS" || url.pathname === "/health" || url.pathname === "/config") return true;
    config.origins ||= [];
    if (validToken(req, url, config.token) && !config.origins.includes(origin)) {
        config.origins.push(origin);
        saveConfig(config);
    }
    res.setHeader("Vary", "Origin");
    return config.origins.includes(origin);
}

/** 仅供非 Codex 运行时的模型选择；Claude CLI 使用模型别名，档位来自 CLI 自己的合法枚举。 */
async function claudeModels() {
    const levels = await listClaudeEffortLevels();
    const options = effortOptions(levels);
    const entry = (id: string, displayName: string, preferred: "low" | "medium" | "high", isDefault: boolean) => ({
        id,
        model: id,
        displayName,
        defaultReasoningEffort: defaultEffort(levels, preferred),
        supportedReasoningEfforts: options,
        isDefault,
    });
    return [entry("default", "默认模型", "medium", true), entry("sonnet", "Claude Sonnet", "medium", false), entry("opus", "Claude Opus", "high", false), entry("haiku", "Claude Haiku", "low", false)];
}

/** Claude Code / Galley 由 canvas-agent 直接驱动 CLI，不走 Codex 的 MCP 会话。 */
function bridgeRuntime(runtime: string): runtime is "claude" | "galley" {
    return runtime === "claude" || runtime === "galley";
}

/** 运行时展示名，用于聊天标题与提示文案。 */
function runtimeLabel(runtime: string) {
    if (runtime === "claude") return "Claude Code";
    if (runtime === "galley") return "Galley";
    return "Codex";
}

/** 校验请求查询参数或请求头中的连接 token。 */
function validToken(req: Request, url: URL, token: string) {
    const header = req.headers["x-canvas-agent-token"];
    return url.searchParams.get("token") === token || header === token || (Array.isArray(header) && header.includes(token));
}

/** 向 Agent 提示词追加本轮图片附件引用说明。 */
function withAttachmentContext(prompt: string, attachments: Array<{ id: string; name: string }>) {
    if (!attachments.length) return prompt;
    const list = attachments.map((item, index) => `${index + 1}. attachmentId=${item.id}, name=${JSON.stringify(item.name)}`).join("\n");
    return `${prompt}\n\n本轮可用图片附件（顺序与图片输入一致）：\n${list}\n需要把附件放入画布或作为生成参考图时，先调用 canvas_create_attachment_nodes，再使用返回的画布节点 ID 创建生成流程。`;
}
