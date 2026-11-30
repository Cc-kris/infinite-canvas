# 14｜手部修复 `HAND_REPAIR`

> 修复人物手部结构异常

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/smart-edit/hand-repair` |
| 分类 | 智能修图（`smart-edit`） |
| 布局族 | `repair` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/repair.tsx` |
| 字段数 | 5 |

## 1. 功能介绍

**一句话**：修复人物手部结构异常。

**使用场景**：AI 生成的人物图手指畸形/多指，需要只修手部且不改变脸与商品。

**交互定位**：人物类型、手部蒙版、输出数量；标注原站即将下架

**主操作路径**（取自 page-spec §4）：

1. 上传
1. 涂抹畸形手部
1. 选性别年龄
1. 生成
1. 检查结构
1. 重试或下载

**输入**：`imageName`, `imageUrl`, `maskUrl`, `outputNum`, `personType`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 手部蒙版画布
2. 人物类型
3. 生成数量
4. 结果

**布局骨架**：修复工作区：左区域与版本参数、中央局部编辑器、右对比

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`

**响应式**：≤1199px 编辑器置上、参数在下；≤767px 画布适配屏宽，工具条横滑，涂抹需触控笔/手指。

**本工具布局要点**：

- 左侧为人物类型（personType）、手部区域蒙版与外扩与输出数量；中间为画布涂抹手部；右侧为对比。
- 检测到手部区域时可一键生成建议蒙版，仍允许手改。

**控件清单**（来自原站实测）：

- 画笔大小、重置、撤销、重做
- 成年男性/成年女性/男孩/女孩
- 1–4张
- 原站菜单标下架但路由仍显示工作区

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`RepairStepper + LayerTransformCanvas + MaskCanvas`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

人物类型作为结构约束随任务快照保存；换图清蒙版；无蒙版不能生成；页面展示“原站已下架”证据标签，但本项目仍按独立工具实现。

**草稿与任务绑定**：

- 专用组件：`RepairStepper + LayerTransformCanvas + MaskCanvas`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:HAND_REPAIR`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 蒙版聚焦手部：maskUrl 必填，区域过大等价于重绘人物，UI 需提示覆盖率。
- personType 影响手指比例与姿态先验（成人/儿童/模特），参与指纹。
- outputNum 多候选，便于挑一张手指结构正确的。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请选择人物类型（成年男性/成年女性/男孩/女孩）`
- `这张图片的本地数据已不可用，请重新上传`
- `蒙版没有单独导出，请先在画布上涂抹手部区域`

**字段契约**（5 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `imageName` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `maskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `personType` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |

## 4. 提示词

**事实**：`HAND_REPAIR` 源码中共 12 条字符串级提示词/指令，去噪后下表保留 5 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 手部修复提示词：手指数目正确、关节自然、指节长度比例合理、与持物接触点贴合。
- 严格保持脸、发型、服装与商品不变；不改变光照方向。
- 若手中有商品，需显式说明“握持关系与遮挡顺序不变”。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`hand-repair.ts:427` · `composeHandRepairInstruction()`</sub>

```ts
export function composeHandRepairInstruction(snapshot: Pick<HandRepairSnapshot, "personType">): string {
    const option = handRepairPersonTypeOption(snapshot.personType);
    return [
        `Repair the hand anatomy inside the white mask region and keep everything else pixel-identical.`,
        `Reconstruct correct finger count, joints and proportions for ${option.instruction}.`,
        `Match the existing skin tone, lighting, perspective and image resolution; do not restyle, recolor or crop the photo.`,
    ].join(" ");
}
```

<sub>`hand-repair.ts:444` · `composeHandRepairFields()`</sub>

```ts
export function composeHandRepairFields(
    snapshot: HandRepairSnapshot,
    urls: { imageUrl: string; maskUrl: string }
```

**关键模板（代码原文）**：

<sub>`hand-repair.ts:432` · `composeHandRepairInstruction`</sub>

```text
Match the existing skin tone, lighting, perspective and image resolution; do not restyle, recolor or crop the photo.
```

<sub>`hand-repair.ts:430` · `composeHandRepairInstruction`</sub>

```text
Repair the hand anatomy inside the white mask region and keep everything else pixel-identical.
```

<sub>`hand-repair.ts:74` · `（模块顶层）`</sub>

```text
原站菜单已把「手部修复」归入「即将下架」分组；本项目保留该工具的独立工作区与真实生成链路。
```

<sub>`hand-repair.ts:216` · `firstImage`</sub>

```text
任务状态未知，只能查询或人工确认
```

<sub>`hand-repair.ts:173` · `missing`</sub>

```text
蒙版没有作为第二张参考图提交
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `模型目录未提供该人物类型` — `hand-repair.ts:129`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references = [人物图, 手部蒙版]；结果只在该区域生效。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/repair.tsx` | `HandRepairWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/hand-repair.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/hand-repair.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/14-hand-repair.md` | 原站实测布局/控件/验收 |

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

- 持物手最容易出现“手指穿模”，需要接触点描述。
- 大幅重绘手部可能连带改动袖子边缘。

**相关测试**：`web/src/features/tools/adapters/hand-repair.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 画笔
- 大小：
- 像素
- 重置
- 撤销
- 重做
- 手部修复
- 上传图片，涂抹畸形的手部区域，即可对其畸形矫正与还原
- 上传图片
- 从作品库选择
- 性别与年龄
- 成年男性
- 成年女性
- 男孩
- 女孩
- 生成张数
- 1
- 2
- 3
- 4

