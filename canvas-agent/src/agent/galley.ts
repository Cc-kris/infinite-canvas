import { spawn } from "node:child_process";

import { AGENT_PROMPT } from "../config.js";
import type { CanvasSnapshot } from "../canvas/types.js";
import { errorMessage } from "../utils/value.js";
import { canvasStateSection, CANVAS_OPS_PROTOCOL, CANVAS_TOOL_PROTOCOL, extractCanvasToolCalls, normalizeCanvasOps } from "./ops-protocol.js";
import { GALLEY_EFFORT_LEVELS, defaultEffort, effortOptions, isEffortLevel, type EffortLevel } from "./efforts.js";
import { resolveCommand } from "./runtimes.js";
import type { AgentEmit } from "./types.js";

/**
 * Galley 是编排型 Agent：canvas-agent 通过 CLI 建会话并轮询结果。
 * 路径每次调用时现算：CLI 可能在画布启动之后才装好，模块加载时缓存会一直失败。
 */
function galleyBin() {
    return process.env.GALLEY_BIN || resolveCommand("galley");
}
const TIMEOUT_MS = Number(process.env.GALLEY_TURN_TIMEOUT_MS) || 15 * 60 * 1000;

/** 当前 Galley 会话 id：同一画布对话复用，才能像 Codex 那样保持上下文。 */
let currentSessionId = "";
/** 当前会话创建时用的模型（displayName）；换模型要新建会话，因为 Galley 的模型在会话创建时固定。 */
let currentSessionModel = "";
/** 本轮是否已被用户中断：轮询线程据此提前退出，不再等满 15 分钟。 */
let interrupted = false;
/** 已下发给当前会话的思考强度；同一档位不重复发 slash 指令，避免污染会话记录。 */
let currentSessionEffort = "";

/**
 * Galley 会把上游失败（400 invalid_request / 429 等）当成一条助手答复写进会话。
 * 一旦它留在历史里，之后每次请求都要把它重新序列化发给上游，于是同一会话会连续失败、
 * 报错里的 column 还会随错误文本一起增长（实测每次 +304 字符）。
 * 所以这种答复既不能当结果用，也不能留在上下文里：丢弃会话，用干净会话重试。
 */
const MAX_UPSTREAM_RETRIES = 2;
const UPSTREAM_ERROR_ANSWER = /^\s*!!!Error:/;

function isUpstreamErrorAnswer(text: string) {
    return UPSTREAM_ERROR_ANSWER.test(text);
}

/** 测试用：判定一条助手答复是否其实是 Galley 转述的上游失败。 */
export const __testing = { isUpstreamErrorAnswer };

/** 断开/重置会话时清空 Galley 会话上下文。 */
export function resetGalleySession() {
    currentSessionId = "";
    currentSessionModel = "";
    currentSessionEffort = "";
}

/** 当前 Galley 会话 id（调试与日志用）。 */
export function galleySessionId() {
    return currentSessionId;
}

type GalleyTurnOptions = {
    prompt: string;
    emit: AgentEmit;
    /** 复用 CanvasSession.callTool，把文本里的操作真正落到网页。 */
    callTool: (name: string, input: unknown) => Promise<unknown>;
    /** 用户在画布侧选的模型（`galley llm list` 的 displayName）。 */
    model?: string;
    /** 用户在画布侧选的思考强度；通过 GA 的 `/session.reasoning_effort=<level>` 下发到会话。 */
    effort?: string;
    /** 每轮取最新画布快照：Galley 没有 MCP，只能随任务注入。 */
    canvasState?: () => CanvasSnapshot | null;
};

/** 每轮最多回灌几次工具结果；超出就让用户再发一次，避免 CLI 往返无上限。 */
const MAX_TOOL_ROUNDS = Math.max(1, Number(process.env.GALLEY_TOOL_ROUNDS) || 3);
/** 工具结果回灌给模型时截断，避免 canvas_get_state 之类的大快照撑爆上下文。 */
const TOOL_RESULT_LIMIT = 4000;

/** 把工具结果序列化成可回灌的文本。 */
function truncateResult(value: unknown) {
    let text: string;
    try {
        text = typeof value === "string" ? value : JSON.stringify(value);
    } catch {
        text = String(value);
    }
    return text.length > TOOL_RESULT_LIMIT ? `${text.slice(0, TOOL_RESULT_LIMIT)}…（已截断）` : text;
}

