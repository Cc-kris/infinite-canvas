# 35｜带货口播 `SALE_VIDEO`

> 生成商品带货口播视频

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ai-video/sale-video` |
| 分类 | AI视频（`ai-video`） |
| 布局族 | `video` |
| 能力 | `kind = video`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/video.tsx` |
| 字段数 | 12 |

## 1. 功能介绍

**一句话**：生成商品带货口播视频。

**使用场景**：没有拍摄团队，要生成带口播卖点的带货短视频（有数字人/口播脚本）。

**交互定位**：商品信息、可见Prompt、隐藏Prompt、语言/地区与视频参数

**主操作路径**（取自 page-spec §4）：

1. 上传商品
1. AI分析/填写口播
1. 选国家语言
1. 模型/分辨率/时长比例
1. 生成
1. 检查语音画面
1. 下载

**输入**：`aspectRatio`, `hiddenPrompt`, `imageList`, `imageUrl`, `isPro`, `language`, `prompt`, `resolution`, `saleCountry`, `videoTime` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 商品多图
2. 口播提示词
3. 国家语言/AI帮写
4. 模型分辨率
5. 时长比例
6. 结果

**布局骨架**：视频工作区：左分步配置、中央分镜/时间线、右播放器与任务状态

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`SizeRatioControl`、`ModelCapabilitySelect`、`VideoTimeline / VideoResultPlayer`

**响应式**：≤1199px 播放器置上、时间线全宽；≤767px 上传/分镜/播放分步，禁止把多轨压成不可点小图标。

**本工具布局要点**：

- 左侧为商品图组、脚本（visiblePrompt/hiddenPrompt）、时长、比例、语言、销售国家与分辨率；右侧为视频结果。
- visiblePrompt 为用户可见脚本，hiddenPrompt 为内部约束（不出现在 UI 的可编辑区）。

**控件清单**（来自原站实测）：

- 最多9张商品图
- 提示词0/4000
- 美国/英语默认，AI帮写
- Seedance 2.0 fast
- 480P/720P
- 5/10/15秒
- 7种比例

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

AI帮写只替换提示词草稿并可撤销；国家切换联动语言；图片/提示词/模型变化标记结果过期；口播不是数字人时间线，不虚构额外编辑器。

**草稿与任务绑定**：

- 专用组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:SALE_VIDEO`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 脚本与语言共同决定口播内容；切换语言即新快照。
- videoType 区分口播/展示等类型，影响模板与镜头结构。
- 单结果工具：一次一条，失败保留脚本与商品图。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `商品图最多 ${SALE_VIDEO_MAX_SOURCES} 张，当前 ${input.sources.length} 张`
- `商品图最多 ${SALE_VIDEO_MAX_SOURCES} 张，当前 ${sources.length} 张`
- `商品图本地数据不可用，请重新上传`
- `请至少上传 1 张商品图`

**字段契约**（12 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `aspectRatio` | RatioCards/Select；仅 provider 返回比例 |
| `hiddenPrompt` | — |
| `imageList` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `isPro` | — |
| `language` | — |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `resolution` | — |
| `saleCountry` | — |
| `videoTime` | — |
| `videoType` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `visiblePrompt` | — |

## 4. 提示词

**事实**：`SALE_VIDEO` 源码中共 18 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 口播脚本提示词：开头 3 秒钩子（痛点/利益点）、中段 2–3 个卖点、结尾行动号召；每句时长可控。
- 画面与口播对齐：说到某个卖点时画面切到对应细节。
- 禁止虚构参数与功效宣称（合规），只使用商品信息中的事实。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`sale-video.ts:22` · `SALE_VIDEO_PROMPT_MAX()`</sub>

```ts
export const SALE_VIDEO_PROMPT_MAX = 4000;
/** 商品图上限：原站「支持上传 9 张图」。 */
export const SALE_VIDEO_MAX_SOURCES = 9;

/** 商品图硬约束：10M 以内、384²–4096²、宽高比 0.4–2.5（含边界）、png/jpeg/webp。 */
export const SALE_VIDEO_SOURCE_RULE = {
    maxBytes: 10 * 1024 * 1024,
    minSide: 384,
    maxSide: 4096,
    minRatio: 0.4,
    maxRatio: 2.5,
    mimeTypes: ["image/png", "image/jpeg", "image/webp"],
}
```

<sub>`sale-video.ts:172` · `prompt()`</sub>

```ts
const prompt = typeof patch.prompt === "string" ? patch.prompt : base.prompt;
    return { saleCountry: country, language, resolution, videoTime, aspectRatio, isPro: Boolean(patch.isPro), prompt }
```

**关键模板（代码原文）**：

<sub>`sale-video.ts:236` · `composeSaleVideoProviderPrompt`</sub>

```text
${hidden} 【口播脚本（用户可见，可编辑）】 ${visible}
```

<sub>`sale-video.ts:227` · `ratio`</sub>

```text
约束：不虚构未提供的价格、折扣、认证、功效与参数；不添加水印、字幕贴纸与第三方品牌标识；旁白与画面对齐，不出现数字人口型要求
```

<sub>`sale-video.ts:250` · `composeSaleVideoScriptDraft`</sub>

```text
中段 3–10 秒：按素材顺序展示 2–3 个可见卖点（材质、做工、细节），每个卖点只讲一件事实，不夸大。
```

<sub>`sale-video.ts:226` · `ratio`</sub>

```text
口播结构：3 秒钩子（痛点/场景）→ 2–3 个可验证卖点 → 使用场景演示 → 行动号召
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `里带齐 registry 声明的 12 个字段（便于指纹/审计），provider 只消费` — `sale-video.ts:6`

## 5. 后端逻辑

**能力声明**：视频生成（提交后轮询，耗时以分钟计）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = video` 分派：提交后轮询 provider 取进度与结果，长任务靠任务卡展示阶段，避免用户重复提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- video 任务，轮询获取结果；脚本作为 fields 参与指纹。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/video.tsx` | `SaleVideoWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/sale-video.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/sale-video.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/35-sale-video.md` | 原站实测布局/控件/验收 |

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

- 口播与画面对齐依赖模型能力，实际常有错位。
- 功效类宣称存在合规风险，需敏感词拦截。

**相关测试**：`web/src/features/tools/adapters/sale-video.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 多视角白底商品&实拍图
- 图片规则
- 上传商品图片
- 支持上传9张图，10M以内，384*384 ~ 4096*4096，宽高比（宽÷高）0.4～2.5（含边界）
- 本地上传
- 作品选择
- 商品库选择
- 提示词描述
- US（美国）
- 英语
- AI帮写
- 0 / 4000
- 视频模型
- Seedance 2.0 fast
- 适合日常稳妥出片
- 视频分辨率
- 480P
- 720P
- 生成设置
- 视频时长

