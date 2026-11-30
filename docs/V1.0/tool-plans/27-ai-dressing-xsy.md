# 27｜AI试衣XSY `AI_DRESSING_XSY`

> 使用 XSY 流程完成分步试衣

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/ai-dressing-xsy` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `dress` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/dressing-xsy.tsx` |
| 字段数 | 17 |

## 1. 功能介绍

**一句话**：使用 XSY 流程完成分步试衣。

**使用场景**：沿用 XSY 分步试衣流程：先定模特，再上装，再下装，每步可检查再继续。

**交互定位**：步骤条、服装/模特输入、Provider 与版本能力检查；补充工具

**主操作路径**（取自 page-spec §4）：

1. 上传模特
1. 选服装类型并上传
1. 确认蒙版/风格姿势
1. 生成
1. 结果对比

**输入**：`downImageUrl`, `downMaskUrl`, `downOriginUrl`, `modelImageUrl`, `modelPose`, `modelStyle`, `modelType`, `outputNum`, `provider`, `step` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 模特图
2. 分步服装上传
3. 模特风格/姿势
4. 步骤状态
5. 结果

**布局骨架**：试衣工作区：顶部分步条、左服装/模特输入、右试穿结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`、`ModelCapabilitySelect`、`ImageResultGrid`

**响应式**：≤1199px 服装画廊置上；≤767px 双列服装卡，单品配置逐项展开。

**本工具布局要点**：

- 左侧为步骤条（模特 → 上装 → 下装 → 结果）与每步参数；中间为当前步骤画布；右侧为该步结果。
- 步骤间状态隔离：回到上一步不丢后续已生成结果，但后续结果标为“基于旧上装”。

**控件清单**（来自原站实测）：

- 字段含 modelImageUrl、step、modelStyle/modelPose/modelType、upper/down/suit 三组图片和 mask
- 是分步试衣流程，区别于 AI 穿衣的参考模特选择

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`GarmentTabs + GarmentMaskUploader + ModelPosePicker`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

step 驱动“模特→服装→蒙版/姿势→生成”；回退上一步保留下游草稿但标为需重确认；切换上下装/套装清理冲突字段；每步显示完成状态。

**草稿与任务绑定**：

- 专用组件：`GarmentTabs + GarmentMaskUploader + ModelPosePicker`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AI_DRESSING_XSY`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- step 字段驱动流程，每步单独提交与重试；上一步未完成不允许跳到下一步。
- upper/down/suit 三槽与 AI_DRESSING_V2 同构，但按步骤串行执行。
- modelPose/modelStyle 决定模特基础，改动即令后续步骤结果 stale。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `未登记的算法版本「${version}」，不能提交`
- `请至少上传一张上装或下装图`

**字段契约**（17 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `downImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `downMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `downOriginUrl` | — |
| `modelImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `modelPose` | — |
| `modelStyle` | — |
| `modelType` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `provider` | — |
| `step` | — |
| `suitImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `suitMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `suitOriginUrl` | — |
| `upperImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `upperMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `upperOriginUrl` | — |
| … | 其余 1 个字段见 `tool_specs.json` |

## 4. 提示词

**事实**：`AI_DRESSING_XSY` 源码中共 36 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 每步提示词只描述当前层：模特步定义体型与姿态；上装步定义版型、领口、袖长与褶皱；下装步定义腰线、裤长与垂坠。
- 逐步约束避免“一步全换”导致的整体漂移。
- 层间衔接显式描述：腰线处上装下摆与下装腰头的叠压关系。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ai-dressing-xsy.ts:830` · `composeXsyFields()`</sub>