/** 用 Galley CLI 跑一轮对话，并把结果与画布操作回传给网页。 */
export async function runGalleyTurn({ prompt, emit, callTool, model, effort, canvasState = () => null }: GalleyTurnOptions) {
    if (!prompt.trim()) return;
    const threadId = "galley";
    const turnId = `galley-${Date.now()}`;
    interrupted = false;
    emit("agent_event", { agent: "galley", threadId, turnId, type: "turn.started" });
    try {
        // 0.28.6: 工具回环——模型写 canvas-tool 块，这里立即执行并把结果回灌下一轮，
        // 语义上等价 Codex 的 MCP 往返（可实时读数、可拿到错误重试）。
        let task = [
            "## 本轮环境（务必先读）",
            "你没有 MCP、没有内置工具、没有文件读写权限；你唯一能操作画布的方式就是输出 canvas-tool 代码块。用户在等你改画布时，不要只描述计划，直接输出工具块。",
            CANVAS_TOOL_PROTOCOL,
            CANVAS_OPS_PROTOCOL,
            AGENT_PROMPT,
            canvasStateSection(canvasState()),
            "",
            `用户请求：${prompt}`,
        ].filter(Boolean).join("\n");
        let answer = "";
        for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
            let text = "";
            for (let attempt = 0; ; attempt += 1) {
                const { sessionId, baseline } = await dispatch(task, model, effort, emit);
                try {
                    text = await waitForAnswer(sessionId, baseline);
                    break;
                } catch (error) {
                    if (!(error instanceof UpstreamErrorAnswer)) throw error;
                    // 上游失败已被 stop 打断：这条会话的历史脏了，再发只会继续 400，必须换新会话。
                    resetGalleySession();
                    const detail = errorMessage(error).replace(/^!!!Error:\s*/, "").slice(0, 300);
                    emit("agent_log", { text: `Galley 上游拒绝本轮请求，已换新会话重试（第 ${attempt + 1} 次）：${detail}` });
                    if (attempt >= MAX_UPSTREAM_RETRIES) throw new Error(detail);
                    await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
                }
            }
            const toolBlock = extractCanvasToolCalls(text);
            const { clean, ops: rawOps } = extractOps(toolBlock.clean);
            let answerText = clean;
            if (rawOps.length) {
                try {
                    // 0.28.5: 模型可能给 MCP 工具名（add_text_nodes 等），先归一化成原子操作再落画布。
                    const ops = normalizeCanvasOps(rawOps, canvasState());
                    await callTool("canvas_apply_ops", { ops });
                } catch (error) {
                    // 画布拒绝时不能让用户以为改成功了：把原因追加到回答里。
                    const reason = errorMessage(error);
                    emit("agent_log", { text: `画布操作失败：${reason}` });
                    answerText = `${clean}\n\n画布操作未执行：${reason}`.trim();
                }
            }
            answer = answerText || answer;
            if (!toolBlock.calls.length) break;
            if (round === MAX_TOOL_ROUNDS) {
                answer = `${answer}\n\n（本轮已达到 ${MAX_TOOL_ROUNDS} 轮工具调用上限，剩下的操作没有执行；如果需要继续，请再发一次。）`.trim();
                break;
            }
            const results: string[] = [];
            for (const call of toolBlock.calls) {
                if (interrupted) throw new Error("已停止本轮 Galley 任务");
                emit("agent_log", { text: `画布工具：${call.name}` });
                try {
                    results.push(`- ${call.name} 成功：${truncateResult(await callTool(call.name, call.input))}`);
                } catch (error) {
                    // 失败也要回灌：模型据此改参数重试，这是对齐 Codex 的关键一环。
                    results.push(`- ${call.name} 失败：${errorMessage(error)}`);
                }
            }
            task = [
                "## 工具执行结果",
                ...results,
                "",
                canvasStateSection(canvasState()),
                "",
                "请基于以上真实结果继续完成用户请求：还需要操作就再输出 canvas-tool 代码块，已经完成就直接给出最终回答（不要再输出工具块）。",
            ].join("\n");
        }
        emit("agent_event", {
            agent: "galley",
            threadId,
            turnId,
            type: "item.completed",
            item: { id: `galley-${Date.now()}`, type: "agent_message", text: answer },
        });
        emit("agent_event", { agent: "galley", threadId, turnId, type: "turn.completed", status: "completed" });
        emit("agent_done", { agent: "galley", code: 0 });
    } catch (error) {
        const message = errorMessage(error);
        emit("agent_error", { message });
        emit("agent_event", { agent: "galley", threadId, turnId, type: "turn.completed", status: "failed", error: { message } });
        emit("agent_done", { agent: "galley", code: 1 });
    }
}

