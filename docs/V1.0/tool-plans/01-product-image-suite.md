# 01｜商品套图 `PRODUCT_IMAGE_SUITE`

> 一张商品图生成多视角白底图与实拍套图

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ecommerce-suite/product-image-suite` |
| 分类 | 电商套图（`ecommerce-suite`） |
| 布局族 | `suite` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/suite.tsx` |
| 字段数 | 2 |

## 1. 功能介绍

**一句话**：一张商品图生成多视角白底图与实拍套图。

**使用场景**：商家手里只有一张商品主图，需要在一次提交里铺满平台 A+ 详情图与主副图位，避免逐张反复调参。

**交互定位**：上传后选择套图组合；结果按视角分组，可单张重做或整组入库

**主操作路径**（取自 page-spec §4）：

1. 上传商品图
1. AI 分析并校对商品信息
1. 配置品牌/合规
1. 选择模型品质
1. 配置 A+ 与主副图
1. 核对总张数
1. 开始生成
1. 按组查看/下载/重做/保存资产

**输入**：`imageUrl`, `outputNum`

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 商品图上传与 AI 分析
2. 品牌与合规
3. 模型/品质
4. A+ 图设置
5. 主副图设置
6. 整组结果

**布局骨架**：多结果套图工作区：左配置、右侧 2×2 结果网格与整组状态条

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`ImageResultGrid`

**响应式**：≤1199px 成果槽横向滚动且配置在上；≤767px 分步 Tab 为“上传/分镜/结果”，保留当前步骤草稿。

**本工具布局要点**：

- 左侧四段折叠配置：上传与 AI 分析 / 品牌与合规 / 模型与品质 / A+ 与主副图设置；折叠而非分页，保证一屏能看到全部选择。
- 右侧 2×2 成果槽 + 整组状态条，槽位按视角/版式固定顺序排布，空槽显示占位而不是消失，避免结果错位。

**控件清单**（来自原站实测）：

- 商品图支持本地上传、作品库、商品库
- 商品信息 0/2500，AI 分析/向导
- 品牌基因控制主色和字体风格，合规区选择敏感词库和替换词库
- 模型 LF G-2.5 Sunburst，1K/2K/4K，低至最大品质
- A+ 单选高级/手机/普通/自定比例并设张数和排版
- 主副图多选卖点/白底/场景/特写/特写白底并分别设张数
- 比例 1:1、3:4、4:3、2:3、3:2

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`SuiteComposer + ModuleCountEditor + LayoutModeRadio + AssetResultGroups`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

切换 A+ 类型只改变 A+ 模块，不清空主副图多选；排版“每种排版生成一张/无文字模式”互斥；数量和排版共同重算预计产物；主副图与 A+ 可独立展开；修改品牌基因后新草稿标记 dirty，不能覆盖已生成结果。

**草稿与任务绑定**：

- 专用组件：`SuiteComposer + ModuleCountEditor + LayoutModeRadio + AssetResultGroups`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:PRODUCT_IMAGE_SUITE`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- A+ 类型切换只重算 A+ 模块，不清空主副图多选；主副图与 A+ 两个模块可独立展开、独立 dirty。
- 产物数 = 主副图各类型张数之和 + A+ 排版张数；数量与排版互斥选项共同参与预计产物计算，提交前必须显示在按钮旁。
- 商品信息上限由 PRODUCT_IMAGE_SUITE_MAX_PRODUCT_INFO 常量约束，超长在输入框旁就地报错，不吞字符。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先上传商品图（jpg / png / webp，10M 以内）。`
- `商品信息最多 ${PRODUCT_IMAGE_SUITE_MAX_PRODUCT_INFO} 字，当前 ${config.productInfo.length} 字。`
- `当前没有可用的图片模型，请先在设置里配置模型频道。`
- `请至少选择一个生成类型：A+ 图或主副图。`
- `请先上传可用的商品图。`
- `该单元还没有提交过，不能重试。`

**字段契约**（2 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |

## 4. 提示词

**事实**：`PRODUCT_IMAGE_SUITE` 源码中共 18 条字符串级提示词/指令，去噪后下表保留 5 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 按“套图单元”组织：一个单元 = 一个视角/版式 × 一种底色策略（白底或场景）× 是否带文案。
- 文案版式单独成段描述（标题层级、字号相对大小、留白），避免模型把文案当画面内容重绘。
- 白底单元额外强调纯白背景、无投影残留、商品边缘不发灰；场景单元强调与商品品类一致的布景与光线。
- 所有单元共享同一段“商品事实描述”（类目、颜色、材质、卖点），保证多张图同一件商品不漂移。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`product-image-suite.ts:405` · `buildSuiteUnitPrompt()`</sub>

```ts
export function buildSuiteUnitPrompt(
    config: SuiteConfig,
    input: { plan: SuiteModulePlan; index: number; layoutId?: string }
```

**关键模板（代码原文）**：

<sub>`product-image-suite.ts:416` · `buildSuiteUnitPrompt`</sub>

```text
保持商品本体形状、颜色、材质纹理、logo 与文字标识不变，不得臆造未出现的配件或赠品。
```

<sub>`product-image-suite.ts:415` · `buildSuiteUnitPrompt`</sub>

```text
基于上传的商品图生成 ${kindText}。
```

<sub>`product-image-suite.ts:447` · `font`</sub>

```text
合规检查：已选择敏感词库与替换词库，命中敏感词时按替换词库改写文案，不出现绝对化用语与医疗功效承诺。
```

<sub>`product-image-suite.ts:452` · `retrySuiteUnit`</sub>

```text
原提交使用的渠道或模型已不在本机配置中，请恢复后再重试。
```

<sub>`product-image-suite.ts:258` · `suiteUnitResultFromTask`</sub>

```text
上游返回成功但没有可用的图片结果，请按同一快照重试。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `无文字模式：画面不出现任何文字、水印或 logo。` — `product-image-suite.ts:396`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- 套图在适配器中展开为 N 个 unit（视角 × 版式），逐 unit 走 image 任务，结果按 group 聚合回填。
- 组内任一 unit 失败只重试该 unit（retrySuiteUnit），已成功槽位不重复生成，整组状态由 summarizeSuiteRun 汇总。
- 原图变更后整组结果置为 stale，需重新生成才算当前结果；不做“部分旧部分新”的静默混合。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/suite.tsx` | `ProductImageSuiteWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/product-image-suite.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/product-image-suite.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/01-product-image-suite.md` | 原站实测布局/控件/验收 |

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

- 单元数随主副图与 A+ 组合快速增长，费用与耗时要预估并在提交前明示。
- 白底单元与场景单元混排时，模型容易把场景光带进白底图，需按单元独立提示而不是共用一段。

**相关测试**：`web/src/features/tools/adapters/product-image-suite.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 多视角白底商品&实拍图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，384*384 ~ 4096*4096，最大宽高比5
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
- 分辨率选择

