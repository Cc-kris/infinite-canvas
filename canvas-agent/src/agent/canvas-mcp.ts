import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Canvas Agent 以 MCP 模式启动自身所需的命令、参数与环境变量。 */
export type CanvasMcpCommand = { command: string; args: string[]; env: Record<string, string> };

/**
 * 生成「唤起本进程同一份 canvas-agent 的 MCP 服务」的启动命令。
 *
 * 桌面端会把整个 canvas-agent 打成单文件分发，入口名不再是 index.js，
 * 由主进程通过 CANVAS_AGENT_ENTRY 明确告知；源码运行（tsx）时入口是 index.ts，
 * 需要借 node_modules 里的 tsx 启动。
 */
export function canvasAgentMcpCommand(): CanvasMcpCommand {
    // 入口优先级：显式环境变量 > 当前进程 argv 里的入口 > 相对本模块推断（编译产物 index.js / 源码 index.ts）。
    const candidates = [
        process.env.CANVAS_AGENT_ENTRY || "",
        process.argv.find((arg) => /index\.(t|j)s$/.test(arg)) || "",
        fileURLToPath(new URL("../index.js", import.meta.url)),
        fileURLToPath(new URL("../index.ts", import.meta.url)),
    ].filter(Boolean);
    const entry = path.resolve(candidates.find((item) => fs.existsSync(item)) || candidates[0]);
    const tsx = path.join(path.dirname(entry), "..", "node_modules", "tsx", "dist", "cli.mjs");
    // 打包版 command 就是应用自己的可执行文件（Electron）。被拉起来时必须带
    // ELECTRON_RUN_AS_NODE=1，否则启动的是 GUI 进程而不是 MCP 服务，握手会立刻断开。
    const env: Record<string, string> = { ELECTRON_RUN_AS_NODE: "1", CANVAS_AGENT_ENTRY: entry };
    // 多实例/自动化跑在自定义配置目录时，MCP 子进程必须读同一份配置，否则端口和 token 对不上。
    if (process.env.CANVAS_AGENT_CONFIG_DIR) env.CANVAS_AGENT_CONFIG_DIR = process.env.CANVAS_AGENT_CONFIG_DIR;
    return entry.endsWith(".ts")
        ? { command: process.execPath, args: [tsx, entry, "mcp"], env }
        : { command: process.execPath, args: [entry, "mcp"], env };
}