/**
 * 把这一轮任务投给 Galley：已有会话就 `session send` 续接（保留上下文），
 * 没有会话或会话已失效才 `session new`。返回本轮起点，用来区分新回复与历史。
 */
async function dispatch(task: string, model: string | undefined, effort: string | undefined, emit: AgentEmit) {
    // 0.25.7: Galley 的模型在会话创建时固定，换模型必须新建会话，否则选择不生效。
    const wanted = model && model !== "default" ? model : "";
    if (currentSessionId && currentSessionModel !== wanted) {
        emit("agent_log", { text: `模型已切换为 ${wanted || "跟随 Galley"}，新建 Galley 会话` });
        resetGalleySession();
    }
    if (currentSessionId) {
        // 起点必须在发任何消息之前取：slash 控制指令也会推进 turnIndex。
        const baseline = await lastTurnIndex(currentSessionId);
        try {
            await applyEffort(currentSessionId, effort, emit);
            await runCli(["session", "send", currentSessionId, task]);
            emit("agent_log", { text: `Galley session: ${currentSessionId}（续接）` });
            return { sessionId: currentSessionId, baseline };
        } catch (error) {
            emit("agent_log", { text: `Galley 续接失败，改为新会话：${errorMessage(error)}` });
            currentSessionId = "";
        }
    }
    const sessionId = await createSession(task, model);
    currentSessionId = sessionId;
    currentSessionModel = model && model !== "default" ? model : "";
    emit("agent_log", { text: `Galley session: ${sessionId}` });
    // GA 用首条用户消息派生会话标题，所以新会话的首条消息必须是真实任务；
    // 档位只能在会话建好之后补发，因此首轮按模型默认档位跑，下一轮起按所选档位。
    await applyEffort(sessionId, effort, emit, true);
    // 新会话首轮回复的 turnIndex 就是 0，起点必须取 -1，否则永远等不到。
    return { sessionId, baseline: -1 };
}

/**
 * 思考强度通过 GA 的 slash 指令下发：`/session.reasoning_effort=<level>`。
 * GA 收到后直接 setattr 到 llm 后端并消费这条消息（不进模型上下文、不产生回答），
 * 代价是它在 Galley 会话记录里留下一行用户消息，所以同档位只在变更时发送。
 */
async function applyEffort(sessionId: string, effort: string | undefined, emit: AgentEmit, deferred = false) {
    const level: EffortLevel | undefined = isEffortLevel(effort) ? effort : undefined;
    if (!level || level === currentSessionEffort) return;
    try {
        await runCli(["session", "send", sessionId, `/session.reasoning_effort=${level}`]);
        currentSessionEffort = level;
        emit("agent_log", { text: deferred ? `思考强度 ${level} 已登记，下一轮起生效` : `思考强度已设为 ${level}` });
    } catch (error) {
        // 档位下发失败不该阻断本轮任务，只是退回模型默认档位。
        emit("agent_log", { text: `思考强度设置失败（本轮按默认档位）：${errorMessage(error)}` });
    }
}

/** 中断当前 Galley 轮次；返回是否真的发出了停止指令。 */
export async function interruptGalleyTurn() {
    if (!currentSessionId) return false;
    interrupted = true;
    try {
        await runCli(["session", "stop", currentSessionId]);
        return true;
    } catch {
        return false;
    }
}

