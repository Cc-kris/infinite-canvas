import assert from "node:assert/strict";
import { test } from "node:test";

import { canvasOpSchema } from "../canvas/schemas.js";
import type { CanvasSnapshot } from "../canvas/types.js";
import { canvasStateSection, normalizeCanvasOps } from "./ops-protocol.js";

const snapshot = {
    projectId: "p1",
    title: "演示画布",
    nodes: [{ id: "node-1", type: "text", title: "A", position: { x: 0, y: 0 }, width: 320, height: 240, metadata: { content: "hello" } }],
    connections: [],
} as CanvasSnapshot;

function assertAllValid(ops: unknown[]) {
    for (const op of ops) canvasOpSchema.parse(op);
}

test("canonical canvas ops pass through untouched", () => {
    const ops = [{ type: "select_nodes", ids: ["node-1"] }];
    assert.deepEqual(normalizeCanvasOps(ops), ops);
});

test("legacy MCP alias add_text_nodes expands into schema-valid atomic ops", () => {
    const ops = normalizeCanvasOps([{ type: "add_text_nodes", items: [{ text: "hi" }] }], snapshot);
    assert.ok(ops.length >= 1);
    assertAllValid(ops);
    assert.equal((ops[0] as { type: string }).type, "add_node");
});

test("alias create_generation_flow expands into schema-valid atomic ops", () => {
    const ops = normalizeCanvasOps([{ type: "create_generation_flow", prompt: "a cat", mode: "image" }], snapshot);
    assertAllValid(ops);
    assert.ok(ops.some((op) => (op as { type: string }).type === "add_node"));
});

test("unknown op type throws so the agent learns it instead of failing silently", () => {
    assert.throws(() => normalizeCanvasOps([{ type: "teleport_canvas" }], snapshot), /未知画布操作类型/);
});

test("canvas state section tells the agent when no canvas is connected", () => {
    assert.match(canvasStateSection(null), /没有已连接画布/);
    assert.match(canvasStateSection(snapshot), /node-1/);
});
