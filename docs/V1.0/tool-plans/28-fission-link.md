# 28｜链接裂变 `FISSION_LINK`

> 从图片生成相似场景裂变结果

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/fission-link` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `scene` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/listing-fission.tsx` |
| 字段数 | 2 |

## 1. 功能介绍

**一句话**：从图片生成相似场景裂变结果。

**使用场景**：已有一张效果不错的商品图，要按链接批量裂变出相似场景的多个版本用于测试。

**交互定位**：单图输入和数量控制；与 PRODUCT_SCENE 区分，不混用契约

**主操作路径**（取自 page-spec §4）：

1. 粘贴图片 URL
1. 预览
1. 设数量
1. 生成
1. 保存场景变体

**输入**：`imageUrl`, `outputNum`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 参考图片/链接输入
2. 裂变数量
3. 场景变体结果

**布局骨架**：场景工作区：左商品/场景配置、中央场景模板、右结果网格

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`ImageResultGrid`

**响应式**：≤1199px 场景在上、参数在下；≤767px 场景横滑、结果单列。

**本工具布局要点**：

- 左侧为原图、裂变数量（主副图/A+ 分开计数）、A+ 配置与已选图；右侧为裂变结果网格。
- fissionCountMainSub 与 fissionCountAplus 分列，产物数相加显示。

**控件清单**（来自原站实测）：

- 补充工具，字段 imageUrl/outputNum
- 与 PRODUCT_SCENE 的场景描述/模型/相似度不同，本页只做基于单图链接的快速裂变

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`SceneLayerComposer + SimilarityControl + SceneVariantGrid`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

合法图片 URL 加载预览后才可提交；数量决定变体组；链接变化作废旧预览和结果；失败保留链接便于修正。

**草稿与任务绑定**：

- 专用组件：`SceneLayerComposer + SimilarityControl + SceneVariantGrid`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:FISSION_LINK`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- selectedImages 决定以哪几张为种子，未选择时默认首图。
- aplusConfig 控制 A+ 版式的裂变方向，与主副图裂变互不影响。
- 无 adapter 执行文件：裂变经通用图像链路执行，能力表声明与执行路径需保持一致。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请至少选择一张主副图作为裂变参考`
- `请至少选择一张 A+ 图作为生成参考`

**字段契约**（2 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |

## 4. 提示词

**事实**：`FISSION_LINK` 源码中共 6 条字符串级提示词/指令，去噪后下表保留 2 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 裂变提示词：保持商品主体与卖点信息不变，只变化场景、构图角度与氛围。
- 明确“同一商品”的身份锚点（颜色、材质、logo 位置），避免裂变出不同商品。
- 变化维度要可控：每张只改 1–2 个维度（背景/光线/角度），否则无法判断效果差异来源。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`listing-fission.ts:101` · `buildListingCopyPrompt()`</sub>

```ts
export function buildListingCopyPrompt(input: { title: string; sellingPoints: string[]; delivery: ListingFissionDelivery; link: number }
```

<sub>`listing-fission.ts:103` · `system()`</sub>

```ts
const system = "你是电商 Listing 文案编辑。只能改写用户提供的原标题与原卖点，不得编造参数、认证、价格、库存或功效；原文没有的信息不要写。输出与原文语言一致的 Listing 文案正文，包含标题与卖点描述，不要寒暄。";
    const user = [
        `请为第 ${input.link}
```

**关键模板（代码原文）**：

<sub>`listing-fission.ts:103` · `points`</sub>

```text
你是电商 Listing 文案编辑。只能改写用户提供的原标题与原卖点，不得编造参数、认证、价格、库存或功效；原文没有的信息不要写。输出与原文语言一致的 Listing 文案正文，包含标题与卖点描述，不要寒暄。
```

<sub>`listing-fission.ts:18` · `（模块顶层）`</sub>

```text
生成新文案、主副图和 A+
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

- image 任务批量提交，按数量逐张生成并聚合。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/listing-fission.tsx` | `ListingFissionWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/listing-fission.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/28-fission-link.md` | 原站实测布局/控件/验收 |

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

- 数量大时同质化严重，需要控制变化维度。
- A+ 与主副图混合裂变容易版式错配。

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


