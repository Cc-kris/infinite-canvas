# 34｜图转视频 `IMAGE_TO_VIDEO`

> 从图片和提示词生成视频

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ai-video/image-to-video` |
| 分类 | AI视频（`ai-video`） |
| 布局族 | `video` |
| 能力 | `kind = video`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/image-to-video.tsx` |
| 字段数 | 27 |

## 1. 功能介绍

**一句话**：从图片和提示词生成视频。

**使用场景**：有一张商品图，要直接生成带运镜与卖点的短视频，用于详情页与信息流。

**交互定位**：首帧/首尾帧、参考素材、时长/比例/清晰度/音频分步配置

**主操作路径**（取自 page-spec §4）：

1. 选素材模式
1. 上传/解析商品
1. 选视频类型和模板
1. 模型/分辨率
1. 时长比例地区语言
1. 生成
1. 预览下载

**输入**：`aspectRatio`, `duration`, `extension`, `fileKey`, `fileName`, `imageInputMode`, `imageList`, `imageUrl`, `isPro`, `language` 等

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 参考素材/首尾帧/商品链接
2. 商品信息
3. 视频类型
4. 模型品质
5. 时长比例地区语言
6. 结果

**布局骨架**：视频工作区：左分步配置、中央分镜/时间线、右播放器与任务状态

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`SizeRatioControl`、`ModelCapabilitySelect`、`VideoTimeline / VideoResultPlayer`

**响应式**：≤1199px 播放器置上、时间线全宽；≤767px 上传/分镜/播放分步，禁止把多轨压成不可点小图标。

**本工具布局要点**：

- 左侧为图片输入（单图/多图/首尾帧）、提示词与提示词优化、时长、比例、语言与销售国家、模板；右侧为视频结果与播放器。
- imageInputMode 决定单图/多图/首尾帧，切换会改变必填项与提示类别。

**控件清单**（来自原站实测）：

- 参考图最多9张
- 商品信息AI分析0/1600
- 视频类型必填，模板/自定义描述
- 产品展示、UGC种草、痛点解决、家居场景
- MiniMax H3
- 768P/1080P
- 5/10/15秒
- 7种比例
- 销售国家与语言

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

素材模式切换保留各模式草稿但只提交当前模式；首尾帧开放首帧/尾帧上传；视频类型改变模板和提示词；国家联动默认语言；时长/分辨率/比例进入同一任务快照；生成中不可改源配置。

**草稿与任务绑定**：

- 专用组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:IMAGE_TO_VIDEO`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- video 任务：提交后进入轮询，进度与阶段在任务卡上可见；时长与比例参与指纹。
- promptOptimizer 打开时由模型扩写提示词，扩写结果回显可编辑。
- 参考音视频（referenceVideo/referenceAudios）可选，用于节奏与配乐参考，但不复制内容。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `最多 9 张参考图，可本地上传或从作品/商品库选择`
- `参考图超过 ${IMAGE_TO_VIDEO_UPLOAD.maxCount} 张，已保留前 ${IMAGE_TO_VIDEO_UPLOAD.maxCount} 张`
- `参考素材模式至少需要 1 张图`
- `参考图最多 ${IMAGE_TO_VIDEO_UPLOAD.maxCount} 张，当前 ${references.length} 张`
- `商品链接模式需要填写商品链接`
- `商品链接需要以 http(s):// 开头`

**字段契约**（27 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `aspectRatio` | RatioCards/Select；仅 provider 返回比例 |
| `duration` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `extension` | — |
| `fileKey` | — |
| `fileName` | — |
| `imageInputMode` | — |
| `imageList` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `isPro` | — |
| `language` | — |
| `lastFrameImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `productInfo` | — |
| `productUrl` | — |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `promptOptimizer` | — |
| `referenceAudios` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| … | 其余 11 个字段见 `tool_specs.json` |

## 4. 提示词

**事实**：`IMAGE_TO_VIDEO` 源码中共 37 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 视频提示词结构：① 画面主体与商品卖点 ② 镜头运动（推/拉/摇/环绕与速度）③ 节奏与转场 ④ 结尾落版（logo/价格位留白）。
- 单图生成时明确“不得改变商品外观”，运镜只做相机运动。
- 时长与镜头数匹配：短时长不要写多段运镜，否则会被压缩成乱切。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`image-to-video.ts:72` · `IMAGE_TO_VIDEO_PROMPT_LIMIT()`</sub>

```ts
export const IMAGE_TO_VIDEO_PROMPT_LIMIT = 4000;
export const IMAGE_TO_VIDEO_PRODUCT_URL_LIMIT = 2048;

export type ImageToVideoSourceMode = "reference" | "frames" | "product-link";

export type ImageToVideoSourceModeSpec = {
    key: ImageToVideoSourceMode;
    label: string;
    hint: string;
    evidence: ImageToVideoEvidence;
}
```

<sub>`image-to-video.ts:300` · `isImageToVideoPromptMode()`</sub>

```ts
export function isImageToVideoPromptMode(value: unknown): value is ImageToVideoPromptMode {
    return value === "template" || value === "custom";
}
```

**关键模板（代码原文）**：

<sub>`image-to-video.ts:510` · `buildImageToVideoPrompt`</sub>

```text
规格：${values.duration} 秒，${resolution.label}，画面比例 ${ratio.label}，目标语言${values.language}
```

<sub>`image-to-video.ts:514` · `buildImageToVideoPrompt`</sub>

```text
请在不改变卖点的前提下优化运镜与画面节奏
```

<sub>`image-to-video.ts:512` · `buildImageToVideoPrompt`</sub>

```text
以首帧开始、尾帧结束，中间动作自然过渡
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `支持上传9张图，10M以内，384*384 ~ 4096*4096，宽高比（宽÷高）0.4～2.5（含边界）` — `image-to-video.ts:66`
- `第一人称手持拍摄，生活化场景，镜头轻微晃动，产品自然入画，节奏轻快，像真实用户分享` — `image-to-video.ts:152`
- `主体居中，缓慢环绕运镜，依次展示产品正面、侧面与关键细节，光线均匀，背景干净` — `image-to-video.ts:143`
- `先呈现使用前的困扰，再切到产品介入，最后展示使用后的改善，对比清晰不夸大` — `image-to-video.ts:161`

## 5. 后端逻辑

**能力声明**：视频生成（提交后轮询，耗时以分钟计）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = video` 分派：提交后轮询 provider 取进度与结果，长任务靠任务卡展示阶段，避免用户重复提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- video 任务：submit → 轮询 provider → 结果 URL 落库；5xx 与超时按可重试处理，失败保留源图与参数。
- 生成结果可直接入库为视频资产，供画布与后续剪辑使用。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/image-to-video.tsx` | `ImageToVideoWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/image-to-video.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/image-to-video.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/34-image-to-video.md` | 原站实测布局/控件/验收 |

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

- 视频生成耗时长，用户容易重复提交；需靠 fingerprint 去重。
- 商品文字/logo 在视频中容易扭曲。

**相关测试**：`web/src/features/tools/adapters/image-to-video.test.ts`、`web/src/features/tools/image-to-video-cases.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 参考素材
- 首尾帧
- 商品链接
- 分析
- 或 手动上传参考图
- 图片规则
- 上传参考图
- 支持上传9张图，10M以内，384*384 ~ 4096*4096，宽高比（宽÷高）0.4～2.5（含边界）
- 本地上传
- 作品选择
- 商品库选择
- 商品信息（选填）
- AI 分析
- 0 / 1600
- 视频类型 *（必填项）
- 视频模板
- 自定义描述
- 产品展示
- ?
- UGC种草

