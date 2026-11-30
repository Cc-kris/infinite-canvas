# 02｜服装套图 `DRESS_WEAR_SET`

> 围绕服装商品生成平台化套图

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ecommerce-suite/dress-wear-set` |
| 分类 | 电商套图（`ecommerce-suite`） |
| 布局族 | `suite` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/dress-suite.tsx` |
| 字段数 | 16 |

## 1. 功能介绍

**一句话**：围绕服装商品生成平台化套图。

**使用场景**：服装卖家要为同一件衣服产出平台化套图（主图、场景、细节），并保持品牌调性一致。

**交互定位**：服装上传→平台/地区/语言→品牌信息→场景与比例→整组生成

**主操作路径**（取自 page-spec §4）：

1. 上传服装和细节图
1. AI 分析
1. 选择模特/种草/卖点/尺码/白底组合
1. 配置 A+
1. 生成
1. 按服装套图组管理结果

**输入**：`aspectRatio`, `brandDNA`, `brandKey`, `brandName`, `coverList`, `imageUrl`, `images`, `language`, `name`, `needIntelligent` 等

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 最多 5 张服装/配饰/细节图
2. 商品信息
3. 主副图
4. A+ 图
5. 套图结果

**布局骨架**：多结果套图工作区：左配置、右侧 2×2 结果网格与整组状态条

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`SizeRatioControl`、`ModelCapabilitySelect`、`ImageResultGrid`

**响应式**：≤1199px 成果槽横向滚动且配置在上；≤767px 分步 Tab 为“上传/分镜/结果”，保留当前步骤草稿。

**本工具布局要点**：

- 左侧配置按“平台/语言/销售区域 → 品牌 → 模型品质 → 覆盖图清单”分层，平台切换会联动可选比例与文案语言。
- 右侧按 coverList 顺序展示结果，每张带“白底/场景/细节”标签，便于逐张判断是否符合平台规则。

**控件清单**（来自原站实测）：

- 主副图多选模特图、种草图、卖点图、尺码图、白底图，各自数量和排版独立
- A+ 与商品套图相同
- 商品信息 0/2500
- 首步引导“上传服装配饰及细节图”

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`SuiteComposer + ModuleCountEditor + LayoutModeRadio + AssetResultGroups`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

上传 1–5 张后形成有序参考列表，可删除/调序；主副图与 A+ 分别计数；模特图/种草图使用人物与场景约束，尺码图保留尺码文字；清除全部图片即禁用提交但保留其余配置。

**草稿与任务绑定**：

