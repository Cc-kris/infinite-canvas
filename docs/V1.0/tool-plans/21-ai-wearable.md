# 21｜AI穿戴 `AI_WEARABLE`

> 把饰品或穿戴商品合成到模特

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/ai-wearable` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `dress` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/dress.tsx` |
| 字段数 | 13 |

## 1. 功能介绍

**一句话**：把饰品或穿戴商品合成到模特。

**使用场景**：饰品/眼镜/帽子/鞋等穿戴商品，要合成到模特身上且佩戴位置准确。

**交互定位**：穿戴部位、品类、模特与目标蒙版联动

**主操作路径**（取自 page-spec §4）：

1. 上传饰品
1. 选品类
1. 选部位匹配模特
1. 生成
1. 检查佩戴位置
1. 下载

**输入**：`checkType`, `imageMaskUrl`, `imageResultUrl`, `imageUrl`, `isSecondOperate`, `modelId`, `modelTabType`, `outputNum`, `productCategory`, `sceneTabType` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 穿戴商品上传
2. 商品品类
3. 穿戴模特
4. 数量
5. 结果

**布局骨架**：试衣工作区：顶部分步条、左服装/模特输入、右试穿结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`、`ImageResultGrid`

**响应式**：≤1199px 服装画廊置上；≤767px 双列服装卡，单品配置逐项展开。

**本工具布局要点**：

- 左侧为模特图、穿戴商品上传、佩戴区域、尺寸与角度微调；中间为模特画布；右侧为结果。
- 微调控件直接作用于商品图层变换，实时预览。

**控件清单**（来自原站实测）：

- 上传穿戴商品，建议用模特穿戴效果图
- 选择商品品类和穿戴模特
- 部位、角度与画面占比尽量相近
- 1–4张

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`GarmentTabs + GarmentMaskUploader + ModelPosePicker`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

品类改变可选穿戴部位和模特过滤；换模特不重新上传商品；商品/品类/模特全部必需；结果可回到原选择做单件重试。

**草稿与任务绑定**：

- 专用组件：`GarmentTabs + GarmentMaskUploader + ModelPosePicker`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:AI_WEARABLE`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 佩戴位置由区域选择 + 手动微调共同决定，两者冲突时以手动为准并提示。
- 商品尺寸比例需按人体部位归一（如耳环相对耳廓），避免大小失真。
- 结果保留图层参数，便于二次微调而不重新生成。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `当前模型单次最多 ${maxOutput} 张，已按能力收敛可选张数`
- `请先上传或选择穿戴模特参考图`
- `当前环境无法绘制蒙版（需要浏览器 Canvas）。`
- `当前环境无法导出蒙版 PNG。`
- `蒙版区域不可用，请重新绘制。`
- `当前网关不支持重试，请新建任务。`

**字段契约**（13 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `checkType` | — |
| `imageMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `imageResultUrl` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `isSecondOperate` | Switch/Slider；布尔开关或目录数值，不从名称猜范围 |
| `modelId` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `modelTabType` | — |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `productCategory` | — |
| `sceneTabType` | — |
| `targetMaskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `targetOriginUrl` | — |
| `targetResultUrl` | — |

## 4. 提示词

**事实**：`AI_WEARABLE` 源码中共 30 条字符串级提示词/指令，去噪后下表保留 5 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 提示词：商品佩戴在指定部位，符合该部位的人体结构与透视；金属/宝石材质需有环境反射。
- 强调佩戴的物理关系：耳环下垂受重力、眼镜架在鼻梁与耳侧、帽子压出发型形变。
- 禁止改变模特五官与妆造。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`ai-wearable.ts:460` · `buildWearablePrompt()`</sub>

