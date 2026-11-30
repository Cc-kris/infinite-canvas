# 15｜商品图 `NEW_REPLACE_BG_V2`

> 为商品生成新背景/场景图

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/new-replace-bg-v2` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `scene` |
| 能力 | `kind = image`，参考图必填 `false`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/scene.tsx` |
| 字段数 | 0 |

## 1. 功能介绍

**一句话**：为商品生成新背景/场景图。

**使用场景**：白底商品图要变成有氛围的场景图（桌面、户外、居家），用于详情页与投放素材。

**交互定位**：商品上传→抠图确认→场景模板或自定义→结果网格

**主操作路径**（取自 page-spec §4）：

1. 选择/上传背景
1. 导入商品并抠图
1. 调位置大小
1. 设置材质/锁定区域和融合强度
1. 生成
1. 分层调整后重试

**输入**：

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 场景推荐/自定义背景
2. 商品层
3. 材质/锁定层
4. 合成画布
5. 结果

**布局骨架**：场景工作区：左商品/场景配置、中央场景模板、右结果网格

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`ImageResultGrid`

**响应式**：≤1199px 场景在上、参数在下；≤767px 场景横滑、结果单列。

**本工具布局要点**：

- 左侧为背景上传/场景库、商品导入与抠图、位置大小旋转、材质与锁定区域、融合强度；中间为合成画布；右侧为结果。
- 商品在画布上的位置直接决定 fields.point/scale/rotate，所见即所提交。

**控件清单**（来自原站实测）：

- chunk 状态含 canvasData、sizeData、imageRecords、bgLayerRef、goodsLayerRef、bgMaskLayerRef、bgEraseLayerRef、bgExtractLayerRef、lockCutoutModal、weight=.7、sceneType=Recommend
- 页面是图层合成工作台而非简单两上传表单

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`SceneLayerComposer + SimilarityControl + SceneVariantGrid`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

背景/商品/材质/锁定层独立选择和抠图；拖动商品只更新 goods 层 point/scale/rotate；背景强度 weight 与场景类型进入任务快照；锁定层保护不应重绘区域；重置可分层撤销。

**草稿与任务绑定**：

- 专用组件：`SceneLayerComposer + SimilarityControl + SceneVariantGrid`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:NEW_REPLACE_BG_V2`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 商品与背景缺一不可；商品需先抠图（cutoutProvider），否则边缘会带原背景。
- 锁定区域（lockImageUrl）用于保护商品主体不被重绘，融合强度控制背景与商品的光影融合程度。
- 无 references 要求（requiresReferences=false），背景本身即输入主图。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `请先上传主体蒙版（白=商品主体），再确认使用。`
- `参考图 ${index + 1} 是主体蒙版（白色=商品主体，黑色=需要被替换的背景）`
- `当前网关不支持从失败任务重试。`

## 4. 提示词

**事实**：`NEW_REPLACE_BG_V2` 源码中共 50 条字符串级提示词/指令，去噪后下表保留 7 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 场景提示词分三段：① 场景描述（空间、材质、道具、氛围）② 光影（主光方向、色温、阴影落点）③ 商品约束（位置、比例、不得改变外观）。
- 落影是关键：必须描述商品与台面的接触阴影方向与软硬程度，否则商品像贴纸。
- 禁止新增与商品竞争视线的道具，避免详情页主体被抢。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`new-replace-bg-v2.ts:137` · `MAX_CUSTOM_SCENE_PROMPT()`</sub>

```ts
export const MAX_CUSTOM_SCENE_PROMPT = 200;

/* ============================== 输出规格 ============================== */

export const SCENE_OUTPUT_RATIOS = ["1:1", "4:5", "3:4", "16:9", "9:16"] as const;
export type SceneOutputRatio = (typeof SCENE_OUTPUT_RATIOS)[number];

