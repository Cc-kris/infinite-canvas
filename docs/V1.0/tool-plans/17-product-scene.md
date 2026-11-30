# 17｜场景裂变 `PRODUCT_SCENE`

> 基于商品与场景关键词裂变商品图

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/product-scene` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `scene` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/scene-fission.tsx` |
| 字段数 | 15 |

## 1. 功能介绍

**一句话**：基于商品与场景关键词裂变商品图。

**使用场景**：用商品图 + 场景关键词批量裂变出多张不同场景的商品图，用于素材测试。

**交互定位**：模式、场景词、强度、尺寸、Provider 能力与输出数量联动

**主操作路径**（取自 page-spec §4）：

1. 上传商品/场景参考
1. 选相似度或智能模式
1. 补充描述
1. 选模型尺寸数量
1. 生成
1. 保存场景变体

**输入**：`cutoutProvider`, `imageName`, `imageOutputHeight`, `imageOutputWidth`, `imageUrl`, `mode`, `originImageUrl`, `outputNum`, `prompt`, `provider` 等

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 商品/场景参考上传
2. 背景相似度
3. 场景描述
4. 模型
5. 尺寸/数量
6. 结果

**布局骨架**：场景工作区：左商品/场景配置、中央场景模板、右结果网格

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`SizeRatioControl`、`ModelCapabilitySelect`、`ImageResultGrid`

**响应式**：≤1199px 场景在上、参数在下；≤767px 场景横滑、结果单列。

**本工具布局要点**：

- 左侧为商品图、场景关键词、模式（白底/场景）、强度、比例与输出数量；中间为关键词标签编辑；右侧为结果网格。
- 关键词以标签形式增删，标签顺序即提示词顺序。

**控件清单**（来自原站实测）：

- 背景相似度
- 智能模式自动场景
- 场景描述可选0/100
- 写实/简约/智能
- 默认/自定义尺寸
- 1–4张

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`SceneLayerComposer + SimilarityControl + SceneVariantGrid`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

智能模式隐藏或弱化相似度手调并显示解释；描述与模型共同进入草稿；自定义尺寸展开宽高；改变参考图清结果但保留描述；批量多图可转套图流程。

**草稿与任务绑定**：

- 专用组件：`SceneLayerComposer + SimilarityControl + SceneVariantGrid`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:PRODUCT_SCENE`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- mode 决定走“保背景改商品”还是“保商品改背景”，直接影响提示词与参考图数量。
- strength 控制场景改造幅度：过低只换背景，过高会改动商品外观。
- sceneKeyword 与 prompt 合并成最终提示词，二者不重复描述同一件事。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `当前模型单次最多 ${cappedMax} 张，已按能力收敛可选张数`
- `当前模型不支持自定义宽高，只能用默认尺寸`
- `请先上传商品场景参考图`
- `请先上传商品场景参考图。`
- `当前网关不支持重试。`

**字段契约**（15 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `cutoutProvider` | — |
| `imageName` | — |
| `imageOutputHeight` | — |
| `imageOutputWidth` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `mode` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `originImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `provider` | — |
| `ratio` | RatioCards/Select；仅 provider 返回比例 |
| `sceneKeyword` | — |
| `segImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `sizeType` | — |
| `strength` | — |

## 4. 提示词

**事实**：`PRODUCT_SCENE` 源码中共 43 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 关键词裂变要求模板化：每个标签对应一个可替换槽位（场景/道具/光线/氛围），避免自由文本导致结果不可控。
- 商品约束段固定复用（外观不变、logo 清晰），只让场景段变化。
- 多张之间要求“同一商品、不同场景”，禁止跨张改变商品颜色与款式。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`product-scene.ts:41` · `SCENE_PROMPT_LIMIT()`</sub>

```ts
export const SCENE_PROMPT_LIMIT = 1000;

/** 背景相似度：原站滑杆 0–100；智能模式下由模型决定。 */
export const SCENE_SIMILARITY = { min: 0, max: 100, step: 5, defaultValue: 60 }
```

<sub>`product-scene.ts:432` · `buildScenePrompt()`</sub>

```ts
export function buildScenePrompt(values: SceneValues, capability: SceneProviderCapability): string {
    const card = sceneModelCard(values.modelId);
    const keywords = splitKeywords(values.sceneKeyword);
    const strength = effectiveSceneStrength(values, capability);
    const parts: string[] = [];
    parts.push(`基于参考图中的商品主体生成新的商品场景图；${card.promptStyle}。`);
    if (keywords.length) parts.push(`场景关键词：${keywords.join("、")}。`);
    const description = values.prompt.trim();
    if (description) parts.push(`场景描述：${description}`);
    if (capability.similarity === "auto") {
        parts.push("背景相似度由模型自动决定，保持商品主体在画面中的相对位置与朝向。");
    } else {
        parts.push(`背景与参考场景的相似度约 ${strength}%（0 = 完全重构，100 = 几乎复刻）。`);
    }
    parts.push("保持商品外观、颜色、材质、文字与 Logo 不变，不要新增商品，不要改变商品数量。");
    return parts.join(" ");
}
```

**关键模板（代码原文）**：

<sub>`product-scene.ts:444` · `buildScenePrompt`</sub>

```text
背景与参考场景的相似度约 ${strength}%（0 = 完全重构，100 = 几乎复刻）。
```

<sub>`product-scene.ts:437` · `buildScenePrompt`</sub>

```text
基于参考图中的商品主体生成新的商品场景图；${card.promptStyle}。
```

<sub>`product-scene.ts:446` · `buildScenePrompt`</sub>

```text
保持商品外观、颜色、材质、文字与 Logo 不变，不要新增商品，不要改变商品数量。
```

<sub>`product-scene.ts:442` · `buildScenePrompt`</sub>

```text
背景相似度由模型自动决定，保持商品主体在画面中的相对位置与朝向。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `，本模块不产生占位图；少图按结果单元标 missing，可单格重试。 * * 已知集成缺口（见 reports/TASK-024-product-scene.md）： * -` — `product-scene.ts:41`
- `不接受自由文本：取当前模型渠道真实的 apiFormat（openai/gemini/http）， * 由 adapter 从用户配置里解析后传入，页面不得手填。 * -` — `product-scene.ts:17`
- `真实长度 400 字量级 * （例：案例 1983831220118597632 = 400 字符），且原站页面 textarea 无` — `product-scene.ts:35`
- `/ 尺寸 都会原样进入 provider 请求字段， * 并参与任务指纹；本模块只负责“页面上看到的 = 实际提交的”。 * -` — `product-scene.ts:15`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，逐张提交（batchCapable=true），结果按 sceneKeyword 分组回填。
- 输出宽高显式传入（imageOutputWidth/Height），避免模型自选比例。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/scene-fission.tsx` | `ProductSceneWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/product-scene.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/product-scene.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/17-product-scene.md` | 原站实测布局/控件/验收 |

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

- 关键词过多时提示词互相冲突，需限制标签数量并做冲突提示。
- 高频裂变容易产生“同一张图微调”的伪多样结果。

**相关测试**：`web/src/features/tools/adapters/product-scene.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 上传参考图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，分辨率：384*384 ~ 4096*4096，最大宽高比5
- 上传多图，体验新功能商品套图
- 背景相似度：
- 💡已选择智能模式，将根据模型自动生成场景
- 场景描述（可选）
- 💡场景描述怎么写？
- 0 / 100
- 生图模型
- 写实
- 简约
- 智能
- 设置生成尺寸
- 默认尺寸
- 自定义
- 选择生成张数
- 1

