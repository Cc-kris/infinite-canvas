# 36｜视频复刻 `VIDEO_REPLICATION`

> 分析参考视频并复刻结构和风格

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ai-video/video-replication` |
| 分类 | AI视频（`ai-video`） |
| 布局族 | `video` |
| 能力 | `kind = video`，参考图必填 `true`，源视频 `true`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/video.tsx` |
| 字段数 | 27 |

## 1. 功能介绍

**一句话**：分析参考视频并复刻结构和风格。

**使用场景**：看到一条爆款视频，想复刻它的结构与运镜节奏，换成自家商品。

**交互定位**：视频上传→片段裁剪→分析→替换素材→目标语言与输出

**主操作路径**（取自 page-spec §4）：

1. 解析/上传视频
1. 截取参考片段
1. 上传商品图
1. AI脚本分析并校对
1. 视频设置
1. 生成
1. 对照参考与结果

**输入**：`analyzeRedisKey`, `aspectRatio`, `clipEnd`, `clipMode`, `clipStart`, `coverUrl`, `duration`, `imageSegUrl`, `imageUrl`, `isPro` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. TikTok链接/参考视频
2. 5–30秒截取
3. 商品参考图
4. AI脚本分析
5. 视频设置
6. 结果

**布局骨架**：视频工作区：左分步配置、中央分镜/时间线、右播放器与任务状态

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`SizeRatioControl`、`ModelCapabilitySelect`、`VideoTimeline / VideoResultPlayer`

**响应式**：≤1199px 播放器置上、时间线全宽；≤767px 上传/分镜/播放分步，禁止把多轨压成不可点小图标。

**本工具布局要点**：

- 左侧为参考视频上传/链接、片段截取（clipStart/clipEnd）、复刻模式、商品图与目标语言；中间为参考视频播放器；右侧为复刻结果。
- 片段截取决定“复刻哪一段”，起止时间必须有效。

**控件清单**（来自原站实测）：

- 链接解析或MP4/MOV上传100M内
- 上传后截取5–30秒
- 商品参考最多6张
- AI脚本分析选填默认自动
- Seedance 2.0 fast
- 480/720P
- Auto/5/10/15秒
- 比例/国家/语言

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

链接与上传互斥；视频解析成功才开放截取和脚本分析；截取更新 clipStart/clipEnd/duration；Auto时长跟随参考片段；替换参考视频清脚本和截取，但保留商品图。

**草稿与任务绑定**：

- 专用组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:VIDEO_REPLICATION`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- video 任务且 requiresVideo=true：必须提供源视频，否则无法分析结构。
- analyzeRedisKey 缓存分析结果，避免同一视频重复分析。
- clipMode 决定按整段还是按镜头切分复刻，影响输出条数。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先上传参考视频（MP4/MOV，100MB 以内）。`
- `请上传至少 1 张商品参考图。`
- `商品参考图最多 ${VIDEO_REPLICATION_REFERENCE_LIMITS.maxCount} 张。`
- `参考片段至少 ${VIDEO_REPLICATION_VIDEO_LIMITS.clipMinSeconds} 秒，当前 ${clip.seconds} 秒`
- `参考片段最多 ${VIDEO_REPLICATION_VIDEO_LIMITS.clipMaxSeconds} 秒，当前 ${clip.seconds} 秒`
- `商品参考图最多 ${limit.maxCount} 张，当前 ${records.length} 张`

**字段契约**（27 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `analyzeRedisKey` | — |
| `aspectRatio` | RatioCards/Select；仅 provider 返回比例 |
| `clipEnd` | — |
| `clipMode` | — |
| `clipStart` | — |
| `coverUrl` | — |
| `duration` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `imageSegUrl` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `isPro` | — |
| `originalVideoId` | — |
| `originalVideoUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `promptOptimizer` | — |
| `ratio` | RatioCards/Select；仅 provider 返回比例 |
| `refImageList` | — |
| … | 其余 11 个字段见 `tool_specs.json` |

## 4. 提示词

**事实**：`VIDEO_REPLICATION` 源码中共 24 条字符串级提示词/指令，去噪后下表保留 5 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 复刻提示词分两层：结构层（镜头数、每镜时长、运镜类型、转场）+ 内容层（商品、卖点、场景）。
- 只复刻结构与节奏，不复制原视频的品牌、人物与文案。
- 商品一致性锚点：外观、颜色、logo 位置在每镜都要保持。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`video-replication.ts:43` · `VIDEO_REPLICATION_PROMPT_LIMIT()`</sub>

```ts
export const VIDEO_REPLICATION_PROMPT_LIMIT = 4000;

