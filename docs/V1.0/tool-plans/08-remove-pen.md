# 08｜局部消除 `REMOVE_PEN`

> 涂抹移除不需要的区域

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/smart-edit/remove-pen` |
| 分类 | 智能修图（`smart-edit`） |
| 布局族 | `mask` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/mask.tsx` |
| 字段数 | 4 |

## 1. 功能介绍

**一句话**：涂抹移除不需要的区域。

**使用场景**：图里有个不需要的路人/水印/杂物，涂抹一下就要干净移除，且地面纹理要自然延续。

**交互定位**：仅显示消除所需控件；涂抹预览与前后对比

**主操作路径**（取自 page-spec §4）：

1. 上传
1. 涂抹不要的对象
1. 开始消除
1. 检查边缘
1. 下载或接力高清放大/其他编辑

**输入**：`eraseImageUrl`, `imageName`, `imageUrl`, `maskImageUrl`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 消除蒙版画布
2. 画笔与历史
3. 上传
4. 消除结果

**布局骨架**：蒙版工作区：左任务参数、中央画笔画布、右前后对比

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`

**响应式**：≤1199px 编辑器置上、参数在下；≤767px 画布适配屏宽，工具条横滑，涂抹需触控笔/手指。

**本工具布局要点**：

- 左侧为笔刷尺寸、撤销/重做与“自动外扩”开关；中间为涂抹画布；右侧为前后对比滑块。
- 画笔光标显示实际直径，支持滚轮调大小。

**控件清单**（来自原站实测）：

- 画笔大小、重置、撤销、重做、重新上传
- 无需提示词
- 结果可下载、高清放大或继续商品图/手部修复

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`MaskCanvas + BrushToolbar + UndoRedoController`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

涂抹与擦除更新 maskImageUrl；重上传清空笔画；结果页“高清放大”把当前结果作为新工具输入；消除失败保留原图和蒙版供重试。

**草稿与任务绑定**：

- 专用组件：`MaskCanvas + BrushToolbar + UndoRedoController`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:REMOVE_PEN`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 必须同时具备原图与蒙版：eraseImageUrl/imageUrl/maskImageUrl 缺一即抛错（assertRemovePenInput），不静默丢参。
- 单结果工具：一次消除一张；结果带 snapshotHash，输入一变即标“来自旧版本”。
- 上游返回空结果判失败，绝不补造图片或占位成功。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `这张图片的本地数据已不可用，请重新上传`
- `蒙版没有单独导出，请先在画布上涂抹要消除的区域`

**字段契约**（4 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `eraseImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `imageName` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `maskImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |

## 4. 提示词

**事实**：`REMOVE_PEN` 源码中共 6 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 消除提示词要求：移除指定区域内容并用周围结构合理延续（地面/墙面/织物纹理方向一致）。
- 强调“不新增任何物体”，尤其禁止在移除处生成同类替代物。
- 保留原图光照与噪点特征，避免消除区域变成一块“过于干净”的补丁。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`remove-pen.ts:87` · `REMOVE_PEN_INSTRUCTION()`</sub>

```ts
export const REMOVE_PEN_INSTRUCTION = [
    "局部消除：参考图 1 是原图，参考图 2 是蒙版（白色 = 需要删除的物体/区域，黑色 = 必须保持不变）。",
    "删除蒙版白色区域内的全部内容，并按周围背景自然补全：保持光照、透视、纹理、阴影和边缘一致。",
    "蒙版以外的像素不得改变：主体、文字、Logo、颜色、构图都保持原样。",
    "不要新增物体，不要改变画幅，不要添加水印。",
].join("\n");

export const REMOVE_PEN_COMPARE_MODES = [
    { id: "side-by-side", label: "并排对比" }
```

<sub>`remove-pen.ts:383` · `composeRemovePenFields()`</sub>

```ts
export function composeRemovePenFields(snapshot: RemovePenSnapshot, urls: { eraseImageUrl: string; imageUrl: string; maskImageUrl: string }
```

**关键模板（代码原文）**：

<sub>`remove-pen.ts:89` · `（模块顶层）`</sub>

```text
删除蒙版白色区域内的全部内容，并按周围背景自然补全：保持光照、透视、纹理、阴影和边缘一致。
```

<sub>`remove-pen.ts:90` · `（模块顶层）`</sub>

```text
蒙版以外的像素不得改变：主体、文字、Logo、颜色、构图都保持原样。
```

<sub>`remove-pen.ts:91` · `（模块顶层）`</sub>

```text
不要新增物体，不要改变画幅，不要添加水印。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `当前没有可接力的结果图片` — `remove-pen.ts:406`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references = [待消除图, 画布导出的蒙版 PNG]；蒙版走本地渲染，不上传编辑态。
- 任务走共享 TaskGateway，provider 由用户当前图像模型配置决定。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/mask.tsx` | `RemovePenWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/remove-pen.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/remove-pen.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/08-remove-pen.md` | 原站实测布局/控件/验收 |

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

- 密集纹理（草地、木纹）移除后容易糊，需提示纹理延续方向。
- 大面积涂抹会触发模型重构图，建议分次消除。

**相关测试**：`web/src/features/tools/adapters/remove-pen.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 画笔
- 大小：
- 像素
- 重置
- 撤销
- 重做
- 重新上传
- 开始消除
- 下载图片
- 高清放大
- 商品图
- 手部修复
- 历史记录
- 局部消除
- 上传需要消除的图片，使用画笔涂抹即可实现一键消除
- 从本地上传
- 从作品库选择
- 从商品库选择
- 或试试这些

