# 12｜色差修复 `FIX_COLOR`

> 修复商品色差和局部色彩异常

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/smart-edit/fix-color` |
| 分类 | 智能修图（`smart-edit`） |
| 布局族 | `repair` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/repair.tsx` |
| 字段数 | 7 |

## 1. 功能介绍

**一句话**：修复商品色差和局部色彩异常。

**使用场景**：买家秀与实物色差明显（偏黄/偏蓝），要按实物颜色校正整图色彩。

**交互定位**：选择修复区域，版本与分割结果可追溯

**主操作路径**（取自 page-spec §4）：

1. 上传色差图
1. 提供正确颜色参考/区域
1. 选择校正版本
1. 生成
1. 对比
1. 保存

**输入**：`fixColorSegUrl`, `fixColorUrl`, `imageName`, `imageResultUrl`, `imageSegUrl`, `imageUrl`, `version`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 色差源图与商品参考
2. 色彩区域/版本
3. 校正结果

**布局骨架**：修复工作区：左区域与版本参数、中央局部编辑器、右对比

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`

**响应式**：≤1199px 编辑器置上、参数在下；≤767px 画布适配屏宽，工具条横滑，涂抹需触控笔/手指。

**本工具布局要点**：

- 左侧为校正版本选择、参考颜色/参考图上传与区域限定；右侧为原图/校正图并排与色值取样器。
- 取样器可直接在原图取“应以这个颜色为准”的像素。

**控件清单**（来自原站实测）：

- 原站真实菜单“色差修复”对应 `/draw/color-diff-repair`，不是 `/draw/fix-color`
- 载荷含 fixColorSegUrl、fixColorUrl、imageSegUrl、version
- 页面按上传原图、校正参考/区域、版本选择、结果对比组织

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`RepairStepper + LayerTransformCanvas + MaskCanvas`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

区域分段变化只更新待修复 mask；版本切换重算预览并保留上一版；原图与校正参考缺一不可；失败保留原图、分段与版本。

**草稿与任务绑定**：

- 专用组件：`RepairStepper + LayerTransformCanvas + MaskCanvas`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:FIX_COLOR`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 原图与校正参考缺一不可：只有参考色/参考图才能定义“正确颜色”，否则禁用生成。
- version 记录校正版本，切换版本重算预览并保留上一版可回退。
- 失败保留原图、分段与版本，不丢失已做的人工调整。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `这张图片的本地数据已不可用，请重新上传`
- `参考图 1 是待校正的商品图，参考图 2 中白色区域是需要校正的色彩区域。`
- `请求尺寸 ${input.size} 不合法：需为 ${FIX_COLOR_OUTPUT_STEP} 的倍数、边长不超过 ${maxEdge}、像素数在 ${minPixels}~${maxPixels} 之间`

**字段契约**（7 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `fixColorSegUrl` | ColorPicker+hex 文本；#RRGGBB/#RRGGBBAA |
| `fixColorUrl` | ColorPicker+hex 文本；#RRGGBB/#RRGGBBAA |
| `imageName` | — |
| `imageResultUrl` | — |
| `imageSegUrl` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `version` | — |

## 4. 提示词

**事实**：`FIX_COLOR` 源码中共 13 条字符串级提示词/指令，去噪后下表保留 8 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 色差修复提示词：以参考色/参考图为准，把目标区域色相与白平衡校正到一致，其余区域保持不变。
- 强调保留光影与材质：只改色彩关系，不改明暗结构与纹理。
- 多区域分别校正时，要求各区域独立锚点，避免全局色温被拉偏。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`fix-color.ts:404` · `composeFixColorFields()`</sub>

```ts
export function composeFixColorFields(
    snapshot: FixColorSnapshot,
    urls: { imageUrl: string; imageSegUrl: string }
```

<sub>`fix-color.ts:60` · `buildFixColorPrompt()`</sub>

```ts
export function buildFixColorPrompt(snapshot: FixColorSnapshot): string {
    const version = getFixColorVersion(snapshot.version);
    const region = normalizeColorHex(snapshot.regionColor)?.hex ?? snapshot.regionColor;
    const target = normalizeColorHex(snapshot.targetColor)?.hex ?? snapshot.targetColor;
    const delta = describeColorDelta(colorDeltaE(region, target));
    return [
        `参考图 1 是待校正的商品图，参考图 2 中白色区域是需要校正的色彩区域。`,
        `把参考图 2 白色区域内偏向 ${region} 的颜色校正到参考色 ${target}（${delta}）。`,
        `${version.instruction}。`,
        `只修改白区内的颜色，保持商品轮廓、文字、logo、纹理与背景不变，不新增或删除任何元素，输出与原图相同尺寸。`,
    ].join("");
}
```

**关键模板（代码原文）**：

<sub>`fix-color.ts:67` · `buildFixColorPrompt`</sub>

```text
把参考图 2 白色区域内偏向 ${region} 的颜色校正到参考色 ${target}（${delta}）。
```

<sub>`fix-color.ts:69` · `buildFixColorPrompt`</sub>

```text
只修改白区内的颜色，保持商品轮廓、文字、logo、纹理与背景不变，不新增或删除任何元素，输出与原图相同尺寸。
```

<sub>`fix-color.ts:111` · `（模块顶层）`</sub>

```text
只修补选定区域内的局部色彩异常（反光、阴影、污渍导致），边缘与原图自然过渡，不产生拼接痕迹
```

<sub>`fix-color.ts:99` · `（模块顶层）`</sub>

```text
只把选定区域的颜色对齐到目标参考色，保留原有明暗层次与材质纹理，不动其他区域
```

<sub>`fix-color.ts:105` · `（模块顶层）`</sub>

```text
按选定区域的平均偏色做中和校正，消除整体偏黄/偏蓝/偏绿，保持商品本色
```

<sub>`fix-color.ts:110` · `（模块顶层）`</sub>

```text
只修补局部色彩异常（反光、污点引起的异色），边界自然过渡
```

<sub>`fix-color.ts:104` · `（模块顶层）`</sub>

```text
按区域平均偏色做整体中和，适合整片偏黄/偏蓝的拍摄色差
```

<sub>`fix-color.ts:98` · `（模块顶层）`</sub>

```text
只把涂抹区域的颜色对齐到目标色，保留原明暗与材质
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

- image 任务，参考图作为第二张 reference 提交；结果与原图逐像素对比供验收。
- 单结果工具，一次一版；多次校正按版本链保存。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/repair.tsx` | `FixColorWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/fix-color.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/fix-color.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/12-fix-color.md` | 原站实测布局/控件/验收 |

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

- 整体偏色与局部色差混在一起时，全局校正会连带改掉正常区域。
- 不同显示器色彩管理差异会导致“看起来还是不对”，需固定 sRGB 口径。

**相关测试**：`web/src/features/tools/adapters/fix-color.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