export const VIDEO_REPLICATION_RESOLUTIONS = [
    { id: "480P", label: "480P" }
```

<sub>`video-replication.ts:283` · `prompt()`</sub>

```ts
const prompt = values.prompt.trim();
    if (!prompt) {
        issues.push({ code: "prompt-missing", field: "prompt", message: "请填写口播脚本（或用 AI 脚本分析生成后校对）。" });
    }
```

**关键模板（代码原文）**：

<sub>`video-replication.ts:346` · `videoReplicationPromptSegments`</sub>

```text
复刻参考视频第 ${formatSeconds(clip.start)}–${formatSeconds(clip.end)} 秒（共 ${formatSeconds(clip.seconds)} 秒）的镜头结构与节奏，商品主体保持稳定、不变形。
```

<sub>`video-replication.ts:348` · `videoReplicationPromptSegments`</sub>

```text
输出比例：${values.ratio}；输出分辨率：${values.resolution}；输出时长：${seconds} 秒。
```

<sub>`video-replication.ts:347` · `videoReplicationPromptSegments`</sub>

```text
商品参考图 ${values.refImageAssetIds.length} 张；视频类型：${typeLabel}。
```

<sub>`video-replication.ts:349` · `videoReplicationPromptSegments`</sub>

```text
口播语言：${languageLabel}；销售国家/地区：${countryLabel}。
```

<sub>`video-replication.ts:595` · `parsePublicVideoLink`</sub>

```text
请粘贴公网视频直链（以 http(s):// 开头，指向可直接下载的视频文件）
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `3. 结尾：给出一句行动号召，画面停在与参考视频一致的收尾构图上。` — `video-replication.ts:474`
- `链接需以 http:// 或 https:// 开头（公网可访问）` — `video-replication.ts:600`
- `这是浏览器本地地址，上游拿不到；请改用公网 http(s) 直链` — `video-replication.ts:597`
- `（以上为本地模板，未调用模型；按需改写后再生成。）` — `video-replication.ts:475`

## 5. 后端逻辑

**能力声明**：视频生成（提交后轮询，耗时以分钟计）。`requiresReferences = true`，`requiresVideo = true`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = video` 分派：提交后轮询 provider 取进度与结果，长任务靠任务卡展示阶段，避免用户重复提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- video 任务：先分析（缓存）再生成；轮询获取结果，失败可只重跑生成阶段。
- 源视频与商品图都进入 fingerprint，换商品即新任务。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/video.tsx` | `VideoReplicationWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/video-replication.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/video-replication.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/36-video-replication.md` | 原站实测布局/控件/验收 |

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

- 复刻涉及原创性边界，需在 UI 与文档中标注“仅复刻结构”。
- 长视频分析耗时且容易超时。

**相关测试**：`web/src/features/tools/adapters/video-replication.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- TikTok 视频链接
- 解析
- 或 手动上传参考视频
- 上传参考视频
- 本地上传
- 作品选择
- 支持MP4/MOV格式，100M以内
- 上传后可截取5-30s参考片段
- 上传商品与参考图
- 图片规则
- 上传商品与参考图
- 支持上传6张图，10M以内，384*384 ~ 4096*4096，宽高比（宽÷高）0.4～2.5（含边界）
- 本地上传
- 作品选择
- 商品库选择
- AI脚本分析
- （选填）
- 默认自动分析
- 视频模型
- Seedance 2.0 fast

