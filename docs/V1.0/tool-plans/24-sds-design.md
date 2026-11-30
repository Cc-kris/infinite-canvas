# 24｜素材贴合 `SDS_DESIGN`

> 把素材贴合到商品表面

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/sds-design` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `pod` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/pod.tsx` |
| 字段数 | 5 |

## 1. 功能介绍

**一句话**：把素材贴合到商品表面。

**使用场景**：把设计素材（图案/logo）贴合到商品表面（杯子、包装、布料），要跟随曲面变形。

**交互定位**：商品与素材多选；贴合对象和输出预览一一对应

**主操作路径**（取自 page-spec §4）：

1. 上传图案
1. 选产品
1. 选颜色
1. 调整图案位置大小
1. 生成
1. 检查曲面贴合
1. 保存

**输入**：`imageList`, `imageName`, `imageUrl`, `materialList`, `productId`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 素材上传
2. 产品选择
3. 颜色选择
4. 素材操作画布
5. 贴合结果

**布局骨架**：POD 工作区：左风格与素材、中央模板/平铺预览、右结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`ImageResultGrid`

**响应式**：≤1199px 图层移到底部；≤767px 图层/属性/预览三 Tab，选中态保持同步。

**本工具布局要点**：

- 左侧为素材上传、产品选择、颜色选择；中间为素材操作画布（位置/缩放/旋转）；右侧为贴合结果。
- 素材列表与结果一一对应，多素材时按顺序生成。

**控件清单**（来自原站实测）：

- 上传素材
- 选择产品
- 选择颜色
- 素材操作用于位置/缩放/旋转
- 载荷 imageList/materialList/productId
- 20算力仅作证据不复制计费

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`PodMaterialForm + TilingPresetSelect + ProductPlacementCanvas`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

产品改变替换承载模型/产品图层并重新计算可贴区域；颜色只改产品颜色；素材变换不影响产品层；缺素材或产品时禁用生成。

**草稿与任务绑定**：

- 专用组件：`PodMaterialForm + TilingPresetSelect + ProductPlacementCanvas`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:SDS_DESIGN`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- imageList/materialList/productId 三组输入共同决定贴合目标；缺产品即无法定义曲面。
- 素材变换参数随任务提交，结果按素材顺序回填。
- 贴合结果不覆盖原素材，保留可再编辑的图层参数。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `商品：参考图第 1 张为商品底图，商品 ID：${values.product?.assetId ?? "未选择"}`
- `请先选择/上传商品图。`
- `请至少上传 1 个素材。`
- `当前网关不支持按任务重试。`

**字段契约**（5 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageList` | — |
| `imageName` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `materialList` | — |
| `productId` | — |

## 4. 提示词

**事实**：`SDS_DESIGN` 源码中共 19 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 贴合提示词：素材按商品曲面透视变形、边缘随曲率弯曲、印刷质感（哑光/亮面）与商品材质一致。
- 禁止素材溢出到商品之外，禁止改变素材图案内容。
- 光照：素材亮度随商品表面受光变化，不出现“贴纸平光”。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`sds-design.ts:504` · `buildSdsPrompt()`</sub>

```ts
export function buildSdsPrompt(values: SdsValues): string {
    const count = sdsExpectedOutputCount(values);
    const lines: string[] = [
        "素材贴合任务（SDS_DESIGN）",
        sdsProductLine(values),
        sdsColorLine(values.colorId),
        `素材数量：${count}（输出 ${count} 张，与素材一一对应，不合并、不遗漏）`,
        ...values.materials.map((material, index) => sdsPlacementLine(material, index)),
        "要求：保持商品本体的形状、材质纹理、光泽、褶皱和背景不变，只把素材按上述位置、缩放与旋转贴合到商品表面；",
        "素材纹理需随商品表面透视与光影变化，边缘自然过渡，不出现溢出、拉伸或重复接缝；",
        "每张输出只包含对应素材；不要改变商品颜色以外的其他细节。",
    ];
    return lines.join("\n");
}
```

<sub>`sds-design.ts:244` · `prompt()`</sub>

```ts
const prompt = input.prompt ?? "";
    if (values.product && !prompt.includes(values.product.assetId)) problems.push("商品 ID 未进入提示词");
    if (!prompt.includes(sdsColorOption(values.colorId).label)) problems.push("颜色未进入提示词");
    if (!prompt.includes(`输出 ${count}
```

**关键模板（代码原文）**：

<sub>`sds-design.ts:512` · `buildSdsPrompt`</sub>

```text
要求：保持商品本体的形状、材质纹理、光泽、褶皱和背景不变，只把素材按上述位置、缩放与旋转贴合到商品表面；
```

<sub>`sds-design.ts:510` · `buildSdsPrompt`</sub>

```text
素材数量：${count}（输出 ${count} 张，与素材一一对应，不合并、不遗漏）
```

<sub>`sds-design.ts:514` · `buildSdsPrompt`</sub>

```text
每张输出只包含对应素材；不要改变商品颜色以外的其他细节。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `暂无生成结果图：在左侧上传素材并选择商品后提交。` — `sds-design.ts:428`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references 含商品图与素材图；输出与商品图同尺寸。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/pod.tsx` | `SdsDesignWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/sds-design.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/sds-design.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/24-sds-design.md` | 原站实测布局/控件/验收 |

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

- 圆柱面（杯子）两端拉伸最明显，需要更强透视约束。
- 深色商品上浅色素材容易发灰。

**相关测试**：`web/src/features/tools/adapters/sds-design.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 素材贴合
- 上传精美素材，一键贴合到商品预览效果，极大提高测款效率
- 上传素材
- 产品
- 选择产品进行素材贴合
- 选择颜色
- 素材操作
- 立即生成
- 生成结果
- 优秀案例
- 历史记录
- 暂无生成结果图
- 快在左侧操作素材贴合吧~

