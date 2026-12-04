import { buildCanvasToolRequest } from "../canvas/operations.js";
import { normalizeCanvasOpType } from "../canvas/schemas.js";
import type { CanvasSnapshot } from "../canvas/types.js";

/**
 * 0.28.5: 没有 MCP 的运行时（Galley）靠围栏代码块回传画布操作，
 * 而画布实际执行的是 canvasOpSchema 的 8 种原子操作。
 * 之前协议里写的 add_text_nodes / create_generation_flow 属于 MCP 工具名，
 * 直接喂给 canvas_apply_ops 会被 zod 拒掉（画布静默不动）——所以协议按原子操作重写，
 * 同时保留别名归一化，老写法（模型记忆里的工具名）也不会白跑。
 */

/** canvasOpSchema 认的原子操作类型。 */
export const CANONICAL_OP_TYPES = ["add_node", "update_node", "delete_node", "delete_connections", "connect_nodes", "set_viewport", "select_nodes", "run_generation"] as const;

/** 兼容别名：MCP 工具名 → 复用同一套展开逻辑，最终仍是原子操作。 */
const TOOL_ALIASES: Record<string, string> = {
    add_text_node: "canvas_create_text_node",
    add_text_nodes: "canvas_create_text_nodes",
    create_text_node: "canvas_create_text_node",
    create_text_nodes: "canvas_create_text_nodes",
    create_config_node: "canvas_create_config_node",
    create_image_prompt_flow: "canvas_create_image_prompt_flow",
    create_generation_flow: "canvas_create_generation_flow",
    generate_text: "canvas_generate_text",
    generate_image: "canvas_generate_image",
    generate_video: "canvas_generate_video",
    generate_audio: "canvas_generate_audio",
    update_text: "canvas_update_node_text",
    update_node_text: "canvas_update_node_text",
    move_nodes: "canvas_move_nodes",
    resize_node: "canvas_resize_node",
    delete_nodes: "canvas_delete_nodes",
};

/** 注入到无 MCP 运行时的任务说明：只讲画布真正支持的原子操作。 */
export const CANVAS_OPS_PROTOCOL = [
    "",
    "## 画布操作输出协议（重要）",
    "你没有 MCP 工具，读取画布信息请看本轮任务里附带的画布快照；需要修改画布时，在回答末尾追加一个 ```canvas-ops 代码块（JSON 数组），画布会按数组顺序执行。",
    "每个元素必须是下面 8 种原子操作之一（字段写错会被整批拒绝，画布不会变动）：",
    '- {"type":"add_node","nodeType":"text|image|config|video|audio","id":"可选","title":"可选","position":{"x":0,"y":0},"width":320,"height":240,"metadata":{"content":"文本节点正文","prompt":"提示词","generationMode":"image"}}',
    '- {"type":"update_node","id":"节点id","patch":{"title":"新标题","position":{"x":0,"y":0}},"metadata":{"content":"新的文本"}}',
    '- {"type":"delete_node","id":"节点id"}（批量用 "ids":["a","b"]）',
    '- {"type":"delete_connections","id":"连线id"}（批量用 "ids":[...]，全部用 "all":true）',
    '- {"type":"connect_nodes","fromNodeId":"上游id","toNodeId":"下游id"}',
    '- {"type":"set_viewport","viewport":{"x":0,"y":0,"k":1}}',
    '- {"type":"select_nodes","ids":["节点id"]}',
    '- {"type":"run_generation","nodeId":"配置节点id","mode":"text|image|video|audio","prompt":"可选，覆盖节点提示词"}',
    "说明：",
    "1. nodeId 只能来自本轮附带的画布快照；快照里没有的 id 不要凭记忆编。",
    "2. 想「新建配置节点并立即生成」就按顺序给 add_node(nodeType=config) + run_generation，画布会先建节点再跑该节点。",
    "3. 生成完成后画布会自己更新节点状态，你不需要再输出 run_generation 的结果。",
    "4. 不需要改动画布时不要输出该代码块。",
].join("\n");

/**
 * 0.28.6: 桥接运行时（Galley / Claude）没有 MCP，只能靠文本传递工具调用。
 * 但 canvas-agent 侧已经具备完整工具执行能力（session.callTool 覆盖全部工具名），
 * 所以这里改成「工具回环」协议：模型在回答里写工具块 → bridge 立即执行 →
 * 结果连同最新画布快照回灌下一轮，语义上等价于 Codex 的 MCP 往返调用。
 */