/** 读取可选模型：直接复用 Galley 自己的模型库，避免画布侧硬编码一份。 */
export async function listGalleyModels() {
    const output = await runCli(["llm", "list"]);
    const rows = output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .flatMap((line) => {
            try {
                return [JSON.parse(line) as { name?: string; key?: string; displayName?: string; isCurrent?: boolean }];
            } catch {
                return [];
            }
        });
    const data = rows
        .map((row) => {
            const name = String(row.displayName || row.name || "").trim();
            if (!name) return null;
            return {
                id: String(row.key || name),
                model: name,
                displayName: name,
                defaultReasoningEffort: defaultEffort(GALLEY_EFFORT_LEVELS),
                // 0.28.4: 以前这里恒为空数组，画布只剩一个「中」可选；
                // 现在按 GA 会话层真实接受的档位返回，用户可按模型挑强度。
                supportedReasoningEfforts: effortOptions(GALLEY_EFFORT_LEVELS),
                isDefault: Boolean(row.isCurrent),
            };
        })
        .filter(Boolean) as Array<Record<string, unknown>>;
    return {
        data: [
            { id: "default", model: "default", displayName: "跟随 Galley 当前模型", defaultReasoningEffort: defaultEffort(GALLEY_EFFORT_LEVELS), supportedReasoningEfforts: effortOptions(GALLEY_EFFORT_LEVELS), isDefault: !rows.some((row) => row.isCurrent) },
            ...data,
        ],
    };
}

/** 新建 Galley 会话，返回会话 id。 */
async function createSession(task: string, model?: string) {
    const args = ["session", "new", "--supervisor", "canvas-agent"];
    if (model && model !== "default") args.push("--llm", model);
    args.push(task);
    const output = await runCli(args);
    const line = output.split(/\r?\n/).filter(Boolean).pop() || "{}";
    const payload = JSON.parse(line) as { session?: { id?: string }; error?: string; message?: string };
    const id = payload.session?.id;
    if (!id) throw new Error(payload.message || payload.error || "Galley 会话创建失败");
    return id;
}

/** 会话最后一轮的 turnIndex；没有历史返回 0。 */
async function lastTurnIndex(sessionId: string) {
    const messages = await showMessages(sessionId, 4);
    return messages.reduce((max, item) => Math.max(max, Number(item.turnIndex) || 0), 0);
}

/**
 * 等本轮助手回复真正结束。
 *
 * 三个实测约束（2026-12-01，隔离实例）：
 * 1. 不能靠轮询 finalAnswer：Galley 给每条中间消息都写了 finalAnswer（turnIndex 0 的
 *    「我先读取保存下来的提示词文件。」也带），第一句过程话就会被当成结果，真正的
 *    canvas-tool 答复被丢掉。只有 live.openRun/agentRunning 都为 false 才算结束。
 * 2. 上游 400 会被写成一条助手答复，而 Galley 自己会拿着这份脏历史一直重试，
 *    run 永不结束（实测连试 4 次，报错 column 每次 +304）。所以一旦看到这类答复，
 *    必须主动 `session stop` 打断，再抛弃该会话重来。
 * 3. 因此用固定短切片反复等：切片内既可能结束，也可能暴露上游错误。
 */
class UpstreamErrorAnswer extends Error {}

const WAIT_SLICE_SECONDS = 12;

async function waitForAnswer(sessionId: string, baseline: number) {
    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (interrupted) throw new Error("已停止本轮 Galley 任务");
        const output = await runCli([
            "session",
            "wait",
            sessionId,
            "--until-idle",
            "--after-turn",
            String(baseline + 1),
            "--timeout",
            String(WAIT_SLICE_SECONDS),
            "--poll",
            "1",
            "--tail",
            "12",
        ]);
        const rows = output
            .split(/\r?\n/)
            .filter(Boolean)
            .flatMap((line) => {
                try {
                    return [
                        JSON.parse(line) as {
                            phase?: string;
                            status?: string;
                            reason?: string;
                            messages?: GalleyMessage[];
                        },
                    ];
                } catch {
                    return [];
                }
            });
        const finalRow = rows.filter((row) => Array.isArray(row.messages)).pop();
        const fresh = (finalRow?.messages || []).filter(
            (item) => item.role === "agent" && (Number(item.turnIndex) || 0) >= baseline + 1,
        );
        const broken = fresh.find((item) => isUpstreamErrorAnswer(String(item.content || item.finalAnswer || "")));
        if (broken) {
            // 停止是为了不让 Galley 继续拿脏历史重试（否则这一轮永远不结束）。
            await runCli(["session", "stop", sessionId]).catch(() => undefined);
            throw new UpstreamErrorAnswer(String(broken.content || broken.finalAnswer || "").trim());
        }
        // 只有 status === "completed" 才是真结束；切片超时的 final 行是 status="timed_out"，
        // 若只看「有 status」就会把还在跑的运行当成结束（实测踩过）。
        if (rows.some((row) => row.phase === "final" && row.status === "completed")) {
            const last = fresh.pop();
            const answer = String(last?.finalAnswer || last?.content || "").trim();
            if (!answer) throw new Error("Galley 会话已结束但没有返回内容");
            return answer;
        }
        // 切片超时：run 还在跑，继续等。
    }
    throw new Error("Galley 会话超时未返回结果");
}

