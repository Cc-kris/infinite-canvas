# 04｜批量翻译 `IMAGE_TRANSLATION`

> 翻译图片内文字并保留版式

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ecommerce-suite/image-translation` |
| 分类 | 电商套图（`ecommerce-suite`） |
| 布局族 | `translate` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/translate.tsx` |
| 字段数 | 5 |

## 1. 功能介绍

**一句话**：翻译图片内文字并保留版式。

**使用场景**：跨境卖家要把中文详情图翻成目标语言，并保持原有版式、字号层级与图文关系。

**交互定位**：源/目标语言联动；逐文本框校对；确认后批量应用

**主操作路径**（取自 page-spec §4）：

1. 上传图片
1. 选择/自动识别源语言
1. 多选目标语言
1. 翻译
1. 逐语言检查文字与排版
1. 下载或保存指定语言版本

**输入**：`imageName`, `imageSegUrl`, `imageUrl`, `sourceLanguage`, `targetLanguage`

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 批量图片上传
2. 原文语言
3. 目标语言分组多选
4. 翻译结果

**布局骨架**：翻译工作区：左语言与批任务、中央文本框画布、右校对列表

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`InteractiveCanvas / PropertyInspector`

**响应式**：≤1199px 参数摘要在上；≤767px 行表格转卡片，批量操作进入底部动作栏。

**本工具布局要点**：

- 左侧为语言对（源/目标）、区域选择（整图或框选）与术语表；右侧原图/译图叠加对比，可切换高亮差异。
- 框选模式下画布上直接拖框，框列表与画布高亮双向联动。

**控件清单**（来自原站实测）：

- 单图20M、384–4096px，单图文字500字以内
- 原文含中英等
- 目标按欧美/亚洲/南亚/中东/非洲分组，多选并显示已选数

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`BatchAssetUploader + LanguageTreeSelect + TranslationMatrix`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

目标语言每增一个即增加一路输出，原图×语言矩阵展示进度；源语言与目标相同须提示；OCR/版式失败只失败对应单元，可编辑文本后重试；切换语言不清空已上传图片。

**草稿与任务绑定**：

- 专用组件：`BatchAssetUploader + LanguageTreeSelect + TranslationMatrix`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:IMAGE_TRANSLATION`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 先识别（RECOGNITION_SYSTEM_PROMPT）再翻译（TRANSLATION_SYSTEM_PROMPT），两步分开可单独重跑识别以纠正误读。
- sourceLanguage/targetLanguage 参与指纹；改语言即新快照，已译结果标 stale。
- 识别出的文本框（boxes 字段）是翻译的最小单元，支持逐框纠正译文。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先在模型设置中配置可访问的文本模型；识别图片文字还需要模型支持视觉输入`

**字段契约**（5 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageName` | — |
| `imageSegUrl` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `sourceLanguage` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `targetLanguage` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |

## 4. 提示词

**事实**：`IMAGE_TRANSLATION` 源码中共 17 条字符串级提示词/指令，去噪后下表保留 8 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 识别阶段只做 OCR + 版式还原（文本、位置、字号、对齐、颜色），不做任何改写。
- 翻译阶段要求：保持原意与卖点、术语/单位/型号/品牌不译错、长度尽量贴近原文、不添加解释。
- 长度约束是版式保持的关键：译文超长时优先缩写而非缩字号，避免破坏层级。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`image-translation.ts:117` · `RECOGNITION_SYSTEM_PROMPT()`</sub>

```ts
export const RECOGNITION_SYSTEM_PROMPT = "你是电商图片文字识别引擎。只输出 JSON，不写解释、不写 Markdown。";

export function buildRecognitionPrompt(options: { sourceLanguage?: string }
```

<sub>`image-translation.ts:236` · `TRANSLATION_SYSTEM_PROMPT()`</sub>

```ts
export const TRANSLATION_SYSTEM_PROMPT = "你是电商图片文案翻译引擎。只输出 JSON 数组，不写解释、不写 Markdown。";

export function buildBoxTranslationPrompt(input: { sourceLanguage: string; targetLanguage: string; texts: Array<{ id: string; text: string }> }
```

**关键模板（代码原文）**：

<sub>`image-translation.ts:126` · `buildRecognitionPrompt`</sub>

```text
{"language":"原文字母的 ISO 代码，如 zh-CN/en/ja","boxes":[{"text":"原文","box":[x,y,w,h],"confidence":0.98}]}
```

<sub>`image-translation.ts:244` · `buildBoxTranslationPrompt`</sub>

```text
逐条对应输出 JSON 数组，元素为 {\"id\":\"原 id\",\"text\":\"译文\"}，id 必须与输入一一对应，不得增删条目。
```

<sub>`image-translation.ts:128` · `buildRecognitionPrompt`</sub>

```text
只识别可见文字，不要补全、不要翻译、不要臆造；总字数需 ≤ ${IMAGE_TRANSLATION_MAX_TEXT_CHARS}。
```

<sub>`image-translation.ts:341` · `composeTranslationPrompt`</sub>

```text
版式要求：文字块位置、字号层级、字重、颜色、对齐与留白保持原样；文字不遮挡商品主体、不溢出画面；不新增、不遗漏任何文字。
```

<sub>`image-translation.ts:236` · `boxes`</sub>

```text
你是电商图片文案翻译引擎。只输出 JSON 数组，不写解释、不写 Markdown。
```

<sub>`image-translation.ts:243` · `buildBoxTranslationPrompt`</sub>

```text
要求：保持原意与卖点，术语/单位/型号/品牌不译错，长度尽量贴近原文，不添加解释。
```

<sub>`image-translation.ts:117` · `createTaskStoreRunPort`</sub>

```text
你是电商图片文字识别引擎。只输出 JSON，不写解释、不写 Markdown。
```

<sub>`image-translation.ts:242` · `buildBoxTranslationPrompt`</sub>

```text
把下列电商图片文案从 ${source} 翻译成 ${target}。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `逐条替换（原文 → 译文），必须一字不差地使用给定译文：` — `image-translation.ts:346`
- `这张图片还没有可翻译的原文` — `image-translation.ts:273`
- `这张图片还没有文字框` — `image-translation.ts:624`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- 识别与翻译各为一次 image 任务；目标语言下发到 fields.targetLanguage，结果图与 boxes 一起返回。
- 逐框编辑后的译文可作为新一轮输入重排，避免整图重译带来的版式抖动。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/translate.tsx` | `TranslateWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/image-translation.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/image-translation.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/04-image-translation.md` | 原站实测布局/控件/验收 |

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

- 中文→德/俄等长词语言时文案必然溢出，需允许“缩字号/换行”策略选择并在 UI 明示。
- 品牌名与型号必须白名单保护，否则会被意译成错误词。

**相关测试**：`web/src/features/tools/adapters/image-translation.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 上传需要翻译的图片
- 从本地上传
- 从作品库选择
- 从商品库选择
- 20M以内，384*384 ~ 4096*4096
- 上传多张图片，开始批量翻译
- 💡当前仅支持单张图内500字以下的内容翻译
- 原文语言
- 中文
- 英语
- 繁体中文
- 西班牙语
- 日语
- 韩语
- 葡萄牙语
- 德语
- 罗马尼亚语
- 俄语
- 越南语
- 目标语言（可多选，已选 1 个语言）

