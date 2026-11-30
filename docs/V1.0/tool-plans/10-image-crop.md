# 10｜图片裁剪 `IMAGE_CROP`

> 按比例或平台规格裁剪图片

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/smart-edit/image-crop` |
| 分类 | 智能修图（`smart-edit`） |
| 布局族 | `crop` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/crop.tsx` |
| 字段数 | 12 |

## 1. 功能介绍

**一句话**：按比例或平台规格裁剪图片。

**使用场景**：一张图要同时产出平台要求的多规格尺寸（1:1 主图、3:4 详情、16:9 场景），且不切掉主体。

**交互定位**：裁剪框、平台预设、自由比例和输出尺寸同步

**主操作路径**（取自 page-spec §4）：

1. 上传
1. 选平台或自由比例
1. 拖动裁剪框
1. 核对目标像素
1. 应用
1. 下载/保存

**输入**：`activeTab`, `contentUrl`, `imageCropUrl`, `imageFormat`, `imageHeight`, `imageSize`, `imageUrl`, `imageWidth`, `platform`, `platformTitle` 等

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 裁剪画布与历史
2. 尺寸调整
3. 比例调整
4. 平台预设
5. 自定义尺寸

**布局骨架**：裁剪工作区：左平台/比例、中央裁剪框、右输出预览

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`SizeRatioControl`

**响应式**：≤1199px 坐标编辑器全宽；≤767px 画布/属性分 Tab，保留撤销与精确数值输入。

**本工具布局要点**：

- 左侧为比例预设（平台规格表）、自定义宽高与裁剪模式（智能主体/手动/留白）；右侧为裁剪框与结果预览。
- 选平台规格时自动带出宽高与建议留白，并显示该规格的命名。

**控件清单**（来自原站实测）：

- 自由裁剪
- Amazon 1600²、Walmart 2000²、Etsy 2000²、Temu 1200²、Shopify 方/横/竖、SHEIN 1340×1785 等平台
- 目标宽/高和保存自定义尺寸
- 撤销/重做/重置/重新上传/下载

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`CropCanvas + PlatformPresetGrid + PixelSizeForm`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

选择平台同时写入平台、比例和像素尺寸；手动拖框切为自由裁剪但不删除预设；锁定比例时拖角保持比例；换图重置画布变换；下载使用当前裁剪结果。

**草稿与任务绑定**：

- 专用组件：`CropCanvas + PlatformPresetGrid + PixelSizeForm`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:IMAGE_CROP`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 本地裁剪优先：能纯几何完成的绝不上模型，只有“智能构图/留白补全”才走 image 任务。
- selectedMode 区分智能与手动，切换模式保留已选比例但重置裁剪框。
- 输出格式与质量（imageFormat/imageSize）独立于内容，不参与画面语义。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `当前环境无法创建 2D 画布，裁剪不可用`

**字段契约**（12 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `activeTab` | — |
| `contentUrl` | — |
| `imageCropUrl` | — |
| `imageFormat` | — |
| `imageHeight` | — |
| `imageSize` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `imageWidth` | — |
| `platform` | — |
| `platformTitle` | — |
| `ratio` | RatioCards/Select；仅 provider 返回比例 |
| `selectedMode` | — |

## 4. 提示词

**事实**：`IMAGE_CROP` 源码中共 10 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 裁剪类请求的提示词只在需要“构图优化/留白补全”时使用，内容为：保持主体完整与视觉中心、按目标比例重新构图。
- 禁止改变商品本身：不新增道具、不改颜色、不改文字。
- 需要留白时明确留白方向与占比上限，避免主体被缩小到不可识别。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`image-crop.ts:533` · `composeImageCropFields()`</sub>

```ts
export function composeImageCropFields(snapshot: ImageCropSnapshot, media: ImageCropMedia): Record<string, unknown> {
    return {
        activeTab: snapshot.selectedMode,
        contentUrl: media.contentUrl ?? snapshot.sourceUrl,
        imageCropUrl: media.imageCropUrl ?? "",
        imageFormat: snapshot.plan.mimeType,
        imageHeight: snapshot.plan.outputHeight,
        imageSize: media.imageSize ?? 0,
        imageUrl: media.imageUrl || snapshot.sourceUrl,
        imageWidth: snapshot.plan.outputWidth,
        platform: snapshot.platform,
        platformTitle: snapshot.platformTitle,
        ratio: snapshot.ratio,
        selectedMode: snapshot.selectedMode,
    };
}
```

<sub>`image-crop.ts:59` · `PROMPT_KEYS()`</sub>

```ts
const PROMPT_KEYS = ["activeTab", "contentUrl", "imageCropUrl", "imageFormat", "imageHeight", "imageSize", "imageUrl", "imageWidth", "platform", "platformTitle", "ratio", "selectedMode"] as const;

