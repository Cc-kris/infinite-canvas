# 33｜场景迁移 `SCENE_TRANSFER`

> 把商品迁移到参考场景风格

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/scene-transfer` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `scene` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/scene.tsx` |
| 字段数 | 4 |

## 1. 功能介绍

**一句话**：把商品迁移到参考场景风格。

**使用场景**：有一张喜欢的场景风格图，想把自家商品放进同样的场景氛围里。

**交互定位**：商品图+风格参考图双输入，相似度连续调节；补充工具

**主操作路径**（取自 page-spec §4）：

1. 上传商品
1. 上传场景风格图
1. 确认商品分段
1. 调相似度
1. 生成
1. 对比保存

**输入**：`imageStyleUrl`, `imageUrl`, `segImageUrl`, `similarity`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 商品图
2. 场景风格参考图
3. 相似度
4. 迁移结果

**布局骨架**：场景工作区：左商品/场景配置、中央场景模板、右结果网格

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`ImageResultGrid`

**响应式**：≤1199px 场景在上、参数在下；≤767px 场景横滑、结果单列。

**本工具布局要点**：

- 左侧为商品图、风格参考图、相似度（similarity）与分割图；中间为双图对照；右侧为迁移结果。
- 相似度滑杆从“只借氛围”到“贴近参考构图”，两端语义差异要在标签上写清。

**控件清单**（来自原站实测）：

- 字段 imageStyleUrl、imageUrl、segImageUrl、similarity
- 核心是商品与风格双输入，区别于 PRODUCT_SCENE 的文字场景裂变

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`SceneLayerComposer + SimilarityControl + SceneVariantGrid`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

风格参考加载后显示预览；相似度只影响场景风格保留程度；商品分段可预览重算；任一图缺失禁用生成。

**草稿与任务绑定**：

- 专用组件：`SceneLayerComposer + SimilarityControl + SceneVariantGrid`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:SCENE_TRANSFER`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- imageStyleUrl 提供风格，imageUrl 提供商品；两者缺一不可。
- segImageUrl 用于隔离商品区域，避免风格迁移污染商品颜色。
- similarity 参与指纹，调参即新快照。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请上传或选择场景风格参考图（字段 imageStyleUrl）`
- `提示词缺少 similarity=${similarity}% 的真实约束`
- `商品图缺少可提交的引用（需要 http(s) 链接或本地资产 ID）`
- `当前部署的可执行能力为空：图像渠道未配置`

**字段契约**（4 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageStyleUrl` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `segImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `similarity` | — |

## 4. 提示词

**事实**：`SCENE_TRANSFER` 源码中共 28 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 迁移提示词：只迁移场景的空间结构、光线与色调，商品本体保持原样（颜色、材质、logo）。
- 相似度低时允许自由布景，相似度高时要求构图与参考图近似。
- 禁止把参考图中的商品/人物带进来。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`scene-transfer.ts:224` · `buildTransferPrompt()`</sub>

```ts
export function buildTransferPrompt(values: SceneTransferValues, segmentation: TransferSegmentation): string {
    const similarity = clampSimilarity(values.similarity);
    return [
        "把商品迁移到参考场景风格中，输出一张可直接商用的商品场景图。",
        ...describeTransferReferences({ segmentation: segmentation.provided }),
        `场景风格保留强度 similarity = ${similarity}%（0% 只借一点氛围，100% 几乎完全贴合参考场景）。`,
        segmentation.provided
            ? "按分割图边界分离商品与背景，不改变商品本体。"
            : "没有分割图时不要假设已经分割，只做整图级迁移，并保持商品边界自然。",
        "不要添加参考图里不存在的文字、水印或道具；商品保持可识别的真实外观。",
    ].join("\n");
}
```

**关键模板（代码原文）**：

<sub>`scene-transfer.ts:229` · `buildTransferPrompt`</sub>

```text
场景风格保留强度 similarity = ${similarity}%（0% 只借一点氛围，100% 几乎完全贴合参考场景）。
```

<sub>`scene-transfer.ts:232` · `buildTransferPrompt`</sub>

```text
没有分割图时不要假设已经分割，只做整图级迁移，并保持商品边界自然。
```

<sub>`scene-transfer.ts:227` · `buildTransferPrompt`</sub>

```text
把商品迁移到参考场景风格中，输出一张可直接商用的商品场景图。
```

<sub>`scene-transfer.ts:231` · `buildTransferPrompt`</sub>

```text
按分割图边界分离商品与背景，不改变商品本体。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `）； * - services/api/tools/gateway.ts 的 TOOL_ADAPTER_TABLE.SCENE_TRANSFER * （kind=image / requiresReferences=true / promp` — `scene-transfer.ts:8`
- `第 1 张参考图 = 商品图：保留商品本体的形态、材质、logo、纹理与颜色，不得改写商品` — `scene-transfer.ts:211`
- `第 3 张参考图 = 商品分割图：商品按该分割边界保留，其余区域完全替换为参考场景` — `scene-transfer.ts:215`
- `未提供商品分割图：本地没有分割服务，不会用商品原图冒充 segImageUrl` — `scene-transfer.ts:200`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references = [商品图, 风格图]，可加分割图；输出与原商品图同尺寸。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/scene.tsx` | `SceneTransferWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/scene-transfer.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/scene-transfer.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/33-scene-transfer.md` | 原站实测布局/控件/验收 |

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

- 高相似度时常把参考图的物体“复制”进来。
- 风格强的参考图会污染商品色调。

**相关测试**：`web/src/features/tools/adapters/scene-transfer.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


