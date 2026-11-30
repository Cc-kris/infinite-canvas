# 16｜商品替换 `REPLACE_GOODS`

> 将场景中的原商品替换为新商品

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/product-design/replace-goods` |
| 分类 | 商品图设计（`product-design`） |
| 布局族 | `replace` |
| 能力 | `kind = image`，参考图必填 `true`，源视频 `false`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/replace.tsx` |
| 字段数 | 22 |

## 1. 功能介绍

**一句话**：将场景中的原商品替换为新商品。

**使用场景**：已有场景图（模特手持/桌面摆拍），要把里面的商品换成自家商品，保持姿态与光影。

**交互定位**：目标商品与新商品双输入；位置、缩放、旋转和蒙版可视化

**主操作路径**（取自 page-spec §4）：

1. 上传参考场景
1. 选择原商品
1. 上传替换商品
1. 透视/扭曲定位
1. 设场景变化程度
1. 生成
1. 逐SKU检查

**输入**：`config`, `cutoutProvider`, `denoiseStrength`, `height`, `imageName`, `imageOutputHeight`, `imageOutputWidth`, `imageUrl`, `lockImageUrl`, `maskUrl` 等

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 参考场景画布
2. 透视/扭曲工具
3. 商品与锁定区域
4. 场景变化程度
5. 结果

**布局骨架**：双对象合成：左双输入、中央位置/蒙版编辑、右合成结果

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`MaskEditor`、`SizeRatioControl`

**响应式**：≤1199px 双图上传上下排列；≤767px 参考/模特分 Tab 并持续显示两张缩略图。

**本工具布局要点**：

- 左侧为源场景、目标商品上传与抠图、位置/旋转/缩放、锁定区域与去噪强度；中间为画布；右侧为结果。
- source 与 target 两套几何（point/scale/rotate 与 targetConfig）分别记录替换前后的位置。

**控件清单**（来自原站实测）：

- 工具快捷键透视T、扭曲N，Ctrl+拖动扭曲，左右键切画布
- 生成尺寸1024×1024
- 场景变化程度不变/高
- 4张
- 多商品批量替换

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`PerspectiveWarpCanvas + LayerLockPanel + SkuWorkspaceSwitcher`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

透视/扭曲改变 targetConfig 而非简单缩放；锁定图/蒙版保护原场景；变化程度控制背景重绘；切画布保留各SKU独立配置；未完成商品定位禁用提交。

**草稿与任务绑定**：

- 专用组件：`PerspectiveWarpCanvas + LayerLockPanel + SkuWorkspaceSwitcher`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:REPLACE_GOODS`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 源商品区域需蒙版（maskUrl）或锁定图，保证只替换该区域。
- 替换后需重算光影：denoiseStrength 控制融合处噪点，避免新商品像贴上去的。
- 两套 origin/result URL 成对保存，便于对比与回退。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `当前画布不支持导出 PNG`
- `当前环境无法创建画布，不能导出保护蒙版`
- `当前环境无法创建画布，不能生成落位导引图`

**字段契约**（22 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `config` | — |
| `cutoutProvider` | — |
| `denoiseStrength` | — |
| `height` | — |
| `imageName` | — |
| `imageOutputHeight` | — |
| `imageOutputWidth` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `lockImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `maskUrl` | MaskEditor 导出 PNG；须与原图同尺寸 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `point` | — |
| `ratio` | RatioCards/Select；仅 provider 返回比例 |
| `rotate` | — |
| `scale` | — |
| `sourceImageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| … | 其余 6 个字段见 `tool_specs.json` |

## 4. 提示词

**事实**：`REPLACE_GOODS` 源码中共 26 条字符串级提示词/指令，去噪后下表保留 7 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 替换提示词：把区域内的原商品替换为目标商品，保持原有姿态、握持关系与遮挡顺序。
- 光影一致：新商品的高光方向、色温、阴影与场景一致。
- 禁止改变背景、道具与人物；只替换商品本体。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`replace-goods.ts:891` · `REPLACE_GOODS_PROMPT_MAX()`</sub>

```ts
export const REPLACE_GOODS_PROMPT_MAX = 800;

