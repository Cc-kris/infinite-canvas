# 07｜局部重绘 `AREA_REPAIR`

> 用蒙版和提示词重绘局部

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/smart-edit/area-repair` |
| 分类 | 智能修图（`smart-edit`） |
| 布局族 | `mask` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/mask.tsx` |
| 字段数 | 6 |

## 1. 功能介绍

**一句话**：用蒙版和提示词重绘局部。

**使用场景**：画面局部有瑕疵（褶皱、污点、多余物体），需要只改那一块，其余像素严格不动。

**交互定位**：画笔/橡皮/羽化；原图与结果并排；可撤销蒙版笔画

**主操作路径**（取自 page-spec §4）：

1. 上传
1. 涂抹重绘区
1. 调笔刷/反选/扩边
1. 输入重绘描述
1. 生成
1. 对比并局部重试

**输入**：`autoExpand`, `imageName`, `imageUrl`, `maskUrl`, `outputNum`, `prompt`

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 蒙版画布工具栏
2. 图片上传
3. 重绘描述
4. 数量
5. 结果

**布局骨架**：蒙版工作区：左任务参数、中央画笔画布、右前后对比

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`MaskEditor`

**响应式**：≤1199px 编辑器置上、参数在下；≤767px 画布适配屏宽，工具条横滑，涂抹需触控笔/手指。

**本工具布局要点**：

- 左侧为画笔/橡皮/套索工具、笔刷大小与提示词输入；中间画布涂抹生成蒙版；右侧为结果对比。
- 蒙版覆盖率实时显示，空蒙版时生成按钮禁用并给出原因。

**控件清单**（来自原站实测）：

- 画笔大小（像素）、自动扩大选择区域、反选、撤销、重做、重置
- 重绘描述必填0/600
- 输出1–4

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`MaskCanvas + BrushToolbar + UndoRedoController`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

涂抹生成 maskUrl，反选只反转蒙版；自动扩边改变最终 mask 范围；撤销/重做只影响笔画；图片替换清空蒙版；描述为空或蒙版为空禁用提交。

**草稿与任务绑定**：

- 专用组件：`MaskCanvas + BrushToolbar + UndoRedoController`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AREA_REPAIR`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 蒙版必填：maskUrl 与 imageUrl 一起进入 fields 与指纹；空蒙版直接拦截，不发请求。
- autoExpand 控制蒙版边缘外扩像素，避免硬边接缝；修改笔刷不影响已完成结果。
- 提示词描述“该区域要变成什么”，不描述整张图。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `参考图 1 是原图；参考图 2 是蒙版（白色 = 需要重绘的区域，黑色 = 必须保持原样）。`
- `蒙版导出为空，请重试或换浏览器`
- `当前画布不支持导出 PNG`
- `蒙版为空，请先在图片上涂抹需要重绘的区域`
- `当前环境没有 Canvas，无法导出蒙版；请在浏览器中打开本工具`

**字段契约**（6 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `autoExpand` | Switch/Slider；布尔开关或目录数值，不从名称猜范围 |
| `imageName` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `maskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |

## 4. 提示词

**事实**：`AREA_REPAIR` 源码中共 11 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 局部重绘提示词模板：区域内容描述 + 与周围环境的衔接要求（光照、材质、纹理走向一致）+ 禁止改变区域外内容。
- 重绘区域若为纯色/背景，则要求无纹理新增；若为复杂材质，则给出材质名与粗糙度线索。
- 避免使用“修复”“去掉”这类无信息量动词，直接写目标状态（例如“干净的米白色墙面”）。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`area-repair.ts:38` · `AREA_REPAIR_PROMPT_MAX()`</sub>

```ts
export const AREA_REPAIR_PROMPT_MAX = 600;
export const AREA_REPAIR_OUTPUT_OPTIONS = [1, 2, 3, 4] as const;
export const AREA_REPAIR_DEFAULT_OUTPUT = 2;
/** 覆盖率采样网格（只看比例，不用它导出蒙版字节）。 */
export const MASK_COVERAGE_GRID = 128;

export type MaskTool = "brush" | "eraser";

/** 归一化坐标（0–1），与图片实际像素解耦，缩放窗口不丢笔画。 */
export type MaskPoint = { x: number; y: number }
```

<sub>`area-repair.ts:457` · `prompt()`</sub>

```ts
const prompt = typeof values.prompt === "string" ? values.prompt.slice(0, AREA_REPAIR_PROMPT_MAX) : "";
    return { state, prompt, outputNum: normalizeOutputNum(values.outputNum) }
```

**关键模板（代码原文）**：

<sub>`area-repair.ts:37` · `composeAreaRepairPrompt`</sub>

```text
蒙版已按 ${MASK_AUTO_EXPAND_PX} 像素外扩，用于过渡新旧内容的接缝；外扩部分仍须贴合原图上下文。
```

<sub>`area-repair.ts:39` · `composeAreaRepairPrompt`</sub>

```text
这是同一输入的第 ${input.index}/${input.total} 张变体，请保持同一主体与场景。
```

<sub>`area-repair.ts:38` · `composeAreaRepairPrompt`</sub>

```text
本次对蒙版执行过反选，白色区域即最终待重绘区域。
```

<sub>`area-repair.ts:37` · `composeAreaRepairPrompt`</sub>

```text
蒙版未外扩，严格按白色边界重绘。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `任务状态未知，只能查询或人工确认` — `area-repair.ts:365`
- `蒙版没有作为第二张参考图提交` — `area-repair.ts:312`
- `上游返回成功但没有图片结果` — `area-repair.ts:343`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references = [原图, 蒙版 PNG]；蒙版由画布导出（renderMaskPng），不依赖服务端抠图。
- 单结果工具行为：一次提交一张，失败保留蒙版与原图供重试。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/mask.tsx` | `MaskWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/area-repair.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/area-repair.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/07-area-repair.md` | 原站实测布局/控件/验收 |

## 7. 验收与风险

**验收要点**：

1. 空态：未满足必填时不发请求，按钮禁用并给出具体原因（不是通用“请完善信息”）。
2. 正链：按主操作路径走通一次真实任务，结果与输入快照可对应。
3. 失败态：构造一次 provider 失败，确认保留全部输入与工作数据且可原快照重试。
4. 批量：部分失败只重试失败单元，成功单元不重复生成。

**页面级验收（page-spec §8）**：

1. 首屏能看到并操作本页独有区域与控件，不是通用任务卡片；上述全部主流程可实际走通。
2. 逐项验证第 3 节联动；源图替换、Tab 切换、数量/语言/比例变化不会串改无关状态。
3. 上传失败、生成失败、部分失败、刷新恢复均按第 5 节执行；结果与提交快照一致。
4. 1920/1440/1024/768/390px 下无关键控件消失；深色模式、键盘操作和移动端主要流程可用。

**风险与坑**：

- 蒙版过大时等价于重绘整图，容易出现风格漂移；建议 UI 提示“蒙版占比过高”。
- 模型可能改变区域外的像素，验收需做区域外像素一致性检查。

**相关测试**：`web/src/features/tools/adapters/area-repair.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 画笔
- 大小：
- 像素
- 自动扩大选择区域：
- 反选
- 撤销
- 重做
- 重置
- 局部重绘
- 上传图片，涂抹需要改变的区域并输入想要改变的内容，
- 即可重新对该区域进行绘制
- 从本地上传
- 从作品库选择
- 从商品库选择
- 重绘描述*
- 0 / 600
- 生成张数
- 1
- 2
- 3

