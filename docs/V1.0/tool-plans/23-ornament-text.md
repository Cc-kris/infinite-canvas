# 23｜饰品文字 `ORNAMENT_TEXT`

> 生成饰品文字效果

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/ornament-text` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `text` |
| 能力 | `kind = image`，参考图必填 `false`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/text.tsx` |
| 字段数 | 5 |

## 1. 功能介绍

**一句话**：生成饰品文字效果。

**使用场景**：给饰品/礼盒加艺术字效果（烫金、浮雕、霓虹），文字要清晰且贴合材质。

**交互定位**：文字内容、字体、字号和左右区域参数实时预览

**主操作路径**（取自 page-spec §4）：

1. 输入文字与效果描述
1. 选字体字号
1. 调左右位置
1. 生成
1. 检查字形和贴合
1. 保存

**输入**：`fontSize`, `fontname`, `left`, `prompt`, `right`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 饰品文字内容
2. 字体与字号
3. 左右定位
4. 效果预览
5. 结果

**布局骨架**：文字工作区：左文字/字体参数、中央画布文本框、右预览

**关键组件**：`ToolPageHeader`、`PromptEditor`、`CapabilityNotice`、`TaskStatusPanel`、`PromptComposer`、`InteractiveCanvas / PropertyInspector`

**响应式**：≤1199px SVG 预览与参数上下排列；≤767px 代码编辑与预览分 Tab。

**本工具布局要点**：

- 左侧为文字内容（left/right 双段）、字体、字号、效果风格；中间为预览画布；右侧为结果。
- 双段文字（left/right）支持左右排布，字号独立可调。

**控件清单**（来自原站实测）：

- 当前账号 `/draw/ornament-text` 重定向首页
- 字段明确为 prompt、fontname、fontSize、left、right
- 界面以文字样式编辑和预览为主，不虚构材质库

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`TextLayerCanvas + FontPropertyPanel + TextBoxList`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

字体/字号变化实时更新文字层；left/right 控制文字在饰品上的相对位置；修改文字只更新预览，生成后保存参数快照。

**草稿与任务绑定**：

- 专用组件：`TextLayerCanvas + FontPropertyPanel + TextBoxList`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:ORNAMENT_TEXT`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 文字内容与排版参数（fontname/fontSize）参与指纹；改字即新快照。
- requiresReferences=false：纯文字生成，不依赖上传图。
- 结果按双段结构回填，避免左右文字错位。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `当前网关不支持按任务重试。`

**字段契约**（5 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `fontSize` | — |
| `fontname` | — |
| `left` | — |
| `prompt` | TextArea，1–4000 字（服务端更严时取交集） |
| `right` | — |

## 4. 提示词

**事实**：`ORNAMENT_TEXT` 源码中共 11 条字符串级提示词/指令，去噪后下表保留 5 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 艺术字提示词：文字内容原样呈现、字形结构完整、笔画不粘连；材质效果（金属/浮雕/发光）与光源方向一致。
- 强调可读性优先于装饰性：装饰不得遮挡笔画。
- 禁止生成额外文字或标语。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ornament-text.ts:118` · `buildOrnamentTextPrompt()`</sub>

```ts
export function buildOrnamentTextPrompt(values: OrnamentTextValues): string {
    const { left, right } = ornamentTextRingFlags(values.ring);
    const rings = left && right ? "a small jump ring on both the left and right ends" : left ? "a small jump ring on the left end only" : right ? "a small jump ring on the right end only" : "no jump rings";
    return [
        `Product photo of a personalized name necklace pendant: the word "${values.text}" cut as one continuous piece of polished gold metal.`,
        `Lettering style: the "${values.fontname}" typeface shown in the reference image (match its letter shapes and connections; do not copy the reference word).`,
        `Pendant has ${rings} for the chain. Lettering size ${clampOrnamentTextFontSize(values.fontSize)}pt relative scale.`,
        `Spell exactly "${values.text}", no extra or missing letters. Clean white background, soft studio light, single centered pendant, no other text.`,
    ].join("\n");
}
```

<sub>`ornament-text.ts:149` · `parseOrnamentTextPrompt()`</sub>

```ts
export function parseOrnamentTextPrompt(prompt: string): OrnamentTextValues | null {
    const text = /the word "([A-Za-z]+)"/.exec(prompt)?.[1];
    if (!text) return null;
    const fontname = /the "([^"]+)" typeface/.exec(prompt)?.[1] ?? "";
    const fontSize = Number(/Lettering size (\d+)pt/.exec(prompt)?.[1]);
    const ring: OrnamentTextRing = prompt.includes("on both the left and right ends") ? "both" : prompt.includes("on the left end only") ? "left" : prompt.includes("on the right end only") ? "right" : "none";
    return readOrnamentTextValues({ text, fontname, fontSize, ring });
}
```

**关键模板（代码原文）**：

<sub>`ornament-text.ts:123` · `buildOrnamentTextPrompt`</sub>

```text
Lettering style: the "${values.fontname}" typeface shown in the reference image (match its letter shapes and connections; do not copy the reference word).
```

<sub>`ornament-text.ts:125` · `buildOrnamentTextPrompt`</sub>

```text
Spell exactly "${values.text}", no extra or missing letters. Clean white background, soft studio light, single centered pendant, no other text.
```

<sub>`ornament-text.ts:122` · `buildOrnamentTextPrompt`</sub>

```text
Product photo of a personalized name necklace pendant: the word "${values.text}" cut as one continuous piece of polished gold metal.
```

<sub>`ornament-text.ts:124` · `buildOrnamentTextPrompt`</sub>

```text
Pendant has ${rings} for the chain. Lettering size ${clampOrnamentTextFontSize(values.fontSize)}pt relative scale.
```

<sub>`ornament-text.ts:120` · `buildOrnamentTextPrompt`</sub>

```text
a small jump ring on both the left and right ends
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `两个布尔； * - 字体大小：InputNumber 1–200，默认 10，单位 pt； * - 提交体：` — `ornament-text.ts:8`
- `。 * 字体列表与预览图取自原站接口（2026-11-05 登录态只读），落盘在` — `ornament-text.ts:10`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = false`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，纯文生图；输出尺寸按项目比例。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/text.tsx` | `OrnamentTextWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ornament-text.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/ornament-text.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/23-ornament-text.md` | 原站实测布局/控件/验收 |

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

- 中文长句在艺术字中极易错字，需要逐字核对。
- 发光类效果容易过曝导致笔画消失。

**相关测试**：`web/src/features/tools/adapters/ornament-text.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