export function composeReplaceGoodsPrompt(snapshot: ReplaceGoodsUnitSnapshot): string {
    const change = REPLACE_GOODS_SCENE_CHANGES.find((item) => item.id === snapshot.sceneChange)?.label ?? "不变";
    const point = `${Math.round(snapshot.point.x * 100)}%,${Math.round(snapshot.point.y * 100)}%`;
    const text = [
        "第 1 张是参考场景，第 2 张是替换商品",
        snapshot.skuCount > 1 ? `（第 ${snapshot.skuIds.indexOf(snapshot.skuId) + 1}/${snapshot.skuCount} 个商品）` : "",
        "。把场景里的原商品整体换成第 2 张图中的商品：保留原商品的透视、朝向、接触面与投影关系，",
        `落位按导引图四边形（中心 ${point}，缩放 ${snapshot.scale.toFixed(2)}×，旋转 ${Math.round(snapshot.rotate)}°）贴合；`,
        "商品材质、纹理、logo 与颜色严格来自第 2 张图，不要凭空重绘商品本体；",
        "导引图或蒙版中白色锁定区域（场景、道具、背景）不得改动；",
        `场景变化程度：${change}。`,
        snapshot.sceneChange === "none" ? "背景保持原样，只重算新商品的受光与落地阴影。" : "按场景重新打光，允许背景适度重绘但保持构图与镜头一致。",
        "输出 1:1 方形成片，不要残留原商品边缘或重影。",
    ]
        .filter(Boolean)
        .join("")
        .slice(0, REPLACE_GOODS_PROMPT_MAX);
    return text;
}
```

<sub>`replace-goods.ts:893` · `composeReplaceGoodsPrompt()`</sub>

```ts
export function composeReplaceGoodsPrompt(snapshot: ReplaceGoodsUnitSnapshot): string {
    const change = REPLACE_GOODS_SCENE_CHANGES.find((item) => item.id === snapshot.sceneChange)?.label ?? "不变";
    const point = `${Math.round(snapshot.point.x * 100)}%,${Math.round(snapshot.point.y * 100)}%`;
    const text = [
        "第 1 张是参考场景，第 2 张是替换商品",
        snapshot.skuCount > 1 ? `（第 ${snapshot.skuIds.indexOf(snapshot.skuId) + 1}/${snapshot.skuCount} 个商品）` : "",
        "。把场景里的原商品整体换成第 2 张图中的商品：保留原商品的透视、朝向、接触面与投影关系，",
        `落位按导引图四边形（中心 ${point}，缩放 ${snapshot.scale.toFixed(2)}×，旋转 ${Math.round(snapshot.rotate)}°）贴合；`,
        "商品材质、纹理、logo 与颜色严格来自第 2 张图，不要凭空重绘商品本体；",
        "导引图或蒙版中白色锁定区域（场景、道具、背景）不得改动；",
        `场景变化程度：${change}。`,
        snapshot.sceneChange === "none" ? "背景保持原样，只重算新商品的受光与落地阴影。" : "按场景重新打光，允许背景适度重绘但保持构图与镜头一致。",
        "输出 1:1 方形成片，不要残留原商品边缘或重影。",
    ]
        .filter(Boolean)
        .join("")
        .slice(0, REPLACE_GOODS_PROMPT_MAX);
    return text;
}
```

**关键模板（代码原文）**：

<sub>`replace-goods.ts:899` · `change`</sub>

```text
。把场景里的原商品整体换成第 2 张图中的商品：保留原商品的透视、朝向、接触面与投影关系，
```

<sub>`replace-goods.ts:901` · `change`</sub>

```text
商品材质、纹理、logo 与颜色严格来自第 2 张图，不要凭空重绘商品本体；
```

<sub>`replace-goods.ts:902` · `change`</sub>

```text
导引图或蒙版中白色锁定区域（场景、道具、背景）不得改动；
```

<sub>`replace-goods.ts:904` · `change`</sub>

```text
按场景重新打光，允许背景适度重绘但保持构图与镜头一致。
```

<sub>`replace-goods.ts:905` · `change`</sub>

```text
输出 1:1 方形成片，不要残留原商品边缘或重影。
```

<sub>`replace-goods.ts:48` · `（模块顶层）`</sub>

```text
按场景重新打光与投影，背景允许明显重绘
```

<sub>`replace-goods.ts:401` · `missingRef`</sub>

```text
生成数量需在 1–4 之间
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `（N / Ctrl+拖动）：只改这一个角，形成任意扭曲； * -` — `replace-goods.ts:357`
- `自由拖动任意一角，Ctrl+拖动直接进入扭曲` — `replace-goods.ts:66`
- `背景保持原样，只重算新商品的受光与落地阴影。` — `replace-goods.ts:904`
- `第 1 张是参考场景，第 2 张是替换商品` — `replace-goods.ts:897`

## 5. 后端逻辑

**能力声明**：图像生成/编辑（一次请求一张或一批）。`requiresReferences = true`，`requiresVideo = false`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- image 任务，主图为合成画布 + 目标商品参考图；输出尺寸与原场景一致。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/replace.tsx` | `ReplaceGoodsWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/replace-goods.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/replace-goods.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/16-replace-goods.md` | 原站实测布局/控件/验收 |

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

- 手部与商品接触区域最难，容易出现“手指穿透”。
- 目标商品尺寸比例失调会显得不真实。

**相关测试**：`web/src/components/tools/workspaces/replace.test.tsx`、`web/src/features/tools/adapters/replace-goods-outcome.test.ts`、`web/src/features/tools/adapters/replace-goods.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 💡 温馨提示：支持上传多张商品图进行批量替换
- 商品替换
- 上传参考图，一键替换商品，快来替换您的商品吧~
- 上传参考图
- 键盘快捷键
- 工具快捷键
- 透视
- T
- 扭曲
- N
- 画布快捷操作
- 扭曲
- Ctrl+拖动
- 向右切换画布
- 键盘右键
- 向左切换画布
- 键盘左键
- 生成尺寸: 1024x1024
- 参考图场景变化程度：
- 不变