export const CANVAS_TOOL_PROTOCOL = [
    "",
    "## 画布工具调用协议（重要）",
    "你无法直接调用 MCP，但可以像调用工具一样操作画布：在回答里写一个 ```canvas-tool 代码块，内容是 JSON 数组，每项 {\"name\":\"工具名\",\"input\":{...}}；Canvas Agent 会立刻执行，并把结果与最新的画布快照作为下一条消息回给你，你可以据此继续。",
    "可用工具（与 Codex 完全相同的名字与参数）：",
    "- canvas_get_state {}：读当前画布的节点/连线/选区/视口（快照可能过期，需要准确 id 或确认结果时先调它）。",
    "- canvas_get_selection {}：读选区；canvas_export_snapshot {}：导出完整快照。",
    "- canvas_create_text_node {text,title?,x?,y?} / canvas_create_text_nodes {items:[{text,title?}],x?,y?,gap?,direction?}：建文本节点。",
    "- canvas_create_generation_flow {prompt,mode?:text|image|video|audio,referenceNodeIds?,autoRun?,...生成参数}：一步建「提示词文本 + 配置节点 + 连线」。",
    "- canvas_generate_text / canvas_generate_image / canvas_generate_video / canvas_generate_audio {prompt,referenceNodeIds?,...生成参数}：建流程并立即触发。",
    "- canvas_create_config_node {prompt?,mode?,autoRun?,...}：只建配置节点；canvas_run_generation {nodeId,mode?,prompt?}：跑某配置节点。",
    "- canvas_create_attachment_nodes {attachmentIds:[...],x?,y?,gap?,direction?}：把本轮用户上传的图片落成图片节点，返回节点 id（可作参考图）。",
    "- canvas_update_node {id,patch?,metadata?} / canvas_update_node_text {id,text,title?} / canvas_move_nodes {items:[{id,x?,y?,dx?,dy?}]} / canvas_resize_node {id,width,height} / canvas_delete_nodes {ids:[...]}。",
    "- canvas_connect_nodes {connections:[{fromNodeId,toNodeId}]} / canvas_select_nodes {ids:[...]} / canvas_set_viewport {viewport:{x,y,k}}。",
    "- canvas_apply_ops {ops:[...]}：批量原子操作（add_node/update_node/delete_node/delete_connections/connect_nodes/set_viewport/select_nodes/run_generation）。",
    "- canvas_list_projects {keyword?,page?,pageSize?}：列画布；site_navigate {path}：跳转页面。",
    "- generation_get_status {scope?,taskId?,nodeIds?,limit?}：查询生成进度；prompts_search / assets_list / assets_add：提示词库与素材库。",
    "规则：",
    "1. 工具块只写 JSON，不要写注释；一次可多项，按数组顺序执行。",
    "2. 需要精确实时状态（例如确认节点 id、看生成是否完成）就调 canvas_get_state / generation_get_status，不要凭记忆编 id。",
    "3. 生成是异步的：调用后只能说「已提交生成」，不要说「已生成」。",
    "4. 全部完成后直接给出最终回答，不要再输出工具块；每轮最多回灌有限次数。",
    "5. 不需要工具时，用普通文字回答即可（也兼容一次性 ```canvas-ops 批量操作块，但没有执行结果回传）。",
    "示例——用户说「在画布上加一个写 hello 的文本节点」时，你的回答应该是：",
    "```canvas-tool",
    '[{"name":"canvas_create_text_node","input":{"text":"hello","title":"hello","x":400,"y":0}}]',
    "```",
].join("\n");

export type CanvasToolCall = { name: string; input: Record<string, unknown> };

/** 从回答里拆出 ```canvas-tool 代码块（支持单项、数组、{tool,args} 写法）。 */
export function extractCanvasToolCalls(text: string): { clean: string; calls: CanvasToolCall[] } {
    const calls: CanvasToolCall[] = [];
    const clean = text.replace(/```(?:json\s*)?canvas[-_]tool\s*([\s\S]*?)```/g, (_match, body: string) => {
        let parsed: unknown;
        try {
            parsed = JSON.parse(body.trim());
        } catch {
            return _match;
        }
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
            if (!item || typeof item !== "object") continue;
            const record = item as Record<string, unknown>;
            const name = String(record.name || record.tool || "").trim();
            if (!name) continue;
            const input = record.input ?? record.args ?? record.arguments ?? {};
            calls.push({ name, input: input && typeof input === "object" ? input as Record<string, unknown> : {} });
        }
        return "";
    });
    return { clean: clean.replace(/<next-suggestion>[\s\S]*?<\/next-suggestion>/gi, "").trim(), calls };
}