- 专用组件：`SuiteComposer + ModuleCountEditor + LayoutModeRadio + AssetResultGroups`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:DRESS_WEAR_SET`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- platform、language、salesRegion 三元组决定可选比例与文案语言，切换任一项都把草稿标记 dirty 并重算预计产物。
- needIntelligent 打开时先做一次 AI 识别（品类/材质/风格），识别结果写入草稿供人工修改，不直接覆盖用户输入。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `最多上传 ${DRESS_LIMITS.maxFiles} 张图，当前 ${referenceCount} 张`
- `商品信息最多 ${DRESS_PRODUCT_INFO_MAX_LENGTH} 字，当前 ${values.productInfo.length} 字`

**字段契约**（16 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `aspectRatio` | RatioCards/Select；仅 provider 返回比例 |
| `brandDNA` | — |
| `brandKey` | — |
| `brandName` | — |
| `coverList` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `images` | — |
| `language` | — |
| `name` | — |
| `needIntelligent` | — |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `platform` | — |
| `provider` | — |
| `quality` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `resolution` | — |
| `salesRegion` | — |

## 4. 提示词

**事实**：`DRESS_WEAR_SET` 源码中共 19 条字符串级提示词/指令，去噪后下表保留 8 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 平台规则前置：先在提示词里声明目标平台的主图规范（纯白底、商品占比、禁文字/水印），再描述商品本身。
- 服装类强调版型与垂坠：面料质感、褶皱走向、肩线与腰线位置必须显式描述，否则模型容易把衣服画成印花平面。
- 多张之间共享同一段 brandDNA（主色、字体风格、调性词），差异只体现在视角与场景，避免整套风格漂移。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`dress-wear-set.ts:379` · `buildDressPrompt()`</sub>

```ts
export function buildDressPrompt(values: DressWearSetValues, scene: DressSceneKey): string {
    const option = DRESS_SCENE_BY_KEY[scene];
    const count = dressSceneSelection(values, scene).count;
    const lines: string[] = [dressSceneTag(option.group, option.key)];

    const target = [values.platform, values.salesRegion, values.language].filter((part) => part.trim() !== "");
    if (target.length > 0) lines.push(`投放目标：${target.join("｜")}`);

    const brand = values.brandMode === "smart" ? "智能品牌基因" : values.brandName.trim();
    const brandExtras = [values.brandColor.trim() ? `主色 ${values.brandColor.trim()}` : "", values.brandFont.trim() ? `字体 ${values.brandFont.trim()}` : ""].filter(Boolean);
    if (brand) lines.push(`品牌：${brand}${brandExtras.length > 0 ? `（${brandExtras.join("，")}）` : ""}`);

    if (values.productInfo.trim()) lines.push(`商品信息：${values.productInfo.trim()}`);

    lines.push(`画面要求：${option.instruction}`);
    if (values.layoutEach) lines.push("每种官方排版各生成一张，排版之间不重复。");
    lines.push(values.noText ? "画面不出现任何文字，包括卖点文案、标签与尺码表。" : `允许克制的版式文字，文字使用${values.language.trim() || "目标站点语言"}。`);
    if (values.complianceCheck) {
        const sensitive = dressSensitiveLibraryOf(values.sensitiveLibrary);
        const replacement = dressReplacementLibraryOf(values.replacementLibrary);
        const sensitiveWords = sensitive ? sensitive.words.join("、") : values.sensitiveLibrary.trim();
        const pairs = replacement
            ? Object.entries(replacement.pairs)
                  .slice(0, 10)
                  .map(([from, to]) => `${from}→${to}`)
                  .join("、")
            : values.replacementLibrary.trim();
        if (sensitiveWords) lines.push(`合规检查：文案命中敏感词（${sensitiveWords}）时必须替换；`);
        if (pairs) lines.push(`替换词库：${pairs}。`);
    }
    lines.push(`比例 ${values.aspectRatio}，本次输出 ${count} 张。`);
    lines.push("严格保持上传图中的服装款式、版型、面料质感、颜色与图案，不得改款、不得替换图案、不得添加未提供的 logo。");

    return lines.join("\n");
}
```

**关键模板（代码原文）**：

<sub>`dress-wear-set.ts:59` · `（模块顶层）`</sub>

```text
生成服装上身效果的主图：真人模特穿着该服装，正面或微侧 3/4 视角，完整呈现版型、长度与面料垂感；保留上传图里的服装颜色、印花、领口与廓形等细节，不得改款。
```

<sub>`dress-wear-set.ts:66` · `（模块顶层）`</sub>

```text
生成生活方式种草图：模特在真实场景中穿着该服装（通勤街头、居家或咖啡馆），带自然动作与生活氛围，光线柔和；服装细节与上传图一致，画面不出现其他品牌标识。
```

<sub>`dress-wear-set.ts:80` · `（模块顶层）`</sub>

```text
生成尺码图：干净背景上的服装平铺或正面展示，配合尺码表版式；尺码数字与文字必须清晰可读、保留用户提供的尺码文字，不得编造未给出的尺码。
```

<sub>`dress-wear-set.ts:73` · `（模块顶层）`</sub>

```text
生成卖点图：以服装细节特写（面料纹理、走线、拉链、内里、五金）为主画面，配合版式化留白展示卖点信息；不得虚构商品信息里没有的功能。
```

<sub>`dress-wear-set.ts:98` · `（模块顶层）`</sub>

```text
生成高级 A+ 模块：宽幅生活方式构图，模特与服装为主体，模块内预留标题与利益点文本区，整体按品牌主色与字体风格统一。
```

<sub>`dress-wear-set.ts:87` · `（模块顶层）`</sub>

```text
生成白底主图：纯白背景、无阴影干扰，服装平铺或隐形模特展示，边缘干净、颜色准确，构图居中留白，符合电商主图规范。
```

<sub>`dress-wear-set.ts:119` · `（模块顶层）`</sub>

```text
生成自定比例 A+ 模块：按用户选择的比例构图，主体居中、四周留出安全边距，避免文字压到模特脸部与服装关键细节。
```

<sub>`dress-wear-set.ts:410` · `target`</sub>

```text
严格保持上传图中的服装款式、版型、面料质感、颜色与图案，不得改款、不得替换图案、不得添加未提供的 logo。
```

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- 按 coverList 逐项生成，每项独立任务与独立重试；批量入库时保留每张对应的 cover 元数据。
- 品牌基因与平台参数进入 fields 参与指纹，改动品牌即产生新快照，不会复用旧结果冒充。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/dress-suite.tsx` | `DressSuiteWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/dress-wear-set.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/dress-wear-set.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/02-dress-wear-set.md` | 原站实测布局/控件/验收 |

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

- 平台规范是硬约束，模型不保证 100% 合规，需在结果侧提示“待人工复核白底纯度/占比”。
- 服装细节图容易过度锐化，需在提示词中限制锐化程度。

**相关测试**：`web/src/features/tools/adapters/dress-wear-set.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 多角度服装图&搭配图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 最多上传5张图，10M以内，384*384~4096*4096
- 或试试这些
- 商品信息
- AI分析
- 向导
- 0 / 2500
- 品牌与合规（可选）
- 智能品牌基因
- 智能主色、智能字体风格
- 智能合规检查
- 未选择敏感词库
- ·
- 未选择替换词库
- 模型选择
- LF智能模型 G-2.5 Sunburst
- NEW

