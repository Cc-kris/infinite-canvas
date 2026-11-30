# 19｜AI穿衣 `AI_DRESSING_V2`

> 给模特替换上装、下装或套装

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/ai-dressing-v2` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `dress` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/dressing.tsx` |
| 字段数 | 20 |

## 1. 功能介绍

**一句话**：给模特替换上装、下装或套装。

**使用场景**：服装商家没有模特上身图，要把上装/下装/套装穿到指定模特身上。

**交互定位**：分步选择服装部位；原图/蒙版/结果状态可回溯

**主操作路径**（取自 page-spec §4）：

1. 选上下装或连体衣
1. 上传服装
1. 选模特/姿势
1. 生成
1. 检查版型和遮挡
1. 下载/批量

**输入**：`coverList`, `downImageUrl`, `downMaskUrl`, `downOriginUrl`, `genOriRes`, `images`, `isSecondOperate`, `modelPose`, `modelPoseList`, `modelType` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 上下装/连体衣 Tab
2. 服装上传
3. 模特选择
4. 数量
5. 试穿结果

**布局骨架**：试衣工作区：顶部分步条、左服装/模特输入、右试穿结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`、`ModelCapabilitySelect`、`ImageResultGrid`

**响应式**：≤1199px 服装画廊置上；≤767px 双列服装卡，单品配置逐项展开。

**本工具布局要点**：

- 左侧为模特选择、服装上传（上装/下装/套装三槽）、蒙版与版本选择、输出数量；中间为模特画布；右侧为结果。
- 三槽互斥规则：套装与上/下装不能同时生效，切换时给明确提示。

**控件清单**（来自原站实测）：

- 上下装分别上传上装正面和下装正面
- 连体衣只上传套装
- 支持仅上/下装
- 10M
- 模特参考展示穿衣部位
- 批量穿衣入口

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`GarmentTabs + GarmentMaskUploader + ModelPosePicker`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

Tab 切换清理不适用服装字段但保留另一 Tab 草稿；模特与服装独立选择；生成任务固化 modelPose/modelType 和 garment masks；缺失当前 Tab 必填服装时禁用。

**草稿与任务绑定**：

- 专用组件：`GarmentTabs + GarmentMaskUploader + ModelPosePicker`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AI_DRESSING_V2`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- upper/down/suit 三组 URL + mask + origin 成对出现，缺一即视为该槽未启用。
- modelPose/modelType 决定模特体型与姿态，参与指纹；换模特即新快照。
- isSecondOperate 标记二次操作（在已有结果上继续改），结果链可追溯。

**字段契约**（20 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `coverList` | — |
| `downImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `downMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `downOriginUrl` | — |
| `genOriRes` | — |
| `images` | — |
| `isSecondOperate` | Switch/Slider；布尔开关或目录数值，不从名称猜范围 |
| `modelPose` | — |
| `modelPoseList` | — |
| `modelType` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `name` | — |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `provider` | — |
| `suitImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `suitMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `suitOriginUrl` | — |
| … | 其余 4 个字段见 `tool_specs.json` |

## 4. 提示词

**事实**：`AI_DRESSING_V2` 源码中共 16 条字符串级提示词/指令，去噪后下表保留 7 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 穿衣提示词：服装版型贴合身体曲线、褶皱随姿态自然产生、领口袖口与身体衔接正确。
- 保留模特面部与发型不变；只改服装区域。
- 面料质感显式描述（棉麻/丝绸/牛仔/针织），决定褶皱形态。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ai-dressing-v2.ts:120` · `DRESSING_PROMPT_MAX()`</sub>

```ts
export const DRESSING_PROMPT_MAX = 900;
export const DRESSING_NAME_MAX = 40;