/**
 * 机器可读配置行：12 个字段以 `key=value` 落进 prompt，任务快照刷新后仍可完整还原（防丢参）。
 * 空格与换行会被 `normalizePrompt` 归并，所以值里不出现空格（URL 已 encode）。
 */
export function buildImageCropPrompt(snapshot: ImageCropSnapshot, media: ImageCropPromptMedia): string {
    const fields = composeImageCropFields(snapshot, media);
    const line = PROMPT_KEYS.map((key) => `${key}=${encodePromptValue(fields[key])}`).join(";");
    return [
        `图片裁剪｜${snapshot.platformTitle} ${snapshot.plan.outputWidth}×${snapshot.plan.outputHeight}`,
        `裁剪框 ${snapshot.plan.sx},${snapshot.plan.sy},${snapshot.plan.sw},${snapshot.plan.sh}`,
        `源图 ${snapshot.sourceName || "未命名"}`,
        `配置 ${line}`,
    ].join("｜");
}
```

**关键模板（代码原文）**：

<sub>`image-crop.ts:62` · `（模块顶层）`</sub>

```text
落进 prompt，任务快照刷新后仍可完整还原（防丢参）。 * 空格与换行会被
```

<sub>`image-crop.ts:5` · `（模块顶层）`</sub>

```text
真实绘制（旋转/翻转/裁剪/缩放）， * 产出的 Blob 就是用户下载与入库的那份字节，不做任何占位图； * - 结果必须经
```

<sub>`image-crop.ts:191` · `now`</sub>

```text
资产入库未返回可用地址
```

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- 纯裁剪走本地 canvas 导出，零模型调用；智能模式才提交 image 任务并携带目标宽高。
- 结果命名带比例与平台标签，便于批量入库检索。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/crop.tsx` | `CropWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/image-crop.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/image-crop.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/10-image-crop.md` | 原站实测布局/控件/验收 |

## 7. 验收与风险

**验收要点**：

1. 空态：未满足必填时不发请求，按钮禁用并给出具体原因（不是通用“请完善信息”）。
2. 正链：按主操作路径走通一次真实任务，结果与输入快照可对应。
3. 失败态：构造一次 provider 失败，确认保留全部输入与工作数据且可原快照重试。
4. 批量：部分失败只重试失败单元，成功单元不重复生成。

**页面级验收（page-spec §8）**：

1. 首屏能看到并操作本页独有区域与控件，不是通用任务卡片；上述全部主流程可实际走通。
2. 逐项验证第 3 节联动；源图替换、Tab 切换、数量/语言/比例变化不会串改无关状态。
3. 上传失败、生成失败、部分失败、刷新恢复均按第 5 节执行；结果与提交快照一致。
4. 1920/1440/1024/768/390px 下无关键控件消失；深色模式、键盘操作和移动端主要流程可用。

**风险与坑**：

- 智能裁剪在主体贴边时可能切掉边缘细节，需人工复核。
- 多规格批量导出易产生命名冲突，需要唯一键。

**相关测试**：`web/src/components/tools/workspaces/crop.test.tsx`、`web/src/features/tools/adapters/image-crop.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 重置
- 撤销
- 重做
- 重新上传
- 下载图片
- 真人换模特2.0
- 历史记录
- 图片裁剪
- 上传图片，裁剪图片为任何尺寸/比例
- 从本地上传
- 从作品库选择
- 从商品库选择
- 或 拖拽/粘贴 图片到此处（免费限单张，付费解锁 100 张批量上传）
- 支持jpg、jpeg、png、webp，10M以内，384*384 ~ 4096*4096
- 尺寸调整
- 比例调整
- 自由裁剪
- 亚马逊
- 1600 × 1600
- 沃尔玛

