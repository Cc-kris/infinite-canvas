# 30｜商品预览效果 `MATERIAL_UPPER_BODY`

> 替换上装材质并保留版型

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/material-upper-body` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `dress` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/material-preview.tsx` |
| 字段数 | 7 |

## 1. 功能介绍

**一句话**：替换上装材质并保留版型。

**使用场景**：只看上装材质效果（换面料、换颜色）判断款式表现，不需要完整试衣。

**交互定位**：上装与材质分类联动；抠图开关和数量配置；补充工具

**主操作路径**（取自 page-spec §4）：

1. 上传上装
1. 确认抠图
1. 选材质大类/子类
1. 生成
1. 检查纹理和版型
1. 保存

**输入**：`categoryIds`, `categoryName`, `imageName`, `imageUrl`, `isMatting`, `outputNum`, `subType`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 上装图片
2. 材质类目
3. 抠图开关
4. 数量
5. 换料结果

**布局骨架**：试衣工作区：顶部分步条、左服装/模特输入、右试穿结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`ImageResultGrid`

**响应式**：≤1199px 服装画廊置上；≤767px 双列服装卡，单品配置逐项展开。

**本工具布局要点**：

- 左侧为商品图上传、类目/子类型选择、是否抠图与输出数量；中间为商品画布；右侧为材质预览结果。
- 类目（categoryIds/categoryName）决定可用材质库范围。

**控件清单**（来自原站实测）：

- 字段 categoryIds/categoryName/subType/isMatting/outputNum
- 只处理上装材质，保留版型

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`GarmentTabs + GarmentMaskUploader + ModelPosePicker`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

类目选择联动子类；isMatting 开启时先预览上装蒙版；换图清类目相关结果但可保留材质；缺材质类目禁用生成。

**草稿与任务绑定**：

- 专用组件：`GarmentTabs + GarmentMaskUploader + ModelPosePicker`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:MATERIAL_UPPER_BODY`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 本工具产出“预览效果”，不承诺成片质量：材质替换保留版型，允许简化细节。
- isMatting 控制是否先抠图；未抠图时背景会参与材质推断，影响准确性。
- subType 细分上装类型（T 恤/衬衫/外套），影响材质先验。

**字段契约**（7 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `categoryIds` | — |
| `categoryName` | — |
| `imageName` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `isMatting` | — |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `subType` | — |

## 4. 提示词

**事实**：`MATERIAL_UPPER_BODY` 源码中共 4 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 材质预览提示词：保持版型轮廓与结构线，替换面料质感（纹理、光泽、厚度）与颜色。
- 面料描述要具体：克重、织法、表面处理（磨毛/涂层/水洗）。
- 允许简化褶皱细节，但不得改变领型与袖型。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`material-preview.ts:54` · `productPrompt()`</sub>

```ts
function productPrompt(product: string, isMatting: boolean): string {
    const source = isMatting
        ? "First isolate the main artwork/pattern from the reference image and drop its background."
        : "Use the whole reference image as-is, including its background.";
    return `Product mockup: print the reference artwork onto a ${product}. ${source} Keep the artwork's design, colors and proportions unchanged, wrap it naturally to the product surface with realistic fabric/material, lighting and shadows. Clean e-commerce product photo, single product, plain studio background.`;
}
```

**关键模板（代码原文）**：

<sub>`material-preview.ts:58` · `productPrompt`</sub>

```text
Product mockup: print the reference artwork onto a ${product}. ${source} Keep the artwork's design, colors and proportions unchanged, wrap it naturally to the product surface with realistic fabric/material, lighting and shadows. Clean e-commerce product photo, single product, plain studio background.
```

<sub>`material-preview.ts:56` · `productPrompt`</sub>

```text
First isolate the main artwork/pattern from the reference image and drop its background.
```

<sub>`material-preview.ts:57` · `productPrompt`</sub>

```text
Use the whole reference image as-is, including its background.
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `t-shirt、马克杯、手提包、毛毯` — `material-preview.ts:5`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，单图输入；输出按 outputNum 多候选。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/material-preview.tsx` | `MaterialPreviewWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/material-preview.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/30-material-upper-body.md` | 原站实测布局/控件/验收 |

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

- 材质替换容易把版型也改掉，需要强轮廓约束。
- 深色面料纹理在低分辨率输出下几乎不可见。

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