export const DRESSING_VERSION_OPTIONS = [{ id: "v2", label: "V2（本页）" }
```

<sub>`ai-dressing-v2.ts:562` · `composeDressingFields()`</sub>

```ts
export function composeDressingFields(snapshot: DressingSnapshot, extras: DressingFieldExtras): Record<DressingFieldKey, unknown> {
    const coverList = extras.coverList ?? [snapshot.poseImageUrl, ...snapshot.garments.map((garment) => garment.imageUrl)];
    return {
        coverList,
        downImageUrl: garmentValue(snapshot, "down", (garment) => garment.imageUrl),
        downMaskUrl: extras.maskUrls.down ?? "",
        downOriginUrl: garmentValue(snapshot, "down", (garment) => garment.originUrl || garment.imageUrl),
        genOriRes: snapshot.genOriRes,
        images: extras.images ?? [],
        isSecondOperate: snapshot.isSecondOperate,
        modelPose: snapshot.poseId,
        modelPoseList: snapshot.poseList,
        modelType: snapshot.modelType,
        name: snapshot.name,
        outputNum: snapshot.outputNum,
        provider: snapshot.provider,
        suitImageUrl: garmentValue(snapshot, "suit", (garment) => garment.imageUrl),
        suitMaskUrl: extras.maskUrls.suit ?? "",
        suitOriginUrl: garmentValue(snapshot, "suit", (garment) => garment.originUrl || garment.imageUrl),
        upperImageUrl: garmentValue(snapshot, "upper", (garment) => garment.imageUrl),
        upperMaskUrl: extras.maskUrls.upper ?? "",
        upperOriginUrl: garmentValue(snapshot, "upper", (garment) => garment.originUrl || garment.imageUrl),
        version: snapshot.version,
    };
}
```

**关键模板（代码原文）**：

<sub>`ai-dressing-v2.ts:632` · `composeDressingPrompt`</sub>

```text
蒙版白色区域外的模特皮肤、头发、手部与背景不得改动；蒙版内按真实人体结构重算褶皱与受光。
```

<sub>`ai-dressing-v2.ts:631` · `composeDressingPrompt`</sub>

```text
服装的版型、面料、纹理、颜色、纽扣与印花必须严格来自参考图，不得重新设计或改款。
```

<sub>`ai-dressing-v2.ts:621` · `composeDressingPrompt`</sub>

```text
第 1 张是穿衣模特参考，保持模特身份、肤色、体型、姿势与镜头不变。
```

<sub>`ai-dressing-v2.ts:630` · `composeDressingPrompt`</sub>

```text
上装与下装必须同时穿上，接缝处自然过渡，不要只换其中一件。
```

<sub>`ai-dressing-v2.ts:633` · `composeDressingPrompt`</sub>

```text
输出统一为纵向 3:4 全身构图，模特完整入画。
```

<sub>`ai-dressing-v2.ts:634` · `composeDressingPrompt`</sub>

```text
模特为儿童，比例与姿态需符合儿童体型。
```

<sub>`ai-dressing-v2.ts:633` · `composeDressingPrompt`</sub>

```text
输出保持模特参考的原始分辨率与构图。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `上传连体衣/套装正面图（连体模式下只看这一件）` — `ai-dressing-v2.ts:91`
- `上传上装正面图，平铺或穿着实拍均可` — `ai-dressing-v2.ts:75`
- `上传下装正面图，裤装/裙装均可` — `ai-dressing-v2.ts:83`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references 含模特图与服装图（必要时含蒙版）；结果按版本链保存。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/dressing.tsx` | `DressingWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ai-dressing-v2.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/ai-dressing-v2.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/19-ai-dressing-v2.md` | 原站实测布局/控件/验收 |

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

- 长款与宽松版型最容易出现“衣服浮在身上”。
- 下装与上装交界（腰部）常出现断层。

**相关测试**：`web/src/features/tools/adapters/ai-dressing-v2.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 上下装衣服
- 连体衣服
- 图片规则
- 拖拽/粘贴 或 上传上装正面图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，384*384 ~ 4096*4096
- 拖拽/粘贴 或 上传下装正面图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，384*384 ~ 4096*4096
- 或试试这些
- 上传多件衣服，开始批量穿衣
- 选择穿衣模特
- 穿衣的部位与模特参考
- 选择生成张数
- 1
- 2

