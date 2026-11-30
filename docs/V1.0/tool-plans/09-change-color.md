# 09｜一键换色 `CHANGE_COLOR`

> 对选中商品区域换色

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/smart-edit/change-color` |
| 分类 | 智能修图（`smart-edit`） |
| 布局族 | `color` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/color.tsx` |
| 字段数 | 16 |

## 1. 功能介绍

**一句话**：对选中商品区域换色。

**使用场景**：只需给商品某个部件换色（衣身换色但 logo/纽扣保留），并希望光影过渡自然。

**交互定位**：区域选择→目标色→光照/重绘选项→对比

**主操作路径**（取自 page-spec §4）：

1. 上传整套商品图
1. 从商品图/参考图提色
1. 选择部位
1. 为每色生成预览
1. 批量生成
1. 按颜色分组检查整套一致性

**输入**：`adjustLight`, `colorParams`, `coverList`, `doInpaint`, `imageFormat`, `imageHeight`, `imageMaskUrl`, `imageName`, `imageSegUrl`, `imageSize` 等

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 批量图片上传
2. 颜色选择
3. 换色部位
4. 品质
5. 整套结果

**布局骨架**：色彩工作区：左配置、中央原图/结果对比、底部套图缩略图

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`、`InteractiveCanvas / PropertyInspector`

**响应式**：≤1199px 预览在上；≤767px 换色/场景/文案按手风琴分组，底部固定提交。

**本工具布局要点**：

- 左侧为图片列表、颜色选择（预设色板 + 自定义）与 adjustLight 光照补偿；画布上可直接点选目标区域。
- 多图列表支持批量应用同一颜色，缩略图显示待处理标记。

**控件清单**（来自原站实测）：

- 颜色来源含商品图提色、历史使用颜色、参考图批量上传（最多25张）
- 本次方案显示参考图数
- 换色部位文本 0/50
- 常用部位全身/上装/下装/鞋面/鞋底/包身/包带/外壳/瓶身/表带
- 品质低/中/高

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`ColorReferencePicker + RegionPresetInput + AdjustmentSliderGroup + VariantGrid`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

参考图加入即生成独立颜色方案，删除参考图同步移除方案；点击常用部位写入部位字段但可继续编辑；整套图共享方案，单图可重跑；没有有效图片或颜色方案时禁用生成。

**草稿与任务绑定**：

- 专用组件：`ColorReferencePicker + RegionPresetInput + AdjustmentSliderGroup + VariantGrid`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:CHANGE_COLOR_V2`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 支持整图换色与区域换色：区域模式依赖 imageSegUrl/imageMaskUrl，缺蒙版时退化为整图并提示。
- doInpaint 决定是否对换色边缘做重绘修复；关闭时结果更“干净”但接缝可能生硬。
- colorParams 记录色相/明度/饱和调整量，参与指纹，改色即新快照。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请选择颜色或上传颜色参考图提色。`
- `请先上传可用的图片。`
- `提示词缺少细调项：${token}`

**字段契约**（16 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `adjustLight` | — |
| `colorParams` | ColorPicker+hex 文本；#RRGGBB/#RRGGBBAA |
| `coverList` | — |
| `doInpaint` | — |
| `imageFormat` | — |
| `imageHeight` | — |
| `imageMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `imageName` | — |
| `imageSegUrl` | — |
| `imageSize` | — |
| `imageTagData` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `imageWidth` | — |
| `images` | — |
| `name` | — |
| `sourceImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |

## 4. 提示词

**事实**：`CHANGE_COLOR` 源码中共 38 条字符串级提示词/指令，去噪后下表保留 7 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 换色只描述目标颜色与保留项（logo、五金、印花、拉链），不描述款式。
- 强调材质决定表现：棉、丝绸、皮革、金属在同一色值下高光与反射完全不同，提示词需带材质线索。
- adjustLight 打开时追加“整体光照与白平衡保持不变，仅色相位移”，防止整体偏色。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`change-color.ts:95` · `buildChangeColorPrompt()`</sub>

```ts
export function buildChangeColorPrompt(values: ChangeColorValues, source: ChangeColorSourceAsset): string {
    const hex = normalizeHex(values.targetColor) ?? "";
    const rgb = hex ? `rgb(${[1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)).join(", ")})` : "";
    const region = regionDescriptor(values);
    const lines: string[] = [];

    lines.push(`只对图中的「${region}」做换色：把该区域的颜色改为 ${hex}${rgb ? `（${rgb}）` : ""}，保持原有明暗过渡、褶皱、纹理与材质反光。`);
    if (values.doInpaint) {
        lines.push("局部重绘已开启：只重绘蒙版覆盖的像素，蒙版外的一切保持不变。");
    } else {
        lines.push("只做颜色替换，不重绘、不新增或删除任何物体。");
    }
    lines.push("未选中的区域、背景、人物皮肤与五官保持完全不变；不要改变构图、视角、比例与阴影方向。");
    lines.push(values.removeNoise ? "去除杂色：清除原颜色残留的边缘杂边与色溢，色块边缘干净。" : "保留原色中的细微色差与噪点，不做额外去杂色。");

    if (values.adjustment.hue || values.adjustment.saturation || values.adjustment.brightness || values.adjustment.contrast) {
        lines.push(
            [
                "换色后做如下细调（相对新颜色）：",
                `色调 ${values.adjustment.hue >= 0 ? "+" : ""}${values.adjustment.hue}°`,
                `饱和度 ${values.adjustment.saturation >= 0 ? "+" : ""}${values.adjustment.saturation}`,
                `亮度 ${values.adjustment.brightness >= 0 ? "+" : ""}${values.adjustment.brightness}`,
                `对比度 ${values.adjustment.contrast >= 0 ? "+" : ""}${values.adjustment.contrast}`,
                "；细调只作用于换色区域。",
            ].join(""),
        );
    } else {
        lines.push("颜色细调保持默认（色调 0、饱和度 0、亮度 0、对比度 0）。");
    }

    if (values.light.enabled) {
        lines.push(`光影优化强度 ${values.light.strength}/100：让新颜色与原图光照方向、高光与阴影自然一致。`);
    } else {
        lines.push("光影优化关闭：沿用原图光照，不额外重打光。");
    }
    lines.push(values.light.edge ? "边缘优化开启：色块与相邻区域的交界过渡自然、不出现硬边或锯齿。" : "边缘优化关闭：不做额外边缘柔化。");
    lines.push(values.light.edgeRepair ? "颜色边缘修复开启：修掉换色边缘的溢色与白边。" : "颜色边缘修复关闭：不做边缘溢色修复。");
    if (values.light.balance !== 0) {
        lines.push(`色彩平衡 ${values.light.balance > 0 ? "+" : ""}${values.light.balance}：正值偏暖、负值偏冷，仅作用于换色区域。`);
    }
    lines.push(`曲线：${curveDescriptor(values.light.curve)}。`);
    if (values.light.curve !== "linear") {
        lines.push("曲线仅影响换色区域的明暗响应，不改变整体白平衡。");
    }

    lines.push(`源图：${source.name ?? source.assetId}（${source.width ?? 0}×${source.height ?? 0}）。`);
    lines.push("输出：与原图同尺寸、同构图的单张图片。");
    return lines.join("\n");
}
```

**关键模板（代码原文）**：

<sub>`change-color.ts:107` · `rgb`</sub>

```text
未选中的区域、背景、人物皮肤与五官保持完全不变；不要改变构图、视角、比例与阴影方向。
```

<sub>`change-color.ts:122` · `rgb`</sub>

```text
颜色细调保持默认（色调 0、饱和度 0、亮度 0、对比度 0）。
```

<sub>`change-color.ts:130` · `rgb`</sub>

```text
边缘优化开启：色块与相邻区域的交界过渡自然、不出现硬边或锯齿。
```

<sub>`change-color.ts:103` · `rgb`</sub>

```text
局部重绘已开启：只重绘蒙版覆盖的像素，蒙版外的一切保持不变。
```

<sub>`change-color.ts:108` · `rgb`</sub>

```text
去除杂色：清除原颜色残留的边缘杂边与色溢，色块边缘干净。
```

<sub>`change-color.ts:105` · `rgb`</sub>

```text
只做颜色替换，不重绘、不新增或删除任何物体。
```

<sub>`change-color.ts:141` · `rgb`</sub>

```text
输出：与原图同尺寸、同构图的单张图片。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `（参与指纹与快照，可审计），不做“UI 上有、请求里没有”的装饰字段； * - 蒙版作为额外参考图提交（模型能看到的真实像素证据）；` — `change-color.ts:38`
- `imageUrl / sourceImageUrl 必须指向同一张源图` — `change-color.ts:217`
- `曲线仅影响换色区域的明暗响应，不改变整体白平衡。` — `change-color.ts:137`
- `保留原色中的细微色差与噪点，不做额外去杂色。` — `change-color.ts:108`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务（可批量多图），references 随身图与分割图；结果与源图一一对应回填。
- 覆盖链：源图 → 换色结果，不覆盖原始资产。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/color.tsx` | `ChangeColorWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/change-color.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/change-color.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/09-change-color.md` | 原站实测布局/控件/验收 |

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

- 黑白灰商品换彩色时几乎必然丢失纹理层次，需要提示词加强纹理保留。
- 多 SKU 批量时容易出现色值漂移，需固定同一段颜色描述文本。

**相关测试**：`web/src/features/tools/adapters/change-color-v2.test.ts`、`web/src/features/tools/adapters/change-color.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 上传图片
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，分辨率：384*384 ~ 4096*4096，最大宽高比5
- 上传多张图片，开始批量套图换色
- 颜色选择
- 商品图提色
- 历史使用颜色
- 拖拽 或 点击批量上传 商品参考图
- 整张商品图作为换色参考 · 支持多选 · 最多 25 张 · 单张 10M 以内
- 本次换色方案 · 0 张参考图
- 换色部位
- 0 / 50
- 常用
- 全身
- 上装
- 下装
- 鞋面
- 鞋底