```ts
export function composeXsyFields(snapshot: XsySnapshot): Record<XsyFieldKey, unknown> {
    return {
        downImageUrl: slotField(snapshot, "down", (garment) => garment.imageUrl),
        downMaskUrl: slotField(snapshot, "down", (garment) => garment.maskUrl),
        downOriginUrl: slotField(snapshot, "down", (garment) => garment.originUrl),
        modelImageUrl: snapshot.modelImageUrl,
        modelPose: snapshot.modelPose,
        modelStyle: snapshot.modelStyle,
        modelType: snapshot.modelType,
        outputNum: snapshot.outputNum,
        provider: snapshot.provider,
        step: snapshot.stepLength,
        suitImageUrl: slotField(snapshot, "suit", (garment) => garment.imageUrl),
        suitMaskUrl: slotField(snapshot, "suit", (garment) => garment.maskUrl),
        suitOriginUrl: slotField(snapshot, "suit", (garment) => garment.originUrl),
        upperImageUrl: slotField(snapshot, "upper", (garment) => garment.imageUrl),
        upperMaskUrl: slotField(snapshot, "upper", (garment) => garment.maskUrl),
        upperOriginUrl: slotField(snapshot, "upper", (garment) => garment.originUrl),
        version: snapshot.version,
    };
}
```

<sub>`ai-dressing-xsy.ts:873` · `buildXsyPrompt()`</sub>

```ts
export function buildXsyPrompt(snapshot: XsySnapshot): string {
    const style = xsyStyleOf(snapshot.modelStyle);
    const pose = xsyPoseOf(snapshot.modelPose);
    const type = xsyModelTypeOf(snapshot.modelType);
    const version = xsyVersionOf(snapshot.version);
    const garments = snapshot.garments
        .filter((garment) => garment.imageUrl.trim())
        .map((garment) => {
            const meta = xsySlotMeta(garment.slot);
            return `${meta.label}（${garment.width || "?"}×${garment.height || "?"}，蒙版 ${(garment.maskCoverage * 100).toFixed(1)}%）`;
        });
    return [
        "按分步试衣流程生成试穿效果：",
        `模特图 ${snapshot.modelImageUrl ? "已提供" : "缺失"}；模特类型 ${type?.label ?? snapshot.modelType}；风格 ${style?.label ?? snapshot.modelStyle}；姿势 ${pose?.label ?? snapshot.modelPose}。`,
        `服装：${garments.length > 0 ? garments.join("、") : "未提供"}。`,
        "每个服装槽位附一张同尺寸蒙版（白=该部位穿戴区域），只在蒙版区域替换为上传服装，保持模特身份、姿态、光照与画面构图不变；",
        "服装纹理、褶皱与版型需与上传图一致，不要新增图案或改变颜色。",
        `算法版本 ${version?.label ?? snapshot.version}；输出 ${snapshot.outputNum} 张。`,
        xsyTag(snapshot.tab, snapshot.step),
    ].join("");
}
```

**关键模板（代码原文）**：

<sub>`ai-dressing-xsy.ts:882` · `buildXsyPrompt`</sub>

```text
${meta.label}（${garment.width || "?"}×${garment.height || "?"}，蒙版 ${(garment.maskCoverage * 100).toFixed(1)}%）
```

<sub>`ai-dressing-xsy.ts:888` · `buildXsyPrompt`</sub>

```text
每个服装槽位附一张同尺寸蒙版（白=该部位穿戴区域），只在蒙版区域替换为上传服装，保持模特身份、姿态、光照与画面构图不变；
```

<sub>`ai-dressing-xsy.ts:889` · `buildXsyPrompt`</sub>

```text
服装纹理、褶皱与版型需与上传图一致，不要新增图案或改变颜色。
```

<sub>`ai-dressing-xsy.ts:885` · `buildXsyPrompt`</sub>

```text
按分步试衣流程生成试穿效果：
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `字段即当前步骤），不是装饰性进度条。 * - 上游改动后下游草稿保留但标为「需重确认」（` — `ai-dressing-xsy.ts:9`
- `上传连体衣/套装正面图（连体模式下只看这一件）` — `ai-dressing-xsy.ts:124`
- `上传上装正面图，平铺或穿着实拍均可` — `ai-dressing-xsy.ts:108`
- `使用自己上传的模特图，不再补充生成` — `ai-dressing-xsy.ts:145`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务分步提交，前一步结果作为后一步参考图；单结果工具。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/dressing-xsy.tsx` | `AiDressingXsyWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ai-dressing-xsy.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/ai-dressing-xsy.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/27-ai-dressing-xsy.md` | 原站实测布局/控件/验收 |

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

- 分步链上任一步失败会让后续全部失效，需清晰的回退与重跑路径。
- 层间衔接（腰、裤脚）最易出错。

**相关测试**：`web/src/features/tools/adapters/ai-dressing-xsy.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


