# 11｜商品精修 `PRODUCT_REFINE`

> 提升商品质感并控制背景处理

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/smart-edit/product-refine` |
| 分类 | 智能修图（`smart-edit`） |
| 布局族 | `enhance` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/enhance.tsx` |
| 字段数 | 8 |

## 1. 功能介绍

**一句话**：提升商品质感并控制背景处理。

**使用场景**：白底商品图质感平庸（发灰、平淡、边缘毛糙），要精修成可直接上主图的高质感图。

**交互定位**：精修强度、去背景、比例与色彩配置集中显示

**主操作路径**（取自 page-spec §4）：

1. 上传
1. 选整图或去背景
1. 核对自动放大规则
1. 精修
1. 前后对比
1. 下载

**输入**：`color`, `imageOutputLength`, `imageSegUrl`, `imageUrl`, `imgTransform`, `isRmBg`, `ratio`, `realImageUrl`

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 精修案例对比
2. 商品上传
3. 精修模式
4. 自动尺寸规则
5. 结果

**布局骨架**：增强工作区：左参数、中央放大对比、右下输出信息卡

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`SizeRatioControl`

**响应式**：≤1199px 表单在上、结果在下；≤767px 结果双列或单列，下载操作不溢出。

**本工具布局要点**：

- 左侧为精修强度、背景处理（保留/纯白/去背）、比例与输出长度；右侧为前后对比与细节放大镜。
- isRmBg 打开时显示“将输出透明背景 PNG”的明确提示。

**控件清单**（来自原站实测）：

- 整图精修/去背景精修
- 20M内
- 原图≤512放大4倍、513–1024放大2倍、>1024保持原尺寸
- 目标是轮廓、光泽、材质与颜色

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`EnhanceModeRadio + OutputSizeCalculator + BeforeAfterCompare`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

切去背景精修额外产生透明/分段结果并改变输出规则；上传后显示预计输出尺寸；替换图片清掉旧精修结果；失败可保留模式重试。

**草稿与任务绑定**：

- 专用组件：`EnhanceModeRadio + OutputSizeCalculator + BeforeAfterCompare`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:PRODUCT_REFINE`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 精修与去背是两个独立开关：imgTransform 控制质感增强，isRmBg 控制背景处理，可分别开启。
- imageSegUrl 用于去背路径，缺分割图时提示先抠图而不是硬做。
- 结果比例与输出长度（imageOutputLength）参与指纹。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先上传待精修的商品图。`
- `当前网关不支持按任务重试。`

**字段契约**（8 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `color` | ColorPicker+hex 文本；#RRGGBB/#RRGGBBAA |
| `imageOutputLength` | — |
| `imageSegUrl` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `imgTransform` | — |
| `isRmBg` | — |
| `ratio` | RatioCards/Select；仅 provider 返回比例 |
| `realImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |

## 4. 提示词

**事实**：`PRODUCT_REFINE` 源码中共 25 条字符串级提示词/指令，去噪后下表保留 7 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 精修提示词三段式：① 保持商品本体不变（形状、颜色、logo、文字）② 提升质感（材质纹理、边缘锐度、高光结构）③ 背景策略（纯白/保留/透明）。
- 禁止“美化”式改写：不加装饰、不改款式、不调整构图。
- 边缘处理单独说明：去除毛边与白边，保留真实轮廓细节。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`product-refine.ts:289` · `buildProductRefinePrompt()`</sub>

```ts
export function buildProductRefinePrompt(values: ProductRefineValues, output: ProductRefineOutput): string {
    const mode = productRefineMode(values.mode);
    const strength = productRefineStrength(values.strength);
    const size = output.width > 0 ? `${output.width}×${output.height}` : "与原图一致";
    const lines = [
        `对给定商品图做精修：输出尺寸 ${size}（自动规则 ${output.ruleLabel}，比例 ${output.ratio}）。`,
        "只改善商品的轮廓、光泽、材质与颜色：保持商品结构、造型、纹理走向、Logo 与文字内容完全不变，不新增或删除部件。",
        `精修模式：${mode.label}。${mode.hint}`,
    ];
    if (mode.isRmBg) {
        lines.push("背景处理：移除背景，主体边缘保持干净、无残留杂边与灰边，输出透明底。");
    } else {
        lines.push("背景处理：保留原始背景与场景，不替换、不改色、不虚化。");
    }
    lines.push(`精修强度：${strength.instruction}`);
    if (values.colorEnabled && values.color.trim()) {
        lines.push(`颜色校正：把商品主色向 ${normalizeHexColor(values.color) || values.color.trim()} 校正，仅调整偏色与白平衡，不改变材质与明暗结构。`);
    } else {
        lines.push("颜色校正：关闭，仅做自然还原，不主动改变色相。");
    }
    return lines.join("\n");
}
```

**关键模板（代码原文）**：

<sub>`product-refine.ts:305` · `buildProductRefinePrompt`</sub>

```text
颜色校正：把商品主色向 ${normalizeHexColor(values.color) || values.color.trim()} 校正，仅调整偏色与白平衡，不改变材质与明暗结构。
```

<sub>`product-refine.ts:294` · `buildProductRefinePrompt`</sub>

```text
对给定商品图做精修：输出尺寸 ${size}（自动规则 ${output.ruleLabel}，比例 ${output.ratio}）。
```

<sub>`product-refine.ts:295` · `buildProductRefinePrompt`</sub>

```text
只改善商品的轮廓、光泽、材质与颜色：保持商品结构、造型、纹理走向、Logo 与文字内容完全不变，不新增或删除部件。
```

<sub>`product-refine.ts:299` · `buildProductRefinePrompt`</sub>

```text
背景处理：移除背景，主体边缘保持干净、无残留杂边与灰边，输出透明底。
```

<sub>`product-refine.ts:301` · `buildProductRefinePrompt`</sub>

```text
背景处理：保留原始背景与场景，不替换、不改色、不虚化。
```

<sub>`product-refine.ts:307` · `buildProductRefinePrompt`</sub>

```text
颜色校正：关闭，仅做自然还原，不主动改变色相。
```

<sub>`product-refine.ts:82` · `productRefineMode`</sub>

```text
只做保守微调，尽量贴近原图观感。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `（显式 boolean，不 undefined）； * - 自动生图尺寸规则（≤512 → ×4，513–1024 → ×2，>1024 原尺寸）决定真实提交的` — `product-refine.ts:10`
- `强力：明显强化轮廓边缘、高光与材质纹理，并按需校正偏色；仍禁止改变商品形状、结构与纹理走向。` — `product-refine.ts:95`
- `标准：在保持原有构图、明暗关系不变的前提下，提升轮廓清晰度、光泽层次与材质细节。` — `product-refine.ts:89`
- `轻度：仅做保守微调，肤色/底色与原图保持一致，不改变明暗关系与阴影走向。` — `product-refine.ts:83`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references 可含原图与分割图；输出按比例与长度校验。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/enhance.tsx` | `ProductRefineWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/product-refine.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/product-refine.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/11-product-refine.md` | 原站实测布局/控件/验收 |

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

- 过度精修会让商品“变成渲染图”，需限制锐化与对比度上限。
- 去背与精修同时进行时容易在边缘产生光晕。

**相关测试**：`web/src/features/tools/adapters/product-refine.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 精修前
- 精修后
- 精修前
- 精修后
- 精修前
- 精修后
- 精修前
- 精修后
- 精修前
- 精修后
- 精修前
- 精修后
- 精修前
- 精修后
- 精修前
- 精修后
- 精修前
- 精修后
- 1
- 2

