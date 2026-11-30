# 03｜套图换色 `CHANGE_COLOR_V2`

> 对整套商品图执行一致换色

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ecommerce-suite/change-color-v2` |
| 分类 | 电商套图（`ecommerce-suite`） |
| 布局族 | `color` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/color-v2.tsx` |
| 字段数 | 2 |

## 1. 功能介绍

**一句话**：对整套商品图执行一致换色。

**使用场景**：同一款商品有多个颜色 SKU，需要对整套图统一换色，且颜色在所有视角上保持一致。

**交互定位**：先选套图，再在对比区统一预览；逐张微调不能破坏整组一致性

**主操作路径**（取自 page-spec §4）：

1. 上传整套商品图
1. 从商品图/参考图提色
1. 选择部位
1. 为每色生成预览
1. 批量生成
1. 按颜色分组检查整套一致性

**输入**：`imageName`, `imageUrl`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 批量图片上传
2. 颜色选择
3. 换色部位
4. 品质
5. 整套结果

**布局骨架**：色彩工作区：左配置、中央原图/结果对比、底部套图缩略图

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`InteractiveCanvas / PropertyInspector`

**响应式**：≤1199px 预览在上；≤767px 换色/场景/文案按手风琴分组，底部固定提交。

**本工具布局要点**：

- 左侧为套装列表 + 目标色选择（色板/取色器/自定义 HEX），右侧 2×2 对照网格，原图与换色图并排。
- 色板下方显示当前 SKU 的颜色名与色值，避免“选错色卡”的低级错误。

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

- 一次提交只产出一组（batchCapable=false）；换色基于整套图的共同色域，SKU 之间不能各自换不同色。
- 选色变更即把结果标记 stale，提示“颜色已改，需重新生成”，不允许把旧色结果当新色提交入库。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `当前环境不支持画布取样，请改用参考图方案`
- `图片读取失败（可能是跨域限制）`

**字段契约**（2 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageName` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |

## 4. 提示词

**事实**：`CHANGE_COLOR_V2` 源码中共 10 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 换色提示词只锁定“目标色相/明度/饱和度区间 + 需保留的固有色（金属件、logo、印花）”，不重新描述商品形状。
- 强调保留原有光影结构：高光与阴影的明暗关系不变，只替换色相，防止换色后立体感消失。
- 同一套装的多张图共用同一段颜色锚点描述，保证跨视角色差可控。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`change-color-v2.ts:106` · `composeColorV2Prompt()`</sub>

```ts
export function composeColorV2Prompt(input: ColorPromptInput): string {
    const area = regionLabel(input.region) || "商品主体";
    const quality = COLOR_QUALITY_LEVELS.find((item) => item.key === input.quality) ?? COLOR_QUALITY_LEVELS[1];
    const lines = [
        `对上传商品图「${input.imageName}」做换色：把${area}改成${describePlanColor(input.plan)}。`,
        "保持商品轮廓、结构、缝合线、材质纹理、Logo 位置、光照方向、投影与背景不变；不要增加或删除任何部件。",
        "整张图其余区域保持原样，输出一张与原图同构图、同视角的图片。",
    ];
    const adjustments = describeAdjustment(input.adjustment);
    if (adjustments.length) lines.push(`颜色微调：${adjustments.join("，")}。`);
    if (input.planCount > 1) lines.push("这是同一套图的多个换色方案之一，单次请求只输出该方案的结果。");
    lines.push(`输出品质：${quality.label}。`);
    return lines.join("\n");
}
```

**关键模板（代码原文）**：

<sub>`change-color-v2.ts:111` · `quality`</sub>

```text
保持商品轮廓、结构、缝合线、材质纹理、Logo 位置、光照方向、投影与背景不变；不要增加或删除任何部件。
```

<sub>`change-color-v2.ts:112` · `quality`</sub>

```text
整张图其余区域保持原样，输出一张与原图同构图、同视角的图片。
```

<sub>`change-color-v2.ts:116` · `quality`</sub>

```text
这是同一套图的多个换色方案之一，单次请求只输出该方案的结果。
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

- 单任务提交，references = 整套原图；结果按原图顺序回填，顺序错位即视为失败。
- 换色结果与原图做像素级对照供人工确认，不自动替换资产库中的原图。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/color-v2.tsx` | `ColorV2Workspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/change-color-v2.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/change-color-v2.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/03-change-color-v2.md` | 原站实测布局/控件/验收 |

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

- 深色换浅色时模型常丢失面料纹理；浅换深时容易溢出到背景，需要在提示词中显式限定可换色区域。
- 金属/镜面材质换色极易失真，建议提示词中将其列为锁定区域。

**相关测试**：`web/src/features/tools/adapters/change-color-v2.test.ts`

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

