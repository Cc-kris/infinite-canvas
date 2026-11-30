# 37｜视频编辑 `AI_VIDEO_EDITING`

> 用提示词编辑已有视频

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ai-video/ai-video-editing` |
| 分类 | AI视频（`ai-video`） |
| 布局族 | `video` |
| 能力 | `kind = video`，参考图必填 `false`，源视频 `true`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/video.tsx` |
| 字段数 | 7 |

## 1. 功能介绍

**一句话**：用提示词编辑已有视频。

**使用场景**：已有一条视频，想用一句话改（换背景、加字幕、改节奏），不重新生成整条。

**交互定位**：源视频、参考图、编辑Prompt、时长和视频类型联动

**主操作路径**（取自 page-spec §4）：

1. 上传原视频
1. 截取
1. 上传参考图
1. 描述编辑需求
1. 优化提示词
1. 生成
1. 前后对比下载

**输入**：`duration`, `outputNum`, `prompt`, `refImageUrls`, `sourceVideoDuration`, `sourceVideoUrl`, `videoType`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 原视频与片段截取
2. 参考图
3. 编辑需求
4. 模型
5. 结果

**布局骨架**：视频工作区：左分步配置、中央分镜/时间线、右播放器与任务状态

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`VideoTimeline / VideoResultPlayer`

**响应式**：≤1199px 播放器置上、时间线全宽；≤767px 上传/分镜/播放分步，禁止把多轨压成不可点小图标。

**本工具布局要点**：

- 左侧为源视频、编辑提示词、输出数量与时长；中间为视频播放器与时间轴；右侧为编辑结果。
- requiresVideo=true 且无需参考图，源视频是唯一必填素材。

**控件清单**（来自原站实测）：

- MP4/MOV100M，至少4秒，超长截取30秒内
- 参考图最多30张
- 编辑需求0/2500并可提示词优化
- Seedance 2.5
- 是提示词视频编辑，不是多轨时间线

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

视频上传后开放片段截取；参考图可排序删除；提示词优化可撤销；换源视频清截取和结果；编辑失败保留源视频/参考图/描述。

**草稿与任务绑定**：

- 专用组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AI_VIDEO_EDITING`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 编辑以源视频为基底：不做整段重绘，只改提示词指定的维度。
- sourceVideoDuration 参与校验，输出时长不得超过源视频（除非明确要求延长）。
- 多候选（outputNum）便于比较不同编辑强度。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `输出：1 条视频，时长约 ${window.durationSec} 秒；模型：${input.model || "未选择"}`
- `参考图最多 ${AI_VIDEO_EDITING_MAX_REFERENCES} 张，当前 ${input.referenceCount} 张`
- `请先上传需要编辑的视频`
- `参考图本地数据不可用，请重新上传`

**字段契约**（7 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `duration` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `refImageUrls` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `sourceVideoDuration` | — |
| `sourceVideoUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `videoType` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |

## 4. 提示词

**事实**：`AI_VIDEO_EDITING` 源码中共 21 条字符串级提示词/指令，去噪后下表保留 8 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 编辑提示词要“定点”：明确改什么（背景/色调/字幕/节奏）与不改什么（主体、动作、台词）。
- 时间范围可指定（前 5 秒/整段），避免全片被改。
- 字幕类要求字体、位置、安全区，避免被平台 UI 遮挡。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ai-video-editing.ts:23` · `AI_VIDEO_EDITING_PROMPT_MAX()`</sub>

```ts
export const AI_VIDEO_EDITING_PROMPT_MAX = 2500;
/** 参考图上限：原站「支持上传 30 张图」。 */
export const AI_VIDEO_EDITING_MAX_REFERENCES = 30;
/** 输出条数：原站没有张数控件，工具声明 outputNum = 1。 */
export const AI_VIDEO_EDITING_OUTPUT_NUM = 1;

