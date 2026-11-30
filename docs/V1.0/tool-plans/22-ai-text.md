# 22｜POD素材 `AI_TEXT`

> 生成 POD 图案和文字素材

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/ai-text` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `pod` |
| 能力 | `kind = image`，参考图必填 `false`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/ai-text-static.tsx` |
| 字段数 | 14 |

## 1. 功能介绍

**一句话**：生成 POD 图案和文字素材。

**使用场景**：POD 卖家需要大量图案/文字素材（T 恤印花、标语），要求可商用、可平铺、无版权风险。

**交互定位**：模式/风格/平铺/自动Prompt/变化强度分组配置

**主操作路径**（取自 page-spec §4）：

1. 选素材模式
1. 输入文字/提示词
1. 选风格和平铺
1. 数量/变体强度
1. 生成
1. 下载透明素材或送贴合

**输入**：`aiSimpleTextPrompt`, `imageUrl`, `isCase`, `mode`, `outputNum`, `prompt`, `ratio`, `requestId`, `responseId`, `styles` 等

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. POD 素材输入
2. 风格/平铺
3. 提示词与变体
4. 结果

**布局骨架**：POD 工作区：左风格与素材、中央模板/平铺预览、右结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`SizeRatioControl`、`ImageResultGrid`

**响应式**：≤1199px 图层移到底部；≤767px 图层/属性/预览三 Tab，选中态保持同步。

**本工具布局要点**：

- 左侧为提示词、风格库、平铺开关、比例与数量；中间为提示词增强（autoprompt）与风格标签；右侧为素材网格。
- tilingPreset 打开时预览显示无缝平铺效果，便于判断接缝。

**控件清单**（来自原站实测）：

- 当前账号访问 `/draw/ai-text` 重定向首页
- 依据字段组织 aiSimpleTextPrompt/prompt、styles/stylesCn、tilingPreset、mode、ratio、outputNum、variationStrength、useAutopromptOption
- 支持参考图与案例变体

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`PodMaterialForm + TilingPresetSelect + ProductPlacementCanvas`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

简易文字与完整提示词模式互斥编辑；自动提示词开启时显示生成预览且可解锁手改；平铺预设改变图案重复规则；案例变体继承样式但新建任务。

**草稿与任务绑定**：

- 专用组件：`PodMaterialForm + TilingPresetSelect + ProductPlacementCanvas`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AI_TEXT`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- useAutopromptOption 决定是否用模型扩写提示词；扩写结果需要回显给用户可编辑，不能黑箱。
- styles/stylesCn 与 tilingPreset 参与指纹；换风格即新快照。
- 无 adapter 执行文件：本工具只登记能力，实际经 registry 走通用图像链路，注意 capability 表与执行路径一致。

**字段契约**（14 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `aiSimpleTextPrompt` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `isCase` | Switch/Slider；布尔开关或目录数值，不从名称猜范围 |
| `mode` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `ratio` | RatioCards/Select；仅 provider 返回比例 |
| `requestId` | — |
| `responseId` | — |
| `styles` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `stylesCn` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `tilingPreset` | Switch/Slider；布尔开关或目录数值，不从名称猜范围 |
| `useAutopromptOption` | — |
| `variationStrength` | Switch/Slider；布尔开关或目录数值，不从名称猜范围 |

## 4. 提示词

**事实**：`AI_TEXT` 源码中共 47 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 图案类提示词要素：主体母题、构图（居中/满版/边框）、风格（扁平/复古/线稿）、配色数量、背景透明。
- 平铺类额外要求：图案在四边可无缝衔接，接缝处元素连续。
- 文字类要求：字体风格、字重、排版方向，且禁止生成真实品牌名与名人肖像。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ai-text-v2.ts:37` · `AI_TEXT_AUTOPROMPT_OPTIONS()`</sub>

