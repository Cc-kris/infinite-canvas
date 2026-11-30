# 05｜高清放大 `SCALE_UP`

> 放大图片并增强细节

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ecommerce-suite/scale-up` |
| 分类 | 电商套图（`ecommerce-suite`） |
| 布局族 | `enhance` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 支持多单元提交 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/enhance.tsx` |
| 字段数 | 7 |

## 1. 功能介绍

**一句话**：放大图片并增强细节。

**使用场景**：老图分辨率不足，需要放大到可用于主图/印刷的尺寸，同时不引入涂抹感与假细节。

**交互定位**：倍率、面部增强、质量增强即时反映输出尺寸与限制

**主操作路径**（取自 page-spec §4）：

1. 上传图片
1. 选择倍率或自定义尺寸
1. 按需面部美化
1. 生成
1. 拖动前后对比
1. 下载/高清结果入库

**输入**：`enhanceFace`, `enhanceQuality`, `imageName`, `imageOutputHeight`, `imageOutputWidth`, `imageUrl`, `magnification`

**输出**：多单元结果，按单元聚合与单单元重试；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 原图上传
2. 变高清模式
3. 面部美化
4. 前后对比
5. 历史

**布局骨架**：增强工作区：左参数、中央放大对比、右下输出信息卡

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`SizeRatioControl`

**响应式**：≤1199px 表单在上、结果在下；≤767px 结果双列或单列，下载操作不溢出。

**本工具布局要点**：

- 左侧为放大倍数、目标宽高（联动锁比例）、细节强度与人脸增强开关；右侧为原图/结果 1:1 与放大区并排。
- 自定义尺寸时显示比例锁定状态，宽高非 step 整数倍就地报错。

**控件清单**（来自原站实测）：

- 模式：变高清、高清+2倍、高清+4倍、自定义
- 自定义时输出宽高可编辑
- 面部美化独立开关
- 上传区支持 jpg/jpeg/png/webp，最大4096×4096
- 中央原图/结果对比

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`EnhanceModeRadio + OutputSizeCalculator + BeforeAfterCompare`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

倍率切换实时重算输出尺寸与格式限制；自定义尺寸需保持合法比例；面部美化只影响人脸细节，不改变倍率；重上传保留模式但清除旧结果；生成中禁止替换源图。

**草稿与任务绑定**：

- 专用组件：`EnhanceModeRadio + OutputSizeCalculator + BeforeAfterCompare`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:SCALE_UP`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 输出宽高必须是正整数且为 limits.step 的整数倍（模型要求），自定义尺寸需保持原图比例，拖宽自动联动高。
- magnification 与手动宽高三选一：手动输入后倍数显示为“自定义”，不再反算。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `输出宽高比不能超过 ${limits.maxRatio}:1。`
- `该图片未检测到人脸，面部美化不可用。`
- `请先上传可用的原图。`
- `该任务未明确失败或结果状态未定，不能重新提交，请先查询状态。`
- `当前网关不支持按任务重试。`

**字段契约**（7 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `enhanceFace` | — |
| `enhanceQuality` | — |
| `imageName` | — |
| `imageOutputHeight` | — |
| `imageOutputWidth` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `magnification` | — |

## 4. 提示词

**事实**：`SCALE_UP` 源码中共 15 条字符串级提示词/指令，去噪后下表保留 4 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 先声明目标输出尺寸（${size}），再声明“严格保持原始构图、主体位置与比例，不新增/不删除/不改写画面内容”。
- 只提升清晰度、边缘锐度与纹理细节，抑制噪点与压缩伪影；禁止磨皮式平滑。
- 人脸/皮肤区域单独约束（保留毛孔与纹理，不做塑料感），避免人脸被“重绘”成另一个人。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`scale-up.ts:282` · `buildScaleUpPrompt()`</sub>

```ts
export function buildScaleUpPrompt(values: ScaleUpValues, output: ScaleUpOutput): string {
    const quality = scaleUpQuality(values.enhanceQuality);
    const size = output.width > 0 ? `${output.width}×${output.height}` : "与原图一致";
    const lines = [
        `对给定图片做高清放大与细节增强：输出尺寸 ${size}（${output.magnification ? `${output.magnification}×` : "自定义"}）。`,
        "严格保持原始构图、主体位置与比例，不新增、不删除、不改写画面内容；只提升清晰度、边缘锐度与纹理细节，抑制噪点与压缩伪影，避免过度锐化、光晕与塑料感。",
        `质量增强档位：${quality.label}（${quality.hint}）。`,
    ];
    if (values.enhanceFace) {
        lines.push("面部美化：仅对人脸区域做细节重建与皮肤纹理修复，保持人物身份特征与表情不变，不改变尺寸与构图。");
    } else {
        lines.push("面部美化：关闭，不做人脸专属处理。");
    }
    return lines.join("\n");
}
```

**关键模板（代码原文）**：

<sub>`scale-up.ts:287` · `buildScaleUpPrompt`</sub>

```text
严格保持原始构图、主体位置与比例，不新增、不删除、不改写画面内容；只提升清晰度、边缘锐度与纹理细节，抑制噪点与压缩伪影，避免过度锐化、光晕与塑料感。
```

<sub>`scale-up.ts:286` · `buildScaleUpPrompt`</sub>

```text
对给定图片做高清放大与细节增强：输出尺寸 ${size}（${output.magnification ?
```

<sub>`scale-up.ts:291` · `buildScaleUpPrompt`</sub>

```text
面部美化：仅对人脸区域做细节重建与皮肤纹理修复，保持人物身份特征与表情不变，不改变尺寸与构图。
```

<sub>`scale-up.ts:293` · `buildScaleUpPrompt`</sub>

```text
面部美化：关闭，不做人脸专属处理。
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `速度优先，细节重建较弱` — `scale-up.ts:30`
- `细节最丰富，耗时最长` — `scale-up.ts:32`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，单次请求超时按图片链路 10 分钟；结果尺寸校验不符即判失败，不裁剪冒充。
- 放大倍数影响耗时与费用，提交前在按钮旁显示目标尺寸。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/enhance.tsx` | `ScaleUpWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/scale-up.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/scale-up.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/05-scale-up.md` | 原站实测布局/控件/验收 |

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

- 4x 以上放大时文字与细线最先崩，需提示词限制“不重绘文字结构”，必要时先修字再放大。
- 人脸增强过度会改变身份特征，敏感场景应默认关闭。

**相关测试**：`web/src/features/tools/adapters/scale-up.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 变高清
- 高清 + 2倍放大
- 高清 + 4倍放大
- 自定义
- 面部美化：
- 重新上传
- 立即生成
- 下载图片
- 历史记录
- 原图
- 高清放大后
- 图片高清放大
- 放大清晰不失真，细节更丰富
- 从本地上传
- 从作品库选择
- 批量高清放大
- 拖拽图片到此处
- 支持jpg、jpeg、png、webp格式，
- 最大尺寸: 4096*4096
- 原图

