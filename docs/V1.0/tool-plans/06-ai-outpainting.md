# 06｜智能扩图 `AI_OUTPAINTING`

> 调整画布比例并补全画面

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ecommerce-suite/ai-outpainting` |
| 分类 | 电商套图（`ecommerce-suite`） |
| 布局族 | `outpaint` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/outpaint.tsx` |
| 字段数 | 19 |

## 1. 功能介绍

**一句话**：调整画布比例并补全画面。

**使用场景**：主图比例不符合平台要求（如 1:1 要改成 3:4），需要向外补全画面而不是裁掉主体。

**交互定位**：拖拽扩图边界；原图锁定；比例、尺寸与蒙版同步

**主操作路径**（取自 page-spec §4）：

1. 上传
1. 选择目标比例/尺寸
1. 拖动原图定位
1. 输入扩展内容
1. 生成
1. 查看多结果并保存/送画布

**输入**：`config`, `editFlag`, `height`, `imageConfig`, `imageExpandUrl`, `imageName`, `imageUrl`, `maskUrl`, `originImageUrl`, `outputNum` 等

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 图片上传
2. 画布/比例扩展
3. 扩展预览
4. 生成数量
5. 结果网格

**布局骨架**：扩图画布：左比例/尺寸、中央可拖拽边界画布、底部结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`MaskEditor`、`SizeRatioControl`

**响应式**：≤1199px 坐标编辑器全宽；≤767px 画布/属性分 Tab，保留撤销与精确数值输入。

**本工具布局要点**：

- 左侧为画布比例、扩展方向与尺寸设置（sizeSetType/Width/Height）；中间为可拖拽的画布与原图定位框。
- 画布上直接拖原图决定扩展区域，偏移量实时反映到 config.offsetX/Y。

**控件清单**（来自原站实测）：

- 默认尺寸与自定义比例/宽高
- 支持基于原图、扩展图、蒙版与 stageConfig 的画布编辑
- 输出1–4张
- 提示词用于扩展区域内容

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`OutpaintCanvas + AspectRatioControl + TransformHistory`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

改比例只调整外扩画布，不拉伸原图；拖动原图改变保留区域并更新 mask；恢复默认尺寸需清掉扩展变换；生成前必须确认扩展方向和最终尺寸。

**草稿与任务绑定**：

- 专用组件：`OutpaintCanvas + AspectRatioControl + TransformHistory`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AI_OUTPAINTING`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- config（画布宽高 + 原图偏移）序列化为扩图几何，交给 desktop 构造同画布原生蒙版；缺失则退化为普通参考图提交。
- 改比例/偏移即 dirty；已生成结果不随画布变化而自动适配，必须重新生成。
- outputNum 支持多个候选，便于挑选补全质量最好的一张。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先上传要扩展的原图`

**字段契约**（19 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `config` | — |
| `editFlag` | — |
| `height` | — |
| `imageConfig` | — |
| `imageExpandUrl` | — |
| `imageName` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `maskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `originImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `ratio` | RatioCards/Select；仅 provider 返回比例 |
| `sizeSetHeight` | — |
| `sizeSetName` | — |
| `sizeSetType` | — |
| `sizeSetValue` | — |
| … | 其余 3 个字段见 `tool_specs.json` |

## 4. 提示词

**事实**：`AI_OUTPAINTING` 源码中共 19 条字符串级提示词/指令，去噪后下表保留 6 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 扩图提示词只描述“新增区域应延续什么”（背景延续、地面延伸、光向一致），不重新描述主体。
- 显式禁止在扩展区新增主体、文字与水印，避免模型在留白处“自由发挥”。
- 接缝处要求：光照方向与色温与原图一致，纹理密度渐变过渡，不出现明显拼接线。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ai-outpainting.ts:26` · `OUTPAINT_MAX_PROMPT()`</sub>

```ts
export const OUTPAINT_MAX_PROMPT = 4000;
export const OUTPAINT_MIN_OUTPUT = 1;
export const OUTPAINT_MAX_OUTPUT = 4;

/** 提示词留空时随请求提交的中性续画描述（原站允许不填，几何信息仍完整）。 */
export const OUTPAINT_EMPTY_PROMPT_FALLBACK = "自然延续原图的场景与质感，接缝处无缝过渡，不新增文字或水印";
export const OUTPAINT_DEFAULT_OUTPUT = 4;

/** 蒙版目前只作为第 2 张参考图随请求提交（gateway 无独立 mask 通道），上游不保证保留区像素。 */
export const OUTPAINT_MASK_CHANNEL_NOTICE =
    "蒙版以参考图形式提交，上游不保证原图保留区像素不变；结果以上游返回为准，请自行核对。";

/** 画布边限制：与共享资产校验（384–4096）兼容，同时留出 8px 对齐余量。 */
export const OUTPAINT_MIN_SIDE = 256;
export const OUTPAINT_MAX_SIDE = 4096;
export const OUTPAINT_SIDE_ALIGN = 8;
export const OUTPAINT_MAX_BYTES = 10 * 1024 * 1024;