```ts
export function buildWearablePrompt(values: WearableValues, capability: WearableCapability): string {
    const category = wearableCategoryOf(values.productCategory) ?? WEARABLE_CATEGORIES[0];
    const part = wearablePartOf(values.part) ?? WEARABLE_PARTS[0];
    const tab = wearableModelTabOf(values.modelTabType);
    const scene = wearableSceneTabOf(values.sceneTabType);
    const parts = [
        `把参考图中的${category.prompt}${part.prompt}，与模特参考图合成特写级穿戴效果。`,
        `模特取景：${tab.label}（${tab.hint}）。`,
        `场景：${scene.prompt}。`,
        "保持商品的颜色、材质、文字与 Logo 完全一致；按目标蒙版区域落位，透视、遮挡、接触阴影与高光随模特姿态变化。",
        "不要改变模特身份、体型与服装，不要新增未提供的商品，不要改变商品数量。",
    ];
    if (values.isSecondOperate) parts.push("这是二次操作：沿用上一次结果的模特姿态，只调整穿戴商品与落位。");
    if (!capability.modelReady) parts.push("（当前未配置生图模型，仅预览提示词。）");
    return parts.join(" ");
}
```

<sub>`ai-wearable.ts:632` · `prompt()`</sub>

```ts
const prompt = buildWearablePrompt(values, capability);
    const base = {
        provider: capability.provider,
        modelId: values.modelId || capability.modelId,
        productCategory: values.productCategory,
        part: values.part,
        modelTabType: values.modelTabType,
        sceneTabType: values.sceneTabType,
        checkType: values.checkType,
        outputNum: values.outputNum,
        isSecondOperate: values.isSecondOperate,
        productAssetId: values.productAssetId,
        modelAssetId: values.modelAssetId,
        productRegion: stableRegion(values.productRegion),
        targetRegion: stableRegion(values.targetRegion),
        prompt,
    }
```

**关键模板（代码原文）**：

<sub>`ai-wearable.ts:469` · `buildWearablePrompt`</sub>

```text
保持商品的颜色、材质、文字与 Logo 完全一致；按目标蒙版区域落位，透视、遮挡、接触阴影与高光随模特姿态变化。
```

<sub>`ai-wearable.ts:466` · `buildWearablePrompt`</sub>

```text
把参考图中的${category.prompt}${part.prompt}，与模特参考图合成特写级穿戴效果。
```

<sub>`ai-wearable.ts:470` · `buildWearablePrompt`</sub>

```text
不要改变模特身份、体型与服装，不要新增未提供的商品，不要改变商品数量。
```

<sub>`ai-wearable.ts:472` · `buildWearablePrompt`</sub>

```text
这是二次操作：沿用上一次结果的模特姿态，只调整穿戴商品与落位。
```

<sub>`ai-wearable.ts:473` · `buildWearablePrompt`</sub>

```text
（当前未配置生图模型，仅预览提示词。）
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `品类 / 模特页签 / 场景 / 检测类型为页面目录取值，chunk 枚举未确认，仅接受目录内取值` — `ai-wearable.ts:444`
- `直接提交，由 provider 自行拦截` — `ai-wearable.ts:188`
- `手部/腕部特写，部位收敛为手、腕、指` — `ai-wearable.ts:155`
- `特写放大 2.2×（围绕部位中心），` — `ai-wearable.ts:318`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，references 含模特图与商品图；部分场景需本地图层合成后再提交。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/dress.tsx` | `AiWearableWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/ai-wearable.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/ai-wearable.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/21-ai-wearable.md` | 原站实测布局/控件/验收 |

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

- 首饰小件在低分辨率下容易糊成一团。
- 透明材质（亚克力、水晶)合成后常丢失折射。

**相关测试**：`web/src/features/tools/adapters/ai-wearable.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 上传穿戴商品
- 💡 以模特穿戴效果图作为商品图，会为AI提供更好的作图参考
- 图片规则
- 上传商品图
- 从本地上传
- 从作品库选择
- 从商品库选择
- 10M以内，384*384 ~ 4096*4096
- 或试试这些
- 选择商品品类
- 选择商品品类
- 穿戴的商品品类
- 选择穿戴模特
- 选择穿戴模特
- 穿戴的部位与模特参考
- 选择生成张数
- 1
- 2
- 3
- 4