```ts
export const AI_TEXT_AUTOPROMPT_OPTIONS: readonly { value: AiTextAutoprompt; title: string }[] = [
    { value: "AUTO", title: "自动" }
```

<sub>`ai-text-v2.ts:157` · `autopromptValues()`</sub>

```ts
const autopromptValues = AI_TEXT_AUTOPROMPT_OPTIONS.map((option) => option.value);
const styleValues = AI_TEXT_STYLES.map((style) => style.styleEn);

export function readAiTextValues(raw: unknown): AiTextValues {
    const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const base = createAiTextValues();
    return {
        mode: r.mode === "ADVANCED" ? "ADVANCED" : "SIMPLE",
        simplePrompt: typeof r.simplePrompt === "string" ? r.simplePrompt.slice(0, AI_TEXT_SIMPLE_LIMIT) : "",
        advancedPrompt: typeof r.advancedPrompt === "string" ? r.advancedPrompt.slice(0, AI_TEXT_ADVANCED_LIMIT) : "",
        simpleAutoprompt: oneOf(r.simpleAutoprompt, autopromptValues, "AUTO"),
        advancedAutoprompt: oneOf(r.advancedAutoprompt, autopromptValues, "AUTO"),
        templateId: AI_TEXT_TEMPLATES.some((t) => t.id === r.templateId) ? String(r.templateId) : base.templateId,
        styles: Array.isArray(r.styles) ? r.styles.filter((s): s is string => styleValues.includes(s as string)) : [],
        simpleRatio: oneOf(r.simpleRatio, ratioValues, "1:1"),
        advancedRatio: oneOf(r.advancedRatio, ratioValues, "1:1"),
        outputNum: AI_TEXT_OUTPUT_OPTIONS.includes(Number(r.outputNum) as 1) ? Number(r.outputNum) : 4,
    };
}
```

**关键模板（代码原文）**：

<sub>`ai-text-v2.ts:212` · `buildAiTextProviderPrompt`</sub>

```text
Render all quoted text exactly, correctly spelled, as the visual focus of a print-on-demand design.
```

<sub>`ai-text-v2.ts:118` · `（模块顶层）`</sub>

```text
Logo for a band called \"protect your energy\" in a bold, distressed font that reflects the energy and vitality of the band. Red and yellow. The letters have an urban style, with fluid lines and graphic elements that suggest aggression and dynamism. The main color of the logo is an intense red, inspired by the foliage of the jungle, which symbolizes freshness and vitality.
```

<sub>`ai-text-v2.ts:116` · `（模块顶层）`</sub>

```text
Simple minimalist abstract image of two hands toasting with wine glasses, the liquid wine inside the glass forms a heart, one of the hands of a girl and the other of a boy. Text: \"love & happiness\". Only using the colors black for the lines and Red for details in watercolor blurred watercolor painting using the technique Single line Sumi-e painting,elegant cursive text
```

<sub>`ai-text-v2.ts:126` · `（模块顶层）`</sub>

```text
Beautiful text in black that says: \"Lots of love (&) blessings for you!\" Metallic acrylic painting - rough brush strokes along with a touch of fan brush and pallete knife techniques - a beautiful bird and tiny hearts in colourful tones in the middle of the canvas - against a white background with vibrant botanical/floral patterns
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `a peach heart with some lilies, delicate and elegant, placed on the side of the heart, as if the heart were floating, wi` — `ai-text-v2.ts:122`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = false`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，单次可出多张（数量由 outputNum 控制）；无 references 时为纯文生图。
- 素材入库保留提示词与风格标签，便于复用与检索。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/ai-text-static.tsx` | `AiTextStatic` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ai-text-v2.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/22-ai-text.md` | 原站实测布局/控件/验收 |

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

- 含文字素材的可读性不稳定，需人工复核拼写。
- 风格库词条若来自原站文案，须确认无版权与商标风险。

**相关测试**：`web/src/features/tools/adapters/ai-text-v2.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


