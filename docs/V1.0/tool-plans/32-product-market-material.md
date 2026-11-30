# 32｜商品营销素材 `PRODUCT_MARKET_MATERIAL`

> 生成 A+ 与营销场景素材

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/product-market-material` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `suite` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/suite.tsx` |
| 字段数 | 15 |

## 1. 功能介绍

**一句话**：生成 A+ 与营销场景素材。

**使用场景**：为投放与详情页准备营销素材（A+ 模块、场景海报），需要多比例适配不同广告位。

**交互定位**：平台、销售地区、品牌、A+比例与模板组合；补充工具

**主操作路径**（取自 page-spec §4）：

1. 上传商品多图
1. 填信息/品牌
1. 选平台地区语言
1. 选 A+/营销比例
1. 生成
1. 按模块下载

**输入**：`APlusAspectRatio`, `aspectRatio`, `brandDNA`, `brandKey`, `brandName`, `coverList`, `images`, `isCustomAspectRatio`, `language`, `name` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 商品多图与信息
2. 品牌/平台/语言
3. A+与营销画幅
4. 营销素材结果

**布局骨架**：多结果套图工作区：左配置、右侧 2×2 结果网格与整组状态条

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`SizeRatioControl`、`ModelCapabilitySelect`、`ImageResultGrid`

**响应式**：≤1199px 成果槽横向滚动且配置在上；≤767px 分步 Tab 为“上传/分镜/结果”，保留当前步骤草稿。

**本工具布局要点**：

- 左侧为平台/语言/销售区域、品牌、比例（含自定义 A+ 比例）、品质与分辨率；右侧为素材网格。
- isCustomAspectRatio 打开时显示自定义宽高输入，并校验平台允许范围。

**控件清单**（来自原站实测）：

- 字段 APlusAspectRatio、aspectRatio、isCustomAspectRatio、platform、salesRegion、language、brandDNA、quality/resolution
- 与商品套图相比聚焦营销/A+，不设普通主副图组合

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`SuiteComposer + ModuleCountEditor + LayoutModeRadio + AssetResultGroups`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

平台切换过滤合法 A+ 比例；自定义比例展开尺寸；品牌DNA控制字体主色；语言与销售地区随任务快照；输出按营销模块分组。

**草稿与任务绑定**：

- 专用组件：`SuiteComposer + ModuleCountEditor + LayoutModeRadio + AssetResultGroups`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:PRODUCT_MARKET_MATERIAL`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- APlusAspectRatio 与 aspectRatio 分离：A+ 用专属比例，普通素材用通用比例。
- 品牌信息（brandDNA/brandKey/brandName）复用服装套图同一套品牌模型。
- 产物按“用途（A+/海报/主图）”分组，避免混在一起。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `该平台不支持这个 A+ 比例。`
- `请先上传可用的商品图。`
- `该屏还没有提交过，不能重试。`
- `该屏缺少原始提交记录，不能按原参数重试。`
- `当前网关不支持重试。`

**字段契约**（15 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `APlusAspectRatio` | — |
| `aspectRatio` | RatioCards/Select；仅 provider 返回比例 |
| `brandDNA` | — |
| `brandKey` | — |
| `brandName` | — |
| `coverList` | — |
| `images` | — |
| `isCustomAspectRatio` | — |
| `language` | — |
| `name` | — |
| `platform` | — |
| `provider` | — |
| `quality` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `resolution` | — |
| `salesRegion` | — |

## 4. 提示词

**事实**：`PRODUCT_MARKET_MATERIAL` 源码中共 19 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 营销素材提示词在商品描述之外增加“卖点层级”：主标题、副标题、三个支撑点，且每层字数受限。
- 版式约束前置：文字区占比、留白、视觉重心位置。
- 禁止生成具体价格与促销数字（合规风险），只保留占位文案。

**关键模板（代码原文）**：

<sub>`product-market-material.ts:673` · `language`</sub>

```text
保持商品本体形状、颜色、材质纹理、logo 与包装文字不变，不得臆造未出现的配件、赠品或参数。
```

<sub>`product-market-material.ts:135` · `findRegion`</sub>

```text
高级 A+ 详情页模块：宽幅整屏构图，商品为主视觉，左侧或上方预留标题与利益点文本区，整体按品牌主色与字体统一。
```

<sub>`product-market-material.ts:153` · `findRegion`</sub>

```text
自定比例 A+ 模块：按用户给定宽高构图，主体居中并留出安全边距，避免文字压住商品关键细节。
```

<sub>`product-market-material.ts:141` · `findRegion`</sub>

```text
普通 A+ 详情页模块：标准图文排版，一张主图配一段利益点文案区，背景干净，商品边缘清晰。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `手机端 A+ 模块：竖版构图，主体偏中上，文字区留白保证小屏可读，商品细节不被裁切。` — `product-market-material.ts:147`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务批量生成，按用途分组回填；输出尺寸按比例与分辨率计算。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/suite.tsx` | `ProductMarketMaterialWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/product-market-material.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/product-market-material.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/32-product-market-material.md` | 原站实测布局/控件/验收 |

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

- 多比例批量生成时文案换行不一致，视觉上不统一。
- 营销文案涉及广告法用语，需敏感词过滤。

**相关测试**：`web/src/features/tools/adapters/product-market-material.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


