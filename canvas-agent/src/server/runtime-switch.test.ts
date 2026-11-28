import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { shouldActivateBridgeConversation } from "./runtime-switch.js";

const canvasAgentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("切到 bridge 运行时必须直接激活会话", () => {
    assert.equal(shouldActivateBridgeConversation("galley", "codex", "preparing"), true);
    assert.equal(shouldActivateBridgeConversation("claude", "", "idle"), true);
});

test("同运行时重复连接只在状态卡住时恢复", () => {
    assert.equal(shouldActivateBridgeConversation("galley", "galley", "preparing"), true);
    assert.equal(shouldActivateBridgeConversation("galley", "galley", "idle"), true);
    assert.equal(shouldActivateBridgeConversation("galley", "galley", "failed"), true);
    assert.equal(shouldActivateBridgeConversation("galley", "galley", "ready"), false);
    assert.equal(shouldActivateBridgeConversation("galley", "galley", "running"), false);
});

test("Codex 运行时不走 bridge 激活", () => {
    assert.equal(shouldActivateBridgeConversation("codex", "galley", "preparing"), false);
    assert.equal(shouldActivateBridgeConversation("", "galley", "preparing"), false);
});

/** 起一个隔离端口、隔离配置目录的 Agent 服务。 */
async function startIsolatedAgent() {
    const port = await new Promise<number>((resolve, reject) => {
        const probe = net.createServer();
        probe.once("error", reject);
        probe.listen(0, "127.0.0.1", () => {
            const address = probe.address();
            const chosen = typeof address === "object" && address ? address.port : 0;
            probe.close(() => resolve(chosen));
        });
    });
    const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-agent-bridge-e2e-"));
    const token = "e2e-bridge-token";
    fs.writeFileSync(path.join(configDir, "canvas-agent.json"), JSON.stringify({ url: `http://127.0.0.1:${port}`, token, runtime: "claude" }, null, 2));
    const child = spawn(process.execPath, ["--import", "tsx", path.join(canvasAgentRoot, "src/index.ts")], {
        cwd: canvasAgentRoot,
        env: { ...process.env, CANVAS_AGENT_CONFIG_DIR: configDir, PORT: String(port) },
        stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.resume();
    child.stderr?.resume();
    const base = `http://127.0.0.1:${port}`;
    for (let attempt = 0; attempt < 100; attempt += 1) {
        if (child.exitCode !== null) throw new Error(`Agent 服务启动失败，退出码 ${child.exitCode}`);
        try {
            const response = await fetch(`${base}/health`);
            if (response.ok) return { base, token, child, configDir };
        } catch {
            // 还没起来，继续等。
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
    child.kill("SIGTERM");
    throw new Error("Agent 服务启动超时");
}

test("HTTP 级：切到 Galley 后会话是 ready（回归 0.29.0 卡在 preparing）", async (t) => {
    const agent = await startIsolatedAgent();
    t.after(() => {
        agent.child.kill("SIGTERM");
        fs.rmSync(agent.configDir, { recursive: true, force: true });
    });

    const switchRuntime = await fetch(`${agent.base}/api/agent/runtime?token=${agent.token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ runtime: "galley" }),
    });
    assert.equal(switchRuntime.status, 200);

    const health = await (await fetch(`${agent.base}/health`)).json();
    assert.equal(health.conversation.status, "ready");
    assert.equal(health.conversation.threadId, "galley");

    // 重复连接同一运行时仍然保持可发送状态。
    await fetch(`${agent.base}/api/agent/runtime?token=${agent.token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ runtime: "galley" }),
    });
    const again = await (await fetch(`${agent.base}/health`)).json();
    assert.equal(again.conversation.status, "ready");
});