/** 少于该像素不认为「有外扩」，避免生成一张和原图一样的结果。 */
export const OUTPAINT_MIN_EXPANSION = 8;

/** 拖动原图时至少保留在画布内的比例（防止把原图拖丢后 mask 为空）。 */
export const OUTPAINT_MIN_VISIBLE_RATIO = 0.25;

/** 页面上快速跳转的默认长边。 */
export const OUTPAINT_DEFAULT_LONG_SIDE = 1024;

export type OutpaintRatioKey =
    | "original"
    | "1:1"
    | "4:3"
    | "3:4"
    | "16:9"
    | "9:16"
    | "3:2"
    | "2:3"
    | "21:9"
    | "custom";

export interface OutpaintRatioOption {
    key: OutpaintRatioKey;
    label: string;
    /** `null` 表示比例由原图或宽高输入决定。 */
    value: number | null;
}
```

<sub>`ai-outpainting.ts:31` · `OUTPAINT_EMPTY_PROMPT_FALLBACK()`</sub>

```ts
export const OUTPAINT_EMPTY_PROMPT_FALLBACK = "自然延续原图的场景与质感，接缝处无缝过渡，不新增文字或水印";
export const OUTPAINT_DEFAULT_OUTPUT = 4;

/** 蒙版目前只作为第 2 张参考图随请求提交（gateway 无独立 mask 通道），上游不保证保留区像素。 */
export const OUTPAINT_MASK_CHANNEL_NOTICE =
    "蒙版以参考图形式提交，上游不保证原图保留区像素不变；结果以上游返回为准，请自行核对。";

/** 画布边限制：与共享资产校验（384–4096）兼容，同时留出 8px 对齐余量。 */
export const OUTPAINT_MIN_SIDE = 256;
export const OUTPAINT_MAX_SIDE = 4096;
export const OUTPAINT_SIDE_ALIGN = 8;
export const OUTPAINT_MAX_BYTES = 10 * 1024 * 1024;

/** 少于该像素不认为「有外扩」，避免生成一张和原图一样的结果。 */
export const OUTPAINT_MIN_EXPANSION = 8;

/** 拖动原图时至少保留在画布内的比例（防止把原图拖丢后 mask 为空）。 */
export const OUTPAINT_MIN_VISIBLE_RATIO = 0.25;

/** 页面上快速跳转的默认长边。 */
export const OUTPAINT_DEFAULT_LONG_SIDE = 1024;

export type OutpaintRatioKey =
    | "original"
    | "1:1"
    | "4:3"
    | "3:4"
    | "16:9"
    | "9:16"
    | "3:2"
    | "2:3"
    | "21:9"
    | "custom";

export interface OutpaintRatioOption {
    key: OutpaintRatioKey;
    label: string;
    /** `null` 表示比例由原图或宽高输入决定。 */
    value: number | null;
}
```

**关键模板（代码原文）**：

<sub>`ai-outpainting.ts:719` · `composeOutpaintPrompt`</sub>

```text
原图 ${values.sourceWidth}×${values.sourceHeight} 位于画布 (${values.offsetX}, ${values.offsetY})，
```

<sub>`ai-outpainting.ts:717` · `composeOutpaintPrompt`</sub>

```text
把这张图片向外扩展到 ${values.width}×${values.height}（${ratioLabel(values)}），保持原图内容不变。
```

<sub>`ai-outpainting.ts:36` · `（模块顶层）`</sub>

```text
蒙版以参考图形式提交，上游不保证原图保留区像素不变；结果以上游返回为准，请自行核对。
```

<sub>`ai-outpainting.ts:720` · `composeOutpaintPrompt`</sub>

```text
: "（已移出画布）"} 请尽量保持不变：不拉伸、不裁切、不改颜色。
```

<sub>`ai-outpainting.ts:31` · `（模块顶层）`</sub>

```text
自然延续原图的场景与质感，接缝处无缝过渡，不新增文字或水印
```

<sub>`ai-outpainting.ts:722` · `composeOutpaintPrompt`</sub>

```text
画布当前没有新增区域，请只做无缝补全。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `上游返回成功但没有图片结果` — `ai-outpainting.ts:337`
- `无外扩（原图已覆盖画布）` — `ai-outpainting.ts:528`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务且带 outpaint 几何：desktop 侧按画布生成蒙版，等价于“只在蒙版区域补全”。
- 返回结果尺寸必须等于画布尺寸，不等则判失败。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/outpaint.tsx` | `OutpaintWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ai-outpainting.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/ai-outpainting.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/06-ai-outpainting.md` | 原站实测布局/控件/验收 |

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

- 大面积扩展（>50% 画布）时内容合理性下降，应限制单次扩展比例。
- 产品边缘跨接缝时最易出现重影，需要在提示词中强调边缘延续。

**相关测试**：`web/src/features/tools/adapters/ai-outpainting.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 智能扩图
- 一键无缝扩展，打破视觉边界，释放每一张照片的无限可能~
- 从本地上传
- 从作品库选择
- 默认尺寸
- 生成：
- 4张
- 立即生成
- 生成结果
- 优秀案例
- 历史记录
- 暂无生成结果图
- 快在左侧操作智能扩图吧~

