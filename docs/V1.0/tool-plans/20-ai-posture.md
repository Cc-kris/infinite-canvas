# 20｜姿势裂变 `AI_POSTURE`

> 基于人物图生成姿势变体

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/ai-posture` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `model` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/model.tsx` |
| 字段数 | 4 |

## 1. 功能介绍

**一句话**：基于人物图生成姿势变体。

**使用场景**：已有模特图，想换姿势（站姿换坐姿、手抬起）但保持同一人、同一套衣服。

**交互定位**：人物上传→姿势/标签→Prompt→多结果选择

**主操作路径**（取自 page-spec §4）：

1. 上传模特
1. 选姿势库或自定义
1. 数量
1. 生成
1. 筛选姿势
1. 保存套图

**输入**：`imageTags`, `imageUrl`, `outputNum`, `prompt`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 模特姿势图上传
2. 姿势库/自定义
3. 姿势选择
4. 数量
5. 结果

**布局骨架**：模特工作区：左人物与场景、中央模特/姿势选择、右结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`ImageResultGrid`

**响应式**：≤1199px 姿态矩阵置上、右侧参数下移；≤767px 单图三姿态横滑，结果逐张排列。

**本工具布局要点**：

- 左侧为姿势参考（预设/上传参考图）、姿势强度、模型与输出数量；右侧为原图/结果并排。
- 预设姿势以缩略图网格呈现，点选即预览关键点。

**控件清单**（来自原站实测）：

- 上传单张模特图
- 姿势库或自定义文本
- 姿势选择可选
- 1–4张
- 一张模特图生成N种姿势

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`ReferenceModelPicker + PoseOrCategorySelect + OutputCountControl`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

选择姿势库卡片写入结构化姿势，自定义切为文本 prompt；二者切换不互相覆盖草稿；未选姿势可自动裂变；结果按来源姿势分组。

**草稿与任务绑定**：

- 专用组件：`ReferenceModelPicker + PoseOrCategorySelect + OutputCountControl`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AI_POSTURE`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 姿势裂变必须保留人物身份：人脸与体型作为强约束，姿势作为变量。
- 姿势强度过低不变、过高导致身份漂移，UI 需给出推荐区间。
- 结果与原图成对保存，便于对比身份一致性。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先上传模特姿势图（拖拽/粘贴或从本地选择）`
- `图片尺寸读取失败，请重新上传模特图`

**字段契约**（4 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageTags` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |

## 4. 提示词

**事实**：`AI_POSTURE` 源码中共 32 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 提示词结构：① 目标姿势描述（躯干朝向、四肢角度、重心）② 身份保持（面部特征、发型、肤色）③ 服装保持（款式、褶皱随姿势变化）。
- 禁止改变背景与道具；姿势导致遮挡时，按真实遮挡关系处理。
- 手部姿势单独约束，避免抬手后手指畸形。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ai-posture.ts:38` · `AI_POSTURE_PROMPT_MAX()`</sub>

```ts
export const AI_POSTURE_PROMPT_MAX = 4000;
export const AI_POSTURE_CUSTOM_POSE_MAX = 4000;
export const AI_POSTURE_TAGS_MAX = 12;
export const AI_POSTURE_TAG_MAX_LENGTH = 24;

/** 原站图片规则：10M 以内，384*384 ~ 4096*4096。 */
export const AI_POSTURE_UPLOAD_LIMITS = {
    mimeTypes: ["image/jpeg", "image/png", "image/webp"] as const,
    maxBytes: 10 * 1024 * 1024,
    minSide: 384,
    maxSide: 4096,
}
```

<sub>`ai-posture.ts:373` · `setAiPosturePrompt()`</sub>

```ts
export function setAiPosturePrompt(workspace: AiPostureWorkspace, prompt: string): AiPostureWorkspace {
    return { ...workspace, prompt: prompt.slice(0, AI_POSTURE_PROMPT_MAX) };
}
```

**关键模板（代码原文）**：

<sub>`ai-posture.ts:476` · `buildAiPosturePrompt`</sub>

```text
Keep the same person as the reference model image: identical face, hair, body proportions and skin tone.
```

<sub>`ai-posture.ts:482` · `buildAiPosturePrompt`</sub>

```text
Keep the original outfit, garment details and colors unchanged; do not add or remove clothing.
```

<sub>`ai-posture.ts:488` · `buildAiPosturePrompt`</sub>

```text
Photorealistic full-body fashion photo, natural lighting, sharp focus, no text, no watermark.
```

<sub>`ai-posture.ts:478` · `buildAiPosturePrompt`</sub>

```text
Change only the pose to: ${plan.customPose || "a natural, relaxed standing pose"}.
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `standing straight and facing the camera, arms relaxed naturally at the sides, feet shoulder-width apart` — `ai-posture.ts:91`
- `standing with one hand on the hip and the other arm relaxed, weight shifted onto one leg` — `ai-posture.ts:98`
- `back to the camera with the head turned over the shoulder, looking back at the viewer` — `ai-posture.ts:126`
- `standing in a three-quarter side profile with the head turned toward the camera` — `ai-posture.ts:119`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references 含原人物图与姿势参考；输出多候选便于挑选。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/model.tsx` | `AiPostureWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ai-posture.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/ai-posture.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/20-ai-posture.md` | 原站实测布局/控件/验收 |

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

- 姿势大变时服装图案会被“重画”，需强调图案连续性。
- 身份漂移常发生在侧脸与低头姿势。

**相关测试**：`web/src/features/tools/adapters/ai-posture.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 图片规则
- 拖拽/粘贴 或 上传模特姿势图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，384*384 ~ 4096*4096
- 或试试这些
- 上传多张图片，开始批量姿势裂变
- 姿势库
- 自定义
- 选择姿势（可选）
- 生成图片的模特姿势
- 选择生成张数
- 1
- 2
- 3
- 4
- 立即生成
- 生成结果
- 历史记录

