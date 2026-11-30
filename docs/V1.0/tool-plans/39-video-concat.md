# 39｜视频拼接 `VIDEO_CONCAT`

> 拼接多个视频片段并设置封面

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ai-video/video-concat` |
| 分类 | AI视频（`ai-video`） |
| 布局族 | `video` |
| 能力 | `kind = video`，参考图必填 `true`，源视频 `true`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `supplemental` |
| 工作区组件 | `web/src/components/tools/workspaces/video.tsx` |
| 字段数 | 10 |

## 1. 功能介绍

**一句话**：拼接多个视频片段并设置封面。

**使用场景**：多条素材片段要拼成一条成片，统一比例、加封面、控制总时长。

**交互定位**：时间线排序、片段裁剪、封面、比例与总时长；补充工具

**主操作路径**（取自 page-spec §4）：

1. 导入多个视频
1. 排序
1. 逐段裁剪
1. 设封面和比例
1. 预览全片
1. 导出拼接视频

**输入**：`editType`, `imageFormat`, `imageHeight`, `imageSize`, `imageUrl`, `imageWidth`, `videoCoverUrl`, `videoList`, `videoRatio`, `videoTime`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 片段列表
2. 预览播放器
3. 排序/裁剪
4. 封面与比例
5. 导出

**布局骨架**：视频工作区：左分步配置、中央分镜/时间线、右播放器与任务状态

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`VideoTimeline / VideoResultPlayer`

**响应式**：≤1199px 播放器置上、时间线全宽；≤767px 上传/分镜/播放分步，禁止把多轨压成不可点小图标。

**本工具布局要点**：

- 左侧为片段列表（可拖拽排序）、裁剪起止、比例、封面选择与输出格式；中间为时间轴；右侧为成片预览。
- 片段顺序即 videoList 顺序，拖拽改变顺序立即反映到预览。

**控件清单**（来自原站实测）：

- 字段 videoList/videoTime/videoRatio/videoCoverUrl/editType
- 与 AI_VIDEO_EDITING 明确区分：本页是片段编排和拼接
- 左侧片段列表，中央预览，下方顺序/时长，右侧封面比例导出

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

拖拽排序即时更新总时长和预览顺序；单片裁剪改变 videoTime；封面可来自帧或上传图片；比例只改输出画布；任一片段失败可单独替换，不重传全部。

**草稿与任务绑定**：

- 专用组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:VIDEO_CONCAT`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- 拼接以 videoList 顺序串行执行，每段可单独裁剪（clipStart/clipEnd）。
- videoRatio 统一输出比例，源片段比例不一致时按填充/裁切策略处理。
- videoCoverUrl 指定封面帧，未指定时取首帧。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `当前模型走插件脚本通道，脚本是否消费多段视频没有证据，按不支持处理。`
- `未知通道（apiFormat=${apiFormat || "空"}），无法确认多段视频会被发送。`
- `该工具无法在本地网关执行`

**字段契约**（10 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `editType` | — |
| `imageFormat` | — |
| `imageHeight` | — |
| `imageSize` | — |
| `imageUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `imageWidth` | — |
| `videoCoverUrl` | — |
| `videoList` | — |
| `videoRatio` | — |
| `videoTime` | — |

## 4. 提示词

**事实**：`VIDEO_CONCAT` 源码中共 31 条字符串级提示词/指令，去噪后下表保留 5 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 拼接本身不需要生成提示词；若需要转场与统一风格，提示词只描述“转场类型与整体调色倾向”。
- 避免生成式重绘：拼接是剪辑操作，不应改变片段内容。
- 封面要求：主体清晰、有文字安全区。

**关键模板（代码原文）**：

<sub>`video-concat.ts:424` · `buildVideoConcatPrompt`</sub>

```text
片段 ${index + 1}：${clip.name}，取 ${formatVideoConcatDuration(clip.startMs)}–${formatVideoConcatDuration(clip.endMs)}（有效 ${formatVideoConcatDuration(ms)}）。
```

<sub>`video-concat.ts:419` · `buildVideoConcatPrompt`</sub>

```text
把 ${state.clips.length} 段参考视频按给定顺序首尾拼成 1 条连续视频，${state.videoRatio} 画幅，目标时长 ${seconds || "未知"} 秒。
```

<sub>`video-concat.ts:427` · `buildVideoConcatPrompt`</sub>

```text
衔接处保持原始节奏，不加转场特效、不加字幕、不改画面内容与声音。
```

<sub>`video-concat.ts:569` · `trims`</sub>

```text
只接受 1 段视频的通道会把其余片段丢掉
```

<sub>`video-concat.ts:570` · `trims`</sub>

```text
输出比例决定成片画幅
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `→ **只提交第 1 段，其余静默丢弃**； * - http（自定义协议）：` — `video-concat.ts:10`
- `切换到支持视频输入的模型/通道（如 OpenAI /videos）` — `video-concat.ts:393`
- `拼接必须把每段视频真实上传给 provider` — `video-concat.ts:568`
- `先查询任务状态，确认无产物后再决定是否重提交` — `video-concat.ts:430`

## 5. 后端逻辑

**能力声明**：视频生成（提交后轮询，耗时以分钟计）。`requiresReferences = true`，`requiresVideo = true`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = video` 分派：提交后轮询 provider 取进度与结果，长任务靠任务卡展示阶段，避免用户重复提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- video 任务（requiresVideo=true）：本地或服务端按顺序合流，结果 URL 落库。
- 总时长受各段裁剪影响，提交前显示合计时长。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/video.tsx` | `VideoConcatWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/video-concat.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/video-concat.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/39-video-concat.md` | 原站实测布局/控件/验收 |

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

- 源片段编码参数不一致会导致合流失败或音画不同步。
- 批量拼接耗时长，需进度可见。

**相关测试**：`web/src/features/tools/adapters/video-concat-local.test.ts`、`web/src/features/tools/adapters/video-concat.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。


