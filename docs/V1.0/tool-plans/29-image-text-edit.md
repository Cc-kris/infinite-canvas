# 29｜图片文字编辑 `IMAGE_TEXT_EDIT`

> 直接编辑图片中的文本框

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/image-text-edit` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `text` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/image-text-edit.tsx` |
| 字段数 | 8 |

## 1. 功能介绍

**一句话**：直接编辑图片中的文本框。

**使用场景**：图上的文案要改（价格、卖点、语言），但不想重新排版整张图。

**交互定位**：画布文本框选择、内容编辑、尺寸保持和结果回写；补充工具

**主操作路径**（取自 page-spec §4）：

1. 上传图片
1. 识别/新增文本框
1. 逐个改文字和样式
1. 检查溢出
1. 导出/保存

**输入**：`boxes`, `imageFormat`, `imageHeight`, `imageName`, `imageSize`, `imageUrl`, `imageWidth`, `resultImageUrl`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 图片文字画布
2. 文本框列表
3. 属性编辑
4. 导出

**布局骨架**：文字工作区：左文字/字体参数、中央画布文本框、右预览

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`InteractiveCanvas / PropertyInspector`

**响应式**：≤1199px SVG 预览与参数上下排列；≤767px 代码编辑与预览分 Tab。

**本工具布局要点**：

- 左侧为文本框列表（boxes）、字体字号颜色与对齐；中间为画布上的可点击文本框；右侧为结果预览。
- 文本框在画布上高亮显示，点击即定位到对应字段。

**控件清单**（来自原站实测）：

- 字段 boxes、图片尺寸/格式、resultImageUrl
- 每个 box 有位置、尺寸、文本和样式，中央画布与右侧属性联动

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`TextLayerCanvas + FontPropertyPanel + TextBoxList`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

选画布文字框同步选右侧条目；编辑内容/字体/位置实时改 boxes；删除可撤销；导出前检查溢出和缺字；原图永不被覆盖。

**草稿与任务绑定**：

- 专用组件：`TextLayerCanvas + FontPropertyPanel + TextBoxList`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:IMAGE_TEXT_EDIT`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- boxes 是最小编辑单元：文本、位置、字号、颜色、对齐；改哪个框只影响哪个框。
- 编辑后需重排渲染，避免直接覆盖原图像素导致背景脏污。
- resultImageUrl 保存渲染结果，可回退到上一版。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `图片文字编辑单次只输出 1 张，数量字段不可改写。`
- `请先上传要编辑文字的图片。`
- `当前网关不支持按任务重试。`

**字段契约**（8 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `boxes` | — |
| `imageFormat` | — |
| `imageHeight` | — |
| `imageName` | — |
| `imageSize` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `imageWidth` | — |
| `resultImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |

## 4. 提示词

**事实**：`IMAGE_TEXT_EDIT` 源码中共 18 条字符串级提示词/指令，去噪后下表保留 3 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 文字编辑提示词：在原位置按原样式替换为指定文本，保持字体风格、字重、颜色与倾斜一致。
- 背景需保持干净：清除旧文字残留，不引入涂抹痕迹。
- 长度变化时按“同字号优先换行、仍超长再缩字号”的顺序处理。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`image-text-edit.ts:552` · `composeImageTextEditFields()`</sub>

```ts
export function composeImageTextEditFields(snapshot: ImageTextEditSnapshot): Record<string, unknown> {
    return {
        boxes: snapshot.boxes.map((box) => ({
            id: box.id,
            text: box.text,
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            fontSize: box.fontSize,
            fontWeight: box.fontWeight,
            align: box.align,
            color: box.color,
            fontId: box.fontId,
        })),
        imageFormat: snapshot.imageFormat,
        imageHeight: snapshot.imageHeight,
        imageName: snapshot.imageName,
        imageSize: snapshot.imageSize,
        imageUrl: snapshot.imageUrl,
        imageWidth: snapshot.imageWidth,
        // 输出字段：提交时为上一次结果（可能为空），成功后由结果回写，绝不预填假地址。
        resultImageUrl: "",
    };
}
```

<sub>`image-text-edit.ts:579` · `encodePromptValue()`</sub>

```ts
function encodePromptValue(value: unknown): string {
    if (value === null || value === undefined) return "";
    return String(value).replace(/[\s;｜]+/g, (match) => encodeURIComponent(match));
}
```

**关键模板（代码原文）**：

<sub>`image-text-edit.ts:619` · `parseImageTextEditPrompt`</sub>

```text
字体列表是本地可渲染的预览字族（上游字体库未取证），fontId 原样透传；溢出与缺字提示按本地字宽模型估算，提交前请自行确认。原图只作为参考图上传，不会被覆盖。
```

<sub>`image-text-edit.ts:596` · `buildImageTextEditPrompt`</sub>

```text
图片文字编辑｜${snapshot.imageName || "未命名图片"}
```

<sub>`image-text-edit.ts:601` · `boxLines`</sub>

```text
原图作为参考图提供，只在上述文字框内替换文字，保持其余像素不变
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `尚无结果：上传图片、框选文字框并填写文字后点击“生成图片文字”。` — `image-text-edit.ts:256`
- `上传图片后可框选或新增文字框；画布选中与右侧属性面板始终同步。` — `image-text-edit.ts:622`
- `还没有文字框：在画布上拖拽框选，或点“新增文字框”。` — `image-text-edit.ts:623`
- `文字框已清空，下方结果来自旧快照。` — `image-text-edit.ts:270`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，携带原图与 boxes 编辑指令；结果按原图尺寸回填。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/image-text-edit.tsx` | `ImageTextEditWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/image-text-edit.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/image-text-edit.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/29-image-text-edit.md` | 原站实测布局/控件/验收 |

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

- 中文与拉丁字体混排替换后字形差异明显。
- 旧文字压在产品上时，擦除容易伤及产品细节。

**相关测试**：`web/src/features/tools/adapters/image-text-edit.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