type GalleyMessage = { id?: string; role?: string; content?: string; finalAnswer?: string; summary?: string; turnIndex?: number };

/** 读取会话尾部若干条消息；以 NDJSON 逐行返回。 */
async function showMessages(sessionId: string, tail: number): Promise<GalleyMessage[]> {
    const output = await runCli(["session", "show", sessionId, "--tail", String(tail)]);
    return output
        .split(/\r?\n/)
        .filter(Boolean)
        .flatMap((line) => {
            try {
                return [JSON.parse(line) as GalleyMessage];
            } catch {
                return [];
            }
        });
}

/** Windows 的 cmd 用系统代码页（中文环境是 GBK）输出，直接按 UTF-8 解会变成乱码。 */
function decodeOutput(buffer: Buffer) {
    if (!buffer.length) return "";
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
        try {
            return new TextDecoder("gbk").decode(buffer);
        } catch {
            return buffer.toString("latin1");
        }
    }
}

/** 把 cmd 的本地化报错换成用户能照做的建议。 */
function friendlyCliError(detail: string) {
    if (/不是内部或外部命令|is not recognized as an internal or external command/i.test(detail)) {
        return "未找到 Galley 命令行工具（galley.exe）。请先打开一次 Galley 桌面版（首次启动会登记 CLI 位置），或在设置里重新连接 Agent。";
    }
    return detail;
}

/** 执行一条 galley CLI 命令并收集 stdout。 */
function runCli(args: string[]) {
    return new Promise<string>((resolve, reject) => {
        const bin = galleyBin();
        if (!bin) {
            reject(new Error("未找到 Galley 命令行工具（galley.exe）。请先打开一次 Galley 桌面版（首次启动会登记 CLI 位置），或设置环境变量 GALLEY_BIN 指向 galley.exe。"));
            return;
        }
        // Windows 上只有 .cmd / .bat 需要经过 shell；.exe 直接 spawn，避免路径含空格时被 cmd 拆开。
        const useShell = process.platform === "win32" && /\.(cmd|bat)$/i.test(bin);
        const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], shell: useShell, windowsHide: true });
        const out: Buffer[] = [];
        const errOut: Buffer[] = [];
        child.stdout?.on("data", (chunk: Buffer) => out.push(chunk));
        child.stderr?.on("data", (chunk: Buffer) => errOut.push(chunk));
        child.on("error", (error) => reject(new Error(`无法启动 Galley：${error.message}`)));
        child.on("close", (code) => {
            if (code === 0) {
                resolve(decodeOutput(Buffer.concat(out)));
                return;
            }
            reject(new Error(friendlyCliError(decodeOutput(Buffer.concat(errOut)).trim()) || `galley 退出码 ${code}`));
        });
    });
}

/** 从回答中拆出 canvas-ops 代码块。 */
export function extractOps(text: string) {
    const ops: unknown[] = [];
    // 模型偶尔写成 ```json canvas-ops 或 canvas_ops，这里一并收。
    const clean = text.replace(/```(?:json\s*)?canvas[-_]ops\s*([\s\S]*?)```/g, (_match, body: string) => {
        try {
            const parsed = JSON.parse(body.trim());
            if (Array.isArray(parsed)) ops.push(...parsed);
            else if (parsed && typeof parsed === "object") ops.push(parsed);
        } catch {
            /* 解析失败时保留原文，交给用户判断 */
        }
        return "";
    });
    // Galley 会在回答末尾附 <next-suggestion> 标签，画布侧不需要。
    const withoutSuggestion = clean.replace(/<next-suggestion>[\s\S]*?<\/next-suggestion>/gi, "").trim();
    return { clean: withoutSuggestion, ops };
}
