# 26｜AI姿势生成 `AI_POSE_GENERATOR`

> 通过提示词与场景提示生成姿势参考

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/ai-pose-generator` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `model` |
| 能力 | `kind = image`，参考图必填 `false`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/ai-pose-generator.tsx` |
| 字段数 | 2 |

## 1. 功能介绍

**一句话**：通过提示词与场景提示生成姿势参考。

**使用场景**：还没有模特图，只有姿势需求（“坐姿、手托腮、看镜头”），先用文字生成姿势参考。

**交互定位**：场景 Prompt 列表与主 Prompt 分层编辑；补充工具标识

**主操作路径**（取自 page-spec §4）：

1. 输入姿势
1. 补场景
1. 生成参考
1. 筛选
1. 保存为 AI_POSTURE/模特工具参考

**输入**：`prompt`, `scenePrompts`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 姿势提示词
2. 场景提示词
3. 参考预览
4. 生成结果

**布局骨架**：模特工作区：左人物与场景、中央模特/姿势选择、右结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`ImageResultGrid`

**响应式**：≤1199px 姿态矩阵置上、右侧参数下移；≤767px 单图三姿态横滑，结果逐张排列。

**本工具布局要点**：

- 左侧为主提示词与场景提示词分栏（scenePrompts 列表）、姿势预设；中间为结果网格；右侧为选中姿势详情。
- 主提示词与场景提示词分栏编辑，场景不能覆盖姿势约束。

**控件清单**（来自原站实测）：

- 补充工具，依据字段 prompt 与 scenePrompts
- 与 AI_POSTURE 的“已有模特图姿势裂变”不同，本页从文字生成姿势参考

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`ReferenceModelPicker + PoseOrCategorySelect + OutputCountControl`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

姿势描述与场景描述分栏，场景不能覆盖姿势约束；可保存姿势预设；修改任一描述只更新草稿；无姿势描述禁用生成。

**草稿与任务绑定**：

- 专用组件：`ReferenceModelPicker + PoseOrCategorySelect + OutputCountControl`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AI_POSE_GENERATOR`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 无姿势描述时禁用生成：prompt 为空即拦截。
- 可保存姿势预设复用；修改任一描述只更新草稿，不影响已出结果。
- 补充工具（origin=supplemental）：与 AI_POSTURE 的“已有模特图姿势裂变”定位不同，本页从文字生成姿势参考。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先填写姿势描述（无姿势描述不能生成）`

**字段契约**（2 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `scenePrompts` | TextArea，1–4000 字（服务端更严时取交集） |

## 4. 提示词

**事实**：`AI_POSE_GENERATOR` 源码中共 37 条字符串级提示词/指令，去噪后下表保留 7 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 主提示词写姿势与体型（站/坐/蹲、四肢角度、视线方向），场景提示词写环境与光线，二者分层不混写。
- 姿势描述要可判定：用角度与相对位置，而不是“自然地站着”这类模糊词。
- 输出目标是“姿势参考”，因此允许简化服装细节，但人体比例必须正确。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ai-pose-generator.ts:30` · `AI_POSE_GENERATOR_PROMPT_MAX()`</sub>

```ts
export const AI_POSE_GENERATOR_PROMPT_MAX = 4000;
export const AI_POSE_GENERATOR_SCENE_MAX = 4000;
/** scenePrompts 是数组，一次最多 6 条场景；配合每场景 1–4 张，总请求 ≤ 24。 */
export const AI_POSE_GENERATOR_SCENES_MAX = 6;
export const AI_POSE_GENERATOR_OUTPUT_OPTIONS = [1, 2, 3, 4] as const;
export const AI_POSE_GENERATOR_MIN_OUTPUT = 1;
export const AI_POSE_GENERATOR_MAX_OUTPUT = 4;
export const AI_POSE_GENERATOR_DEFAULT_OUTPUT = 1;
export const AI_POSE_GENERATOR_MAX_IMAGES = AI_POSE_GENERATOR_SCENES_MAX * AI_POSE_GENERATOR_MAX_OUTPUT;
/** 撤销/重做只覆盖姿势/场景/预设编辑，不吞运行状态与结果。 */
export const AI_POSE_GENERATOR_HISTORY_LIMIT = 40;
/** 用户自定义保存的姿势预设上限。 */
export const AI_POSE_GENERATOR_SAVED_PRESETS_MAX = 12;
export const AI_POSE_GENERATOR_PRESET_LABEL_MAX = 24;