/** 参考图硬约束：10M 以内、384²–4096²、宽高比 0.4–2.5（含边界）。 */
export const AI_VIDEO_EDITING_REFERENCE_RULE = {
    maxBytes: 10 * 1024 * 1024,
    minSide: 384,
    maxSide: 4096,
    minRatio: 0.4,
    maxRatio: 2.5,
    mimeTypes: ["image/png", "image/jpeg", "image/webp"],
}
```

<sub>`ai-video-editing.ts:120` · `prompt()`</sub>

```ts
const prompt = typeof patch.prompt === "string" ? patch.prompt : base.prompt;
    return { videoType: type, clipStart, clipDuration, prompt }
```

**关键模板（代码原文）**：

<sub>`ai-video-editing.ts:315` · `buildAiVideoEditingHiddenPrompt`</sub>

```text
源视频取自 ${window.startSec}–${window.endSec} 秒（共 ${window.durationSec} 秒，源片 ${formatSeconds(window.sourceDurationMs)}）
```

<sub>`ai-video-editing.ts:316` · `buildAiVideoEditingHiddenPrompt`</sub>

```text
参考素材：${referenceCount} 张参考图按上传顺序参与主体一致性约束；商品外观、颜色、logo 与人物身份必须与参考图一致
```

<sub>`ai-video-editing.ts:318` · `buildAiVideoEditingHiddenPrompt`</sub>

```text
约束：不新增未出现在源视频/参考图中的商品、人物与文字；不改变源视频镜头语言之外的事实；不加水印与字幕贴纸
```

<sub>`ai-video-editing.ts:80` · `（模块顶层）`</sub>

```text
保持源视频中商品与人物的一致性，有参考图时按参考图进行编辑，只按需求改写镜头内容、动作、场景与光线
```

<sub>`ai-video-editing.ts:343` · `composeAiVideoEditingPromptDraft`</sub>

```text
[模板优化] ${type.label}：${subject}，只改写以下内容。
```

<sub>`ai-video-editing.ts:314` · `buildAiVideoEditingHiddenPrompt`</sub>

```text
编辑类型：${type.label}；编辑意图：${type.intent}
```

<sub>`ai-video-editing.ts:331` · `composeAiVideoEditingProviderPrompt`</sub>

```text
${hidden} 【编辑需求（用户可见，可编辑）】 ${visible}
```

<sub>`ai-video-editing.ts:341` · `composeAiVideoEditingPromptDraft`</sub>

```text
按 ${input.referenceCount} 张参考图锁定主体
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `锁定商品/人物身份，只改动作、场景与风格` — `ai-video-editing.ts:77`
- `先上传源视频，才能确定截取区间` — `ai-video-editing.ts:178`

## 5. 后端逻辑

**能力声明**：视频生成（提交后轮询，耗时以分钟计）。`requiresReferences = false`，`requiresVideo = true`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = video` 分派：提交后轮询 provider 取进度与结果，长任务靠任务卡展示阶段，避免用户重复提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- video 任务，携带源视频 URL 与编辑指令；轮询结果。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/video.tsx` | `AiVideoEditingWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ai-video-editing.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/ai-video-editing.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/37-ai-video-editing.md` | 原站实测布局/控件/验收 |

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

- “只改一处”很难保证，模型常顺带改变其他画面。
- 字幕与口型不同步是常见问题。

**相关测试**：`web/src/features/tools/adapters/ai-video-editing.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 原视频
- 上传需要编辑的视频
- 本地上传
- 作品选择
- 支持MP4/MOV格式，100M以内，时长不低于4秒
- 超长视频可截取30秒以内片段
- 参考图（选填）
- 图片规则
- 参考图（选填）
- 支持上传30张图，10M以内，384*384 ~ 4096*4096，宽高比（宽÷高）0.4～2.5（含边界）
- 本地上传
- 作品选择
- 商品库选择
- 编辑需求描述
- 提示词优化
- 0 / 2500
- 视频模型
- Seedance 2.5
- 商品人物精准编辑
- 立即生成

