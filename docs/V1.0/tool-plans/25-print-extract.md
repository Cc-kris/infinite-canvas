# 25｜印花提取 `PRINT_EXTRACT`

> 从图片提取印花图案

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/print-extract` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `extract` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/extract.tsx` |
| 字段数 | 2 |

## 1. 功能介绍

**一句话**：从图片提取印花图案。

**使用场景**：从商品图里把印花图案单独提取出来，用于二次设计或印花库。

**交互定位**：透明背景开关与原图/提取结果对比

**主操作路径**（取自 page-spec §4）：

1. 上传商品图
1. 选择透明图
1. 提取
1. 检查图案完整性
1. 下载 PNG/素材入库

**输入**：`imageUrl`, `isTransparent`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 商品图上传
2. 透明图开关
3. 提取结果

**布局骨架**：提取工作区：左透明背景选项、中央原图、右提取结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`

**响应式**：≤1199px 表单在上、结果在下；≤767px 结果双列或单列，下载操作不溢出。

**本工具布局要点**：

- 左侧为原图上传、透明背景开关与输出格式；中间为原图；右侧为提取结果（棋盘格显示透明区）。
- isTransparent 打开时结果以透明 PNG 输出，棋盘格背景直接暴露抠图瑕疵。

**控件清单**（来自原站实测）：

- 20M、384–4096、宽高比<5
- 支持批量
- 生成透明图开/关
- 目标是从商品中提取印花

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`ExtractUploader + TransparencySwitch + AssetResultGrid`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

透明开关决定背景移除和输出格式；批量时每张独立状态；换图清结果；提取不完整可回到原图重试，不自动生成假蒙版。

**草稿与任务绑定**：

- 专用组件：`ExtractUploader + TransparencySwitch + AssetResultGrid`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:PRINT_EXTRACT`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 提取以“图案边界”为准，不含商品底色与褶皱光影；结果需保留图案原始配色。
- isTransparent 影响输出通道而非内容，切换不重新生成内容。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先上传需要提取印花的商品图片`
- `图片超过 ${Math.round(maxBytes / 1024 / 1024)}M，请压缩后重试`
- `图片宽高读取失败，请换一张图`
- `图片地址为空，请重新上传`
- `当前运行端口不支持按任务重试`

**字段契约**（2 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `isTransparent` | — |

## 4. 提示词

**事实**：`PRINT_EXTRACT` 源码中共 18 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 提取提示词：只输出印花图案本身，去除布料底色、褶皱阴影与高光；图案边缘干净、不缺失细节。
- 保留图案的原始颜色与线宽比例，不做风格化。
- 若图案跨褶皱变形，按“展平后的图案”输出。

**关键模板（代码原文）**：

<sub>`print-extract.ts:313` · `printExtractInstruction`</sub>

```text
Remove the product and its background entirely; keep only the printed artwork with a fully transparent background.
```

<sub>`print-extract.ts:318` · `printExtractInstruction`</sub>

```text
Do not add text, logos or decorative elements that are not visible in the source print.
```

<sub>`print-extract.ts:313` · `printExtractInstruction`</sub>

```text
Keep the printed artwork on its original neutral background; do not invent new props.
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `Extract the printed artwork (the print/graphic) from the provided product photo.` — `print-extract.ts:315`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，单图输入；结果可为透明 PNG，尺寸与原图一致或按图案外接框裁切。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/extract.tsx` | `PrintExtractWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/print-extract.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/print-extract.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/25-print-extract.md` | 原站实测布局/控件/验收 |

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

- 浅色图案印在浅色布上时对比度极低，提取容易丢细节。
- 满版印花与小碎花需要不同的边缘策略。

**相关测试**：`web/src/features/tools/adapters/print-extract.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 上传需要提取印花的商品图片
- 从本地上传
- 从作品库选择
- 20M以内，分辨率：384 * 384 ~ 4096 * 4096，宽高比小于5
- 或试试这些
- 上传多张图片，开始批量提取
- 生成透明图
- 开启
- 关闭
- 立即生成
- 生成结果
- 历史记录
- 印花提取
- 快速提取商品中的印花图案

