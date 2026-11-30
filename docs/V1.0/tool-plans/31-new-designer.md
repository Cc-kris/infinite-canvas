# 31｜商品图设计器 `NEW_DESIGNER`

> 在宿主内打开完整设计器

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/new-designer` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `designer` |
| 能力 | `kind = designer-host`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/designer.tsx` |
| 字段数 | 6 |

## 1. 功能介绍

**一句话**：在宿主内打开完整设计器。

**使用场景**：需要完整的设计器能力（图层、文字、贴纸、导出），超出单点 AI 工具范围。

**交互定位**：设计器宿主、返回/完成回调、草稿恢复；不是普通生成表单

**主操作路径**（取自 page-spec §4）：

1. 从工具/资产打开设计器
1. 编辑文字素材图层
1. 预览
1. 完成回传或关闭保存草稿

**输入**：`designerId`, `imageUrl`, `isDesignerUse`, `onClose`, `onDone`, `open`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 设计器宿主页
2. 素材/画布/图层
3. 属性面板
4. 完成回传

**布局骨架**：设计器宿主：顶部文档操作条、左素材/模板、中央画布、右属性

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`DesignerHost / DraftRecovery`

**响应式**：≤1199px 设计器占满内容区；≤767px 图层/属性进 Drawer，画布手势不劫持页面返回。

**本工具布局要点**：

- 左侧为进入设计器的入口与当前素材；设计器本身由宿主接管，占满主工作区。
- 关闭/完成通过 onClose/onDone 回调回传，工具页不复制设计器 UI。

**控件清单**（来自原站实测）：

- 字段 designerId/imageUrl/isDesignerUse/open/onClose/onDone
- 是完整设计器宿主而非生成表单
- 三栏：素材与图层、中央画布、右侧属性，顶部撤销/重做/预览/完成

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`DesignerHost + LayerPanel + CanvasPropertyPanel + DoneBridge`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

open 控制宿主；onDone 将设计结果保存为资产并返回来源工具；onClose 有未保存确认；designerId 恢复草稿；从图片进入时作为可编辑底图。

**草稿与任务绑定**：

- 专用组件：`DesignerHost + LayerPanel + CanvasPropertyPanel + DoneBridge`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:NEW_DESIGNER`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- kind=designer-host：本仓库只登记能力，执行会抛 adapter-not-executable，不伪造设计器结果。
- isDesignerUse 标记当前是否处于设计器上下文；designerId 用于恢复会话。
- 接回工具页时需把设计器产物作为资产带入，而不是复制一份页面状态。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `当前环境不支持 Canvas 合成，无法导出设计稿（请换用桌面浏览器）。`

**字段契约**（6 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `designerId` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `isDesignerUse` | — |
| `onClose` | — |
| `onDone` | — |
| `open` | — |

## 4. 提示词

**事实**：`NEW_DESIGNER` 源码中共 15 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 设计器内 AI 能力（如智能排版、文案生成）单独提示，不复用单点工具的套图提示词。
- 文案类提示词要求符合版式约束（字数上限、语气、卖点顺序）。
- 图像类提示词要求与画布分辨率匹配，避免导出后模糊。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`new-designer.ts:465` · `buildDesignerPrompt()`</sub>

```ts
export function buildDesignerPrompt(document: DesignerDocument): string {
    const visible = document.layers;
    const lines = visible.map((layer, index) => designerLayerLine(layer, index));
    return [
        `商品图设计器 ${document.designerId}：画布 ${document.width}×${document.height}px，背景 ${document.background}，共 ${visible.length} 个图层，按下列顺序自下而上合成。`,
        ...lines,
    ].join("\n");
}
```

**关键模板（代码原文）**：

<sub>`new-designer.ts:357` · `designerResultNotice`</sub>

```text
在左侧添加图层、在画布上编辑，然后点“导出设计稿”。
```

<sub>`new-designer.ts:356` · `designerResultNotice`</sub>

```text
已完成并入库，可点“完成”回传给来源工具。
```

<sub>`new-designer.ts:373` · `loadImage`</sub>

```text
当前环境没有 Image 构造器。
```

<sub>`new-designer.ts:354` · `designerResultNotice`</sub>

```text
正在合成设计稿（真实像素渲染）…
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `正在把设计稿写入资产库…` — `new-designer.ts:355`

## 5. 后端逻辑

**能力声明**：设计器宿主（不经过本仓库执行链路）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = designer-host` 分派：交给宿主设计器接管，本仓库不发起 provider 请求（执行会抛 `adapter-not-executable`）。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- 宿主接管：不经过本仓库 ToolTaskGateway 的 image/video 执行路径。
- 能力登记用于路由与 UI 判断，不代表本地可执行。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/designer.tsx` | `DesignerWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/new-designer.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/new-designer.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/31-new-designer.md` | 原站实测布局/控件/验收 |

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

- 宿主与本地任务状态不同步会导致“设计器里有、工具页没有”。
- 导出资产需明确归属，避免重复入库。

**相关测试**：`web/src/features/tools/adapters/new-designer.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