export function isSceneOutputRatio(value: unknown): value is SceneOutputRatio {
    return typeof value === "string" && (SCENE_OUTPUT_RATIOS as readonly string[]).includes(value);
}
```

<sub>`new-replace-bg-v2.ts:393` · `customPrompt()`</sub>

```ts
const customPrompt = typeof record.customPrompt === "string" ? record.customPrompt.slice(0, MAX_CUSTOM_SCENE_PROMPT) : "";
    return {
        sceneType: sceneTypeId,
        templateId: template?.id ?? (sceneTypeId === "custom" ? "" : DEFAULT_NEW_REPLACE_BG_VALUES.templateId),
        customPrompt,
        weight: clampSceneWeight(record.weight),
        ratio: isSceneOutputRatio(record.ratio) ? record.ratio : DEFAULT_NEW_REPLACE_BG_VALUES.ratio,
        outputNum: (SCENE_OUTPUT_COUNTS as readonly number[]).includes(Number(record.outputNum))
            ? Number(record.outputNum)
            : DEFAULT_NEW_REPLACE_BG_VALUES.outputNum,
        transform: clampSceneTransform(record.transform as Partial<SceneTransform> | undefined),
        layers: readLayers(record.layers),
        cutoutMode: isSceneCutoutMode(record.cutoutMode) ? record.cutoutMode : "mask",
        cutoutConfirmed: record.cutoutConfirmed === true,
        lockCutout: record.lockCutout !== false,
        withMaterial: record.withMaterial !== false,
        goodsAssetId: typeof record.goodsAssetId === "string" ? record.goodsAssetId : "",
        goodsName: typeof record.goodsName === "string" ? record.goodsName.slice(0, 120) : "",
        bgAssetId: typeof record.bgAssetId === "string" ? record.bgAssetId : "",
        maskAssetId: typeof record.maskAssetId === "string" ? record.maskAssetId : "",
    }
```

**关键模板（代码原文）**：

<sub>`new-replace-bg-v2.ts:478` · `buildNewReplaceBgPrompt`</sub>

```text
商品位置：画面横向 ${Math.round(rounded.x * 100)}%、纵向 ${Math.round(rounded.y * 100)}%；缩放 ${Math.round(rounded.scale * 100)}%；旋转 ${rounded.rotate}°。
```

<sub>`new-replace-bg-v2.ts:474` · `buildNewReplaceBgPrompt`</sub>

```text
背景相似度 ${Math.round(values.weight * 100)}%（${sceneWeightLabel(values.weight)}）：数值越高，生成背景越接近参考图，商品细节必须保留。
```

<sub>`new-replace-bg-v2.ts:467` · `buildNewReplaceBgPrompt`</sub>

```text
把商品放进新的场景背景里，保持商品本体不变（不改变形状、logo、颜色和材质）。
```

<sub>`new-replace-bg-v2.ts:288` · `sceneWeightLabel`</sub>

```text
在原图上涂出商品主体，蒙版 PNG 随请求一起提交
```

<sub>`new-replace-bg-v2.ts:480` · `buildNewReplaceBgPrompt`</sub>

```text
锁定商品轮廓：商品边缘与主体内部不重绘。
```

<sub>`new-replace-bg-v2.ts:322` · `resolveCutoutReadiness`</sub>

```text
请核对抠图边缘后点击「确认使用」。
```

<sub>`new-replace-bg-v2.ts:480` · `buildNewReplaceBgPrompt`</sub>

```text
允许重绘商品附近的环境过渡。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `节日氛围背景，暖色灯光与轻微散景装饰，商品位于画面中心偏下，喜庆不杂乱` — `new-replace-bg-v2.ts:128`
- `干净的纯白影棚背景，柔和顶光与轻微接地阴影，商品居中，商业产品摄影` — `new-replace-bg-v2.ts:86`
- `浅灰白大理石台面，背景米色墙，柔光侧逆光，台面反射自然，极简质感` — `new-replace-bg-v2.ts:92`
- `户外草地与柔和阳光，背景虚化的树木与天空，自然投影，清爽通透` — `new-replace-bg-v2.ts:104`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = false`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，主图为合成后的画布；result 尺寸与画布一致。
- 融合强度作为独立参数进入 fields，与提示词共同决定“实拍感”。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/scene.tsx` | `SceneWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/new-replace-bg-v2.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/new-replace-bg-v2.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/15-new-replace-bg-v2.md` | 原站实测布局/控件/验收 |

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

- 抠图边缘残留会导致融合处出现灰边。
- 强反射商品（玻璃、金属）在场景中容易丢失环境反射。

**相关测试**：`web/src/features/tools/adapters/new-replace-bg-v2.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