/** 别名输入是否为已知的工具名。 */
function aliasToolName(type: string) {
    return TOOL_ALIASES[type];
}

/**
 * 把模型给的操作数组归一化成 canvasOpSchema 认识的原子操作。
 * - 已经是原子操作 → 原样保留；
 * - 是 MCP 工具名（含旧协议里写的 add_text_nodes 等）→ 走 buildCanvasToolRequest 展开；
 * - 未知类型 → 抛错，由调用方回给用户/Agent，避免「什么都没发生」。
 */
export function normalizeCanvasOps(items: unknown[], state: CanvasSnapshot | null = null): unknown[] {
    const ops: unknown[] = [];
    for (const item of Array.isArray(items) ? items : []) {
        if (!item || typeof item !== "object") continue;
        const record = item as Record<string, unknown>;
        const type = String(record.type || "");
        if ((CANONICAL_OP_TYPES as readonly string[]).includes(type)) {
            ops.push(record);
            continue;
        }
        // 模型常见写法差异（addNode / ADD_NODE / add-node / addnode）先归一到规范类型，
        // 避免仅仅因为大小写或分隔符不同就整批被拒。
        const normalizedType = normalizeCanvasOpType(type);
        if (typeof normalizedType === "string" && (CANONICAL_OP_TYPES as readonly string[]).includes(normalizedType)) {
            ops.push({ ...record, type: normalizedType });
            continue;
        }
        const tool = aliasToolName(type);
        if (!tool) {
            throw new Error(`未知画布操作类型「${type || "(空)"}」，可用：${CANONICAL_OP_TYPES.join(" / ")}`);
        }
        const { type: _ignored, ...input } = record;
        const request = buildCanvasToolRequest(tool as Parameters<typeof buildCanvasToolRequest>[0], input, state);
        const expanded = (request.input as { ops?: unknown[] }).ops;
        if (Array.isArray(expanded)) ops.push(...expanded);
    }
    return ops;
}

/** 画布快照压缩成给 Agent 看的文本：限制节点数量与总长度，避免撑爆上下文。 */
export function canvasStateSection(state: CanvasSnapshot | null) {
    if (!state) {
        return ["", "## 当前画布", "当前没有已连接画布（用户还没打开画布页面）。只能回答，不要输出 canvas-ops 代码块。"].join("\n");
    }
    const nodes = (state.nodes || []).slice(0, 80);
    const connections = (state.connections || []).slice(0, 120);
    const lines = nodes.map((node) => {
        const prompt = typeof node.metadata?.prompt === "string" ? node.metadata.prompt : "";
        const content = typeof node.metadata?.content === "string" ? node.metadata.content : "";
        const status = typeof node.metadata?.status === "string" ? node.metadata.status : "";
        const mode = typeof node.metadata?.generationMode === "string" ? node.metadata.generationMode : "";
        const summary = (prompt || content).replace(/\s+/g, " ").slice(0, 120);
        return `- ${node.id} | ${node.type}${mode ? `/${mode}` : ""} | ${node.title || "(无标题)"} | ${Math.round(node.position.x)},${Math.round(node.position.y)} ${Math.round(node.width)}x${Math.round(node.height)}${status ? ` | ${status}` : ""}${summary ? ` | ${summary}` : ""}`;
    });
    const body = [
        "",
        "## 当前画布",
        `画布：${state.title || "未命名"}${state.projectId ? `（${state.projectId}）` : ""}；节点 ${state.nodes?.length || 0} 个，连线 ${state.connections?.length || 0} 条。`,
        nodes.length ? "节点清单（id | 类型 | 标题 | 位置 尺寸 | 状态 | 提示词/正文摘要）：" : "画布上还没有节点。",
        ...lines,
        nodes.length < (state.nodes?.length || 0) ? `（其余 ${(state.nodes?.length || 0) - nodes.length} 个节点已省略）` : "",
        connections.length ? `连线：${connections.map((connection) => `${connection.fromNodeId}→${connection.toNodeId}`).join("，")}` : "",
        "以上是本轮开始前的快照；要改画布就按协议输出 canvas-ops，nodeId 只能取自清单里的 id。",
    ].filter(Boolean);
    return body.join("\n");
}
