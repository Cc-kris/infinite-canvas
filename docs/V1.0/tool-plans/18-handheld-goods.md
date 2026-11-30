# 18｜手持商品 `HANDHELD_GOODS`

> 生成模特手持商品图

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/handheld-goods` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `model` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/handheld-goods.tsx` |
| 字段数 | 11 |

## 1. 功能介绍

**一句话**：生成模特手持商品图。

**使用场景**：没有拍摄条件，要生成模特手持商品的真实感图片（手部、握持关系、光影都要对）。

**交互定位**：模特/场景/商品类别选择，商品与目标区域双预览

**主操作路径**（取自 page-spec §4）：

1. 上传商品
1. 选手持部位和姿势
1. 数量
1. 生成
1. 检查手部接触与商品完整性
1. 下载

**输入**：`checkType`, `imageMaskUrl`, `imageResultUrl`, `imageUrl`, `modelId`, `modelTabType`, `outputNum`, `sceneTabType`, `targetMaskUrl`, `targetOriginUrl` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 商品图上传
2. 手持姿势库
3. 数量
4. 结果

**布局骨架**：模特工作区：左人物与场景、中央模特/姿势选择、右结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`、`ImageResultGrid`

**响应式**：≤1199px 姿态矩阵置上、右侧参数下移；≤767px 单图三姿态横滑，结果逐张排列。

**本工具布局要点**：

- 左侧为模特选择（modelId/modelTabType）、商品上传与抠图、场景类型、目标区域蒙版与输出数量；右侧为结果。
- 模特与场景两个 Tab 分离，切换不丢已上传商品。

**控件清单**（来自原站实测）：

- 商品图10M、384–4096
- 姿势参考展示手持部位与姿势
- 1–4张
- 示例流程上传手持物品→选择参考图→结果

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`ReferenceModelPicker + PoseOrCategorySelect + OutputCountControl`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

姿势卡选择更新 modelId/modelTabType/sceneTabType；换姿势不重新上传商品；商品与姿势缺一不可；批量商品各自保留姿势快照。

**草稿与任务绑定**：

- 专用组件：`ReferenceModelPicker + PoseOrCategorySelect + OutputCountControl`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:HANDHELD_GOODS`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- checkType 决定校验强度（如手部结构/商品完整性），未通过时禁止提交并指出问题。
- imageMaskUrl 与 targetMaskUrl 分别对应模特手部区域与商品待放置区域。
- imageResultUrl/targetResultUrl 保存历史结果，便于同模特换商品复用。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `商品图缺少可用地址（dataUrl/url 均为空），拒绝提交`

**字段契约**（11 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `checkType` | — |
| `imageMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `imageResultUrl` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `modelId` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `modelTabType` | — |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `sceneTabType` | — |
| `targetMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `targetOriginUrl` | — |
| `targetResultUrl` | — |

## 4. 提示词

**事实**：`HANDHELD_GOODS` 源码中共 32 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 三段式：① 模特与姿态（手部姿势、握持方式）② 商品与握持关系（尺寸比例、遮挡顺序、手指压合）③ 光影与场景。
- 握持是核心：必须描述手指如何包住商品、商品重量导致的手部形变。
- 禁止改变商品外观，禁止出现多余手指。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`handheld-goods.ts:568` · `composeHandheldGoodsFields()`</sub>

```ts
export function composeHandheldGoodsFields(snapshot: HandheldGoodsSnapshot, urls: HandheldGoodsFieldUrls): Record<string, unknown> {
    return {
        checkType: snapshot.checkType,
        imageUrl: urls.imageUrl,
        modelId: snapshot.modelId,
        modelTabType: snapshot.modelTabType,
        outputNum: snapshot.outputNum,
        sceneTabType: snapshot.sceneTabType,
        targetOriginUrl: urls.targetOriginUrl,
    };
}
```

**关键模板（代码原文）**：

<sub>`handheld-goods.ts:217` · `（模块顶层）`</sub>

```text
verify finger contact follows the product surface and the product silhouette is intact
```

<sub>`handheld-goods.ts:210` · `（模块顶层）`</sub>

```text
held with both hands to show real size, one hand at the base and one at the top
```

<sub>`handheld-goods.ts:174` · `（模块顶层）`</sub>

```text
held by the right hand, product rotated 45 degrees to show its side profile
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `held in the left hand, palm supporting the base, product facing the camera` — `handheld-goods.ts:111`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references 含模特图与商品图，可含两张蒙版；输出按 outputNum 多候选。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/handheld-goods.tsx` | `HandheldGoodsWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/handheld-goods.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/handheld-goods.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/18-handheld-goods.md` | 原站实测布局/控件/验收 |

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

- 细长商品（口红、笔）最易出现穿模。
- 商品与手部比例失真会立刻暴露 AI 感。

**相关测试**：`web/src/features/tools/adapters/handheld-goods.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 图片规则
- 上传商品图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，384*384 ~ 4096*4096
- 或试试这些
- 选择手持姿势
- 手持的部位与姿势参考
- 选择生成张数
- 1
- 2
- 3
- 4
- 立即生成
- 生成结果
- 历史记录
- 快速生成手持商品图，快速上架
- 上传手持物品
- 选择参考图

