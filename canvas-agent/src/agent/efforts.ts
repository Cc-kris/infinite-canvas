import { spawn } from "node:child_process";

import { resolveCommand } from "./runtimes.js";

/**
 * 思考强度（reasoning effort）在两个非 Codex 运行时上的取数方式：
 * - Claude Code：CLI 自己知道合法档位，用一个非法值探针让它把枚举报出来，不需要联网也不需要 key；
 * - Galley：GA 会话层用 `/session.reasoning_effort=<level>` 设置，合法集合由 GA 白名单决定。
 * 画布侧统一用 Codex 的档位名，各运行时再按自己的能力收窄，前端选择器只展示当前模型真正支持的档位。
 */
export type EffortLevel = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
export type EffortOption = { reasoningEffort: EffortLevel; description?: string };

const EFFORT_ORDER: EffortLevel[] = ["minimal", "low", "medium", "high", "xhigh", "max"];

/**
 * GA 侧真正接受的档位：`/session.reasoning_effort` 的合法值只有
 * none / minimal / low / medium / high / xhigh（见 managed-ga 的 mykey_template.py）。
 * `none` 表示关掉思考，画布侧不暴露，避免用户选到「不思考」；
 * `max` 是 Claude CLI 独有的叫法，GA 不认识，传进去会被原样写进 backend 再由上游拒绝。
 */
export const GALLEY_EFFORT_LEVELS: EffortLevel[] = ["minimal", "low", "medium", "high", "xhigh"];

/** Claude CLI 的兜底档位：探针失败（没装 CLI / 输出格式变化）时仍能给出可用选项。 */
const CLAUDE_FALLBACK_LEVELS: EffortLevel[] = ["low", "medium", "high", "xhigh", "max"];

const CLAUDE_PROBE_TTL_MS = 10 * 60 * 1000;
const CLAUDE_PROBE_TIMEOUT_MS = 8000;

let claudeProbeCache: { at: number; levels: EffortLevel[] } | null = null;

export function isEffortLevel(value: unknown): value is EffortLevel {
    return typeof value === "string" && (EFFORT_ORDER as string[]).includes(value);
}

/** Claude CLI 认的档位：探针结果里没有 minimal（那是 GA 的叫法）。 */
export function isClaudeEffortLevel(value: unknown): value is EffortLevel {
    return isEffortLevel(value) && value !== "minimal";
}

export function sortLevels(levels: EffortLevel[]) {
    return EFFORT_ORDER.filter((level) => levels.includes(level));
}

/**
 * 把目标运行时支持的档位收窄到画布侧认识的那套名字（保持强弱顺序）。
 * 收窄后为空说明两边完全不重叠，这时退回候选集合，避免前端拿不到任何选项。
 */
export function narrowEfforts(levels: EffortLevel[], allow: EffortLevel[]): EffortLevel[] {
    const narrowed = sortLevels(Array.from(new Set(levels))).filter((level) => allow.includes(level));
    return narrowed.length ? narrowed : sortLevels(Array.from(new Set(allow)));
}

/** 档位文案：不同运行时的同名牌含义一致，统一在这里给，调用方只覆盖有差异的。 */
const LEVEL_DESCRIPTIONS: Record<EffortLevel, string> = {
    minimal: "最快，几乎不思考",
    low: "少量思考，响应更快",
    medium: "平衡速度与质量",
    high: "更充分思考，更慢",
    xhigh: "接近上限的思考深度",
    max: "最慢，思考最充分",
};

/** 把档位数组转成前端认识的 supportedReasoningEfforts。 */
export function effortOptions(levels: EffortLevel[], descriptions: Partial<Record<EffortLevel, string>> = {}): EffortOption[] {
    const merged = { ...LEVEL_DESCRIPTIONS, ...descriptions };
    return sortLevels(Array.from(new Set(levels))).map((level) => ({ reasoningEffort: level, description: merged[level] }));
}

/** 探针给出的默认档位：首选档不可用时选强度最接近的那档。 */
export function defaultEffort(levels: EffortLevel[], preferred: EffortLevel = "medium"): EffortLevel {
    // 首选档可能是别的运行时的叫法（比如 ultra），先折回画布的中档再比距离。
    const target = isEffortLevel(preferred) ? preferred : "medium";
    if (levels.includes(target)) return target;
    const sorted = sortLevels(levels);
    if (!sorted.length) return "medium";
    const index = EFFORT_ORDER.indexOf(target);
    return sorted.reduce((best, level) => (Math.abs(EFFORT_ORDER.indexOf(level) - index) < Math.abs(EFFORT_ORDER.indexOf(best) - index) ? level : best), sorted[0]);
}

function claudeBin() {
    return process.env.CLAUDE_BIN || resolveCommand("claude") || "claude";
}

/**
 * Claude Code 的合法档位来自 CLI 自身：传一个非法值并只看版本号，
 * CLI 会在 stderr 里回一句 `Valid values: low, medium, high, xhigh, max.`。
 * 结果缓存 10 分钟，避免每次打开选择器都拉起一个进程。
 */
export async function listClaudeEffortLevels(): Promise<EffortLevel[]> {
    if (claudeProbeCache && Date.now() - claudeProbeCache.at < CLAUDE_PROBE_TTL_MS) return claudeProbeCache.levels;
    const levels = await probeClaudeEffortLevels();
    claudeProbeCache = { at: Date.now(), levels };
    return levels;
}

function probeClaudeEffortLevels(): Promise<EffortLevel[]> {
    return new Promise((resolve) => {
        let text = "";
        let child;
        try {
            child = spawn(claudeBin(), ["--effort", "__infinite_canvas_effort_probe__", "--version"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
        } catch {
            resolve(CLAUDE_FALLBACK_LEVELS);
            return;
        }
        const finish = (levels: EffortLevel[]) => {
            clearTimeout(timer);
            resolve(levels);
        };
        const timer = setTimeout(() => {
            try {
                child.kill("SIGTERM");
            } catch {}
            finish(CLAUDE_FALLBACK_LEVELS);
        }, CLAUDE_PROBE_TIMEOUT_MS);
        child.stdout?.on("data", (chunk) => {
            text += String(chunk);
        });
        child.stderr?.on("data", (chunk) => {
            text += String(chunk);
        });
        child.on("error", () => finish(CLAUDE_FALLBACK_LEVELS));
        child.on("close", () => finish(parseClaudeEffortLevels(text) || CLAUDE_FALLBACK_LEVELS));
    });
}

/** 从 CLI 的提示文案里解析合法档位；格式变化时返回 null，交给兜底列表。 */
export function parseClaudeEffortLevels(text: string): EffortLevel[] | null {
    // 常见两种措辞：`Valid values: a, b.` / `Allowed choices are a, b.`
    const match = text.match(/(?:Valid values|Allowed choices are)\s*:?\s*([a-z,\s]+)\./i);
    if (!match) return null;
    const levels = match[1]
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter((item): item is EffortLevel => isClaudeEffortLevel(item));
    return levels.length ? sortLevels(levels) : null;
}
