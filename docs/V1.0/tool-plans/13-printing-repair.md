# 13｜印花修复 `PRINTING_REPAIR`

> 修复印花区域并保持图案结构

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/smart-edit/printing-repair` |
| 分类 | 智能修图（`smart-edit`） |
| 布局族 | `repair` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/printing-repair.tsx` |
| 字段数 | 13 |

## 1. 功能介绍

**一句话**：修复印花区域并保持图案结构。

**使用场景**：衣服印花有断裂、掉色、错位，需要修复印花同时保持图案结构与对位关系。

**交互定位**：定位印花→修复强度/旋转缩放→局部对比

**主操作路径**（取自 page-spec §4）：

1. 上传错误图并消除
1. 上传正确印花
1. 画布调整位置/大小/角度
1. 生成
1. 检查贴合
1. 下载

**输入**：`config`, `height`, `imageResultUrl`, `imageUrl`, `point`, `rotate`, `scale`, `stampingFlowerSegUrl`, `stampingFlowerUrl`, `targetConfig` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. Step1 消除错误印花
2. Step2 导入正确印花
3. Step3 位置调整画布
4. 结果

**布局骨架**：修复工作区：左区域与版本参数、中央局部编辑器、右对比

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`、`SizeRatioControl`

**响应式**：≤1199px 编辑器置上、参数在下；≤767px 画布适配屏宽，工具条横滑，涂抹需触控笔/手指。

**本工具布局要点**：

- 左侧为印花区域定位（point/scale/rotate）、修复版本与目标配置；中间为可变换的印花框；右侧为结果对比。
- 印花框支持旋转与缩放，变换实时反映到 fields 的 geometry。

**控件清单**（来自原站实测）：

- 两个上传分别20M内
- 第三步在画布调整印花位置、大小、旋转
- 载荷 point/rotate/scale/config/targetConfig

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`RepairStepper + LayerTransformCanvas + MaskCanvas`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

只有完成前两步才开放位置画布；移动/缩放/旋转只改正确印花层；重新上传错误图清空全部步骤；重新上传正确印花保留原图但重置变换。

**草稿与任务绑定**：

- 专用组件：`RepairStepper + LayerTransformCanvas + MaskCanvas`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:PRINTING_REPAIR`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 印花区域由 point/scale/rotate 描述，必须落在商品平面内；越界直接拦截。
- config 与 targetConfig 分别记录当前与目标印花状态，修复即“当前 → 目标”的映射。
- 单结果工具；失败保留全部几何参数，重试不需要重画框。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `这张图片的本地数据已不可用，请重新上传`
- `当前环境没有 Canvas，无法生成印花分割图；请在浏览器中打开本工具`
- `当前环境没有 Canvas，无法导出印花分割图；请在浏览器中打开本工具`
- `请先上传正确的印花参考（Step 2）`

**字段契约**（13 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `config` | — |
| `height` | — |
| `imageResultUrl` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `point` | — |
| `rotate` | — |
| `scale` | — |
| `stampingFlowerSegUrl` | — |
| `stampingFlowerUrl` | — |
| `targetConfig` | — |
| `url` | — |
| `version` | — |
| `width` | — |

## 4. 提示词

**事实**：`PRINTING_REPAIR` 源码中共 18 条字符串级提示词/指令，去噪后下表保留 5 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 印花修复提示词：保持图案元素与排布关系不变，只修复断裂、缺色、模糊与边缘锯齿。
- 强调面料褶皱对印花的影响：印花应随布料起伏变形，不能贴成平面。
- 禁止新增图案元素或改变配色方案。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`printing-repair.ts:568` · `composePrintingRepairFields()`</sub>

```ts
export function composePrintingRepairFields(
    snapshot: PrintingRepairSnapshot,
    urls: { imageUrl: string; stampingFlowerUrl: string; stampingFlowerSegUrl: string; url?: string }
```

**关键模板（代码原文）**：

<sub>`printing-repair.ts:564` · `printingRepairInstruction`</sub>

```text
不要改变商品外形、画幅、背景与镜头；不要新增物体、文字或水印；输出分辨率与底图一致。
```

<sub>`printing-repair.ts:50` · `（模块顶层）`</sub>

```text
在画布中调整印花位置，调整完成点击【开始生成】，即可完成修复
```

<sub>`printing-repair.ts:560` · `printingRepairInstruction`</sub>

```text
印花修复：参考图 1 是印花有误的商品图（底图，必须保留商品形状、褶皱、光影、透视与文字），参考图 2 是正确印花。
```

<sub>`printing-repair.ts:148` · `bg`</sub>

```text
这张印花参考里没有识别出印花内容，请换一张主体清晰、背景干净的印花图
```

<sub>`printing-repair.ts:553` · `printingRepairInstruction`</sub>

```text
覆盖强度：极高，按印花参考完全替换原有印花（保留材质褶皱与光照）。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `覆盖强度：高，印花参考为主体，保留商品表面的褶皱、光影与透视。` — `printing-repair.ts:555`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，携带商品图与印花区域几何；结果按原图尺寸回填。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/printing-repair.tsx` | `PrintingRepairWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/printing-repair.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/printing-repair.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/13-printing-repair.md` | 原站实测布局/控件/验收 |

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

- 复杂印花（细线条、小字）修复后常出现断笔，需在提示词中强调“结构完整优先于平滑”。
- 印花跨褶皱处容易出现错位，需要几何与提示词双重约束。

**相关测试**：`web/src/components/tools/workspaces/printing-repair-result-actions.test.tsx`、`web/src/features/tools/adapters/printing-repair.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 💡 小贴士：您可以调整印花的大小并将其置于合适的位置！看看怎么操作？
- 印花修复
- 上传印花有误的图片，将正确的印花调整并覆盖，即可完成修复
- Step 1：消除错误印花
- 拖拽 或 点击上传 需要修复的图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，jpg/jpeg/png/webp
- Step 2：导入正确印花
- 拖拽 或 点击上传 印花参考
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，jpg/jpeg/png/webp
- Step 3：调整印花位置
- 在左侧画布中调整印花位置，调整完成点击【开始生成】，即可完成修复
- 立即生成
- 生成结果
- 历史记录