export function getAiPoseGeneratorSpec(): ToolSpec | undefined {
    return getToolById(AI_POSE_GENERATOR_TOOL_ID);
}
```

<sub>`ai-pose-generator.ts:246` · `setAiPosePrompt()`</sub>

```ts
export function setAiPosePrompt(workspace: AiPoseGeneratorWorkspace, posePrompt: string): AiPoseGeneratorWorkspace {
    const next = posePrompt.slice(0, AI_POSE_GENERATOR_PROMPT_MAX);
    if (next === workspace.posePrompt) return workspace;
    return withEdit(workspace, { posePrompt: next });
}
```

**关键模板（代码原文）**：

<sub>`ai-pose-generator.ts:429` · `buildAiPoseGeneratorPrompt`</sub>

```text
Hard rule: scene directives must never change the body pose, limb positions, head angle or the direction the model faces.
```

<sub>`ai-pose-generator.ts:431` · `buildAiPoseGeneratorPrompt`</sub>

```text
Keep wardrobe and body proportions consistent; photorealistic, sharp focus, no text, no watermark, no collage.
```

<sub>`ai-pose-generator.ts:424` · `buildAiPoseGeneratorPrompt`</sub>

```text
Scene directives (environment, props, background and lighting only): ${scene}
```

<sub>`ai-pose-generator.ts:426` · `buildAiPoseGeneratorPrompt`</sub>

```text
Scene directives: plain studio backdrop, soft even lighting, neutral floor.
```

<sub>`ai-pose-generator.ts:421` · `buildAiPoseGeneratorPrompt`</sub>

```text
Framing: head to toe, 50mm lens, eye level, single subject, no crop.
```

<sub>`ai-pose-generator.ts:411` · `buildAiPoseGeneratorPrompt`</sub>

```text
Create a full-body pose reference photo of a single fashion model.
```

<sub>`ai-pose-generator.ts:419` · `buildAiPoseGeneratorPrompt`</sub>

```text
Pose: natural, relaxed standing pose, full body visible.
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `standing straight and facing the camera, arms relaxed at the sides, feet shoulder-width apart, full body visible head to` — `ai-pose-generator.ts:77`
- `captured mid-turn, torso rotating away from the camera while the head turns back, hair and hem following the motion` — `ai-pose-generator.ts:140`
- `one hand raised to the face with relaxed fingers near the cheek, the other arm hanging down, looking into the lens` — `ai-pose-generator.ts:154`
- `sitting upright on a backless stool, knees together, hands resting on the thighs, both feet touching the ground` — `ai-pose-generator.ts:105`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = false`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，纯文生图；scenePrompts 逐条生成，结果按场景分组。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/ai-pose-generator.tsx` | `AiPoseGeneratorWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ai-pose-generator.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/ai-pose-generator.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/26-ai-pose-generator.md` | 原站实测布局/控件/验收 |

## 7. 验收与风险

**验收要点**：

1. 空态：未满足必填时不发请求，按钮禁用并给出具体原因（不是通用“请完善信息”）。
2. 正链：按主操作路径走通一次真实任务，结果与输入快照可对应。
3. 失败态：构造一次 provider 失败，确认保留全部输入与工作数据且可原快照重试。
4. 单结果：重复提交被 fingerprint 拦截，不产生双份任务。

**页面级验收（page-spec §8）**：

1. 首屏能看到并操作本页独有区域与控件，不是通用任务卡片；上述全部主流程可实际走通。
2. 逐项验证第 3 节联动；源图替换、Tab 切换、数量/语言/比例变化不会串改无关状态。
3. 上传失败、生成失败、部分失败、刷新恢复均按第 5 节执行；结果与提交快照一致。
4. 1920/1440/1024/768/390px 下无关键控件消失；深色模式、键盘操作和移动端主要流程可用。

**风险与坑**：

- 文字描述姿势的还原度有限，复杂姿势（交叉腿、抱膝）经常失败。
- 生成结果若被当成品图使用，会出现服装与商品不符。

**相关测试**：`web/src/features/tools/adapters/ai-pose-generator.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


