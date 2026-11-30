# 38｜视频翻译 `VIDEO_TRANSLATION`

> 翻译视频语音并可选口型同步

| 项 | 值 |
| --- | --- |
| 路由 | `/tools/ai-video/video-translation` |
| 分类 | AI视频（`ai-video`） |
| 布局族 | `video` |
| 能力 | `kind = video`，参考图必填 `false`，源视频 `true`，提示词必填 `true` |
| 批量 | 单结果工具 |
| 来源 | `original` |
| 工作区组件 | `web/src/components/tools/workspaces/video-translation.tsx` |
| 字段数 | 7 |

## 1. 功能介绍

**一句话**：翻译视频语音并可选口型同步。

**使用场景**：把中文口播视频翻成外语，需要字幕替换，可选口型同步。

**交互定位**：源/目标语言、口型同步能力检查、输出数量和播放器对比

**主操作路径**（取自 page-spec §4）：

1. 上传视频
1. 确认识别语言
1. 选目标语言
1. 决定是否口型同步
1. 生成
1. 对照字幕/语音/口型
1. 下载

**输入**：`lipSync`, `outputNum`, `sourceLanguage`, `sourceVideoName`, `sourceVideoUrl`, `targetLanguage`, `videoType`

**输出**：单条结果；结果可下载、存为资产、发送到画布，并保留本次输入快照。

## 2. 前端布局

**区域划分**（左→右 / 上→下）：

1. 原视频
2. 高级模式
3. 目标语言
4. 口型同步
5. 翻译结果

**布局骨架**：视频工作区：左分步配置、中央分镜/时间线、右播放器与任务状态

**关键组件**：`ToolPageHeader`、`AssetUploader`、`CapabilityNotice`、`TaskStatusPanel`、`VideoTimeline / VideoResultPlayer`

**响应式**：≤1199px 播放器置上、时间线全宽；≤767px 上传/分镜/播放分步，禁止把多轨压成不可点小图标。

**本工具布局要点**：

- 左侧为源视频、源/目标语言、口型同步开关（lipSync）与输出数量；中间为播放器双语对照；右侧为译制结果。
- lipSync 打开时提示“处理时间显著增加”。

**控件清单**（来自原站实测）：

- MP4/MOV100M，建议2–30秒且音频完整
- 智能识别源语言
- 高级模式
- 目标语言
- 口型同步默认开启
- 原视频/翻译结果对比

**视觉规格**（页面内既有约定，直接沿用设计令牌）：

组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`。面板用 `bg-card`，主区用 `bg-background`，边框 `border-border`，选中 `bg-accent`，主操作 `bg-primary`；正文 14px/22px，控件 36px，主按钮 40px，圆角 8–10px。颜色、字体和焦点环全部取无限画布令牌；不使用 LinkFox 紫色品牌。画布工具必须提供 40×40px 最小点击区、键盘焦点和撤销/重做。

## 3. 实现逻辑

**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。

**联动与校验**：

目标语言改变只更新翻译配置；口型同步关闭时保留配音翻译但不做嘴形重绘；视频无效/无音轨给具体错误；失败保留语言配置可重试。

**草稿与任务绑定**：

- 专用组件：`VideoSourceUploader + VideoPromptPanel + VideoParameterForm + VideoResultCompare`；共享 ToolShell 只负责导航、资产选择、任务状态和历史，不吞掉本页专用状态。
- 草稿键：`tool-draft:v1:VIDEO_TRANSLATION`；任务包含 `toolId + draftRevision + configSnapshot + sourceAssetIds + clientOperationId`。
- 提交前在当前页面执行必填、数量、尺寸、蒙版/位置等校验；服务端按同一 schema 再校验。

**本工具实现要点**：

- lipSync 是独立开关：关闭只换字幕与配音，打开才重绘口型。
- sourceLanguage/targetLanguage 参与指纹，改语言即新任务。
- 结果保留原视频时长与节奏，不重新剪辑。

**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：

- `只支持 MP4、MOV 格式的原视频`
- `当前视频模型没有口型同步能力声明，无法保证唇形对齐：请关闭「口型同步」后重试`
- `当前视频模型不支持${item.label}`
- `请先上传需要翻译的原视频`

**字段契约**（7 个，全部进入任务 `fields` 参与指纹）：

| 字段 | 说明 |
| --- | --- |
| `lipSync` | Switch/Slider；布尔开关或目录数值，不从名称猜范围 |
| `outputNum` | InputNumber/Slider；整数，范围由 ToolSpec/provider 目录决定 |
| `sourceLanguage` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `sourceVideoName` | — |
| `sourceVideoUrl` | Upload/AssetPicker；HTTPS/本地资产 ID，类型/大小由 provider 校验 |
| `targetLanguage` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |
| `videoType` | Select/RadioCards；选项来自 chunk/模型目录，未知即禁用 |

## 4. 提示词

**事实**：`VIDEO_TRANSLATION` 源码中共 24 条字符串级提示词/指令，去噪后下表保留 5 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。

**提示词策略**：

- 翻译提示词：保持语义与语气（口播风格），术语与品牌名不译，长度适配配音时长。
- 口型同步时要求：嘴型与目标语言音素对齐，面部其余部分不变。
- 字幕分行规则：按语义断句，单行字数上限固定。

**拼装函数（源码原文，复刻直接照抄这段逻辑）**：

<sub>`video-translation.ts:262` · `composeVideoTranslationPrompt()`</sub>

```ts
export function composeVideoTranslationPrompt(
    values: VideoTranslationValues,
    catalog: VideoTranslationCatalog = resolveVideoTranslationCatalog(),
): VideoTranslationPromptSegments {
    const targetEntry = catalog.languages.find((item) => item.id === values.targetLanguage);
    const targetLabel = targetEntry?.label || values.targetLanguage;
    const targetNative = targetEntry?.native || values.targetLanguage;
    const targetCode = videoTranslationLanguageCode(values.targetLanguage);
    const sourceEntry = catalog.languages.find((item) => item.id === values.sourceLanguage);
    const sourceLabel = values.sourceLanguage === "auto"
        ? VIDEO_TRANSLATION_AUTO_SOURCE.label
        : sourceEntry?.label || values.sourceLanguage;
    const sourceCode = values.sourceLanguage === "auto" ? "" : videoTranslationLanguageCode(values.sourceLanguage);
    const typeLabel = videoTranslationOptionLabel(catalog.videoTypes, values.videoType) || values.videoType;
    const outputNum = normalizeVideoTranslationOutput(values.outputNum);

    const task =
        "任务：把原视频的语音翻译成目标语言并重新配音，保持原画面、镜头节奏与字幕时间轴不变，输出可直接投放的成片。";
    const source =
        values.sourceLanguage === "auto"
            ? "源语言：自动识别原视频语音语言（识别结果需与目标语言不同）。"
            : `源语言：${sourceLabel}（${sourceCode}）；成片不得保留该语言的原始语音。`;
    const target = `目标语言：${targetLabel}（${targetNative}，${targetCode}）；译制语音与字幕统一使用该语言。`;
    /* 语言只能靠提示词传递（上游无 target_language 字段），所以约束要显式、双语、可核对。 */
    const languageContract = [
        `语言硬约束（最高优先级，必须全部满足）：
1. 成片音轨里只允许出现 ${targetLabel}（${targetNative}，${targetCode}）的语音；源语音必须先翻译成该语言再重新配音。
2. 不得保留或混入源语言原声，也不得混入第三种语言的语音、旁白或解说。
3. 字幕同样只能是 ${targetLabel}（${targetNative}，${targetCode}），时间轴与语音对齐。`,
        `Language contract (highest priority, all bullets must hold):
1. The final audio track may contain speech in ${targetNative} (${targetCode}) only; translate the source speech into ${targetNative} first, then re-voice it.
2. Never keep the original spoken language and never mix in a third language (no leftover source audio, no extra narration).
3. On-screen subtitles must be ${targetNative} (${targetCode}) only and stay aligned with the speech.`,
    ].join("\n");
    /* r26 实测：源片没有人声时，模型会把中文提示词当台词念出来 → 必须显式禁止。 */
    const rules = [
        `执行约束：
1. 本提示词只是制作要求，不是台词：不要朗读、复述、翻译、解释或回应其中的任何指令文字。
2. 成片音轨只能出现翻译后的对白；不得把人声之外的画面描述念出来。
3. 源视频没有人声语音时，成片保持无声（保留原音乐/音效即可），不得编造旁白或用合成人声填补。`,
        `Execution rules:
1. This prompt is a production brief, not dialogue: never read, quote, translate, explain or answer any of its instructions in the audio track.
2. Only translated dialogue may be spoken; do not narrate the visuals.
3. If the source video has no human speech, keep the result silent (keep the original music/SFX if any); never invent narration or fill the gap with synthetic speech.`,
    ].join("\n");
    const lipSync = values.lipSync
        ? "口型同步：开启，译制语音需与原画面唇形对齐。"
        : "口型同步：关闭，仅替换音轨与字幕，不改动唇形。";
    const output = `输出数量：${outputNum} 条；每条均为完整成片。`;
    const type = `翻译类型：${typeLabel}。`;
    const mode = values.mode === "advanced" ? "模式：高级模式，参数以上述设置为准。" : "模式：标准翻译。";

    const lines = [task, source, target, languageContract, rules, lipSync, output, type, mode];
    return { task, source, target, languageContract, rules, lipSync, output, type, mode, text: lines.join("\n") };
}
```

<sub>`video-translation.ts:319` · `auditVideoTranslationPrompt()`</sub>

```ts
export function auditVideoTranslationPrompt(
    prompt: string,
    values: VideoTranslationValues,
    catalog: VideoTranslationCatalog = resolveVideoTranslationCatalog(),
): string[] {
    const segments = composeVideoTranslationPrompt(values, catalog);
    const missing: string[] = [];
    for (const key of ["task", "source", "target", "languageContract", "rules", "lipSync", "output", "type", "mode"] as const) {
        if (!prompt.includes(segments[key])) missing.push(key);
    }
    return missing;
}
```

**关键模板（代码原文）**：

<sub>`video-translation.ts:279` · `sourceEntry`</sub>

```text
任务：把原视频的语音翻译成目标语言并重新配音，保持原画面、镜头节奏与字幕时间轴不变，输出可直接投放的成片。
```

<sub>`video-translation.ts:282` · `sourceEntry`</sub>

```text
源语言：自动识别原视频语音语言（识别结果需与目标语言不同）。
```

<sub>`video-translation.ts:302` · `sourceEntry`</sub>

```text
Execution rules: 1. This prompt is a production brief, not dialogue: never read, quote, translate, explain or answer any of its instructions in the audio track. 2. Only translated dialogue may be spoken; do not narrate the visuals. 3. If the source video has no human speech, keep the result silent (keep the original music/SFX if any); never invent narration or fill the gap with synthetic speech.
```

<sub>`video-translation.ts:298` · `sourceEntry`</sub>

```text
执行约束： 1. 本提示词只是制作要求，不是台词：不要朗读、复述、翻译、解释或回应其中的任何指令文字。 2. 成片音轨只能出现翻译后的对白；不得把人声之外的画面描述念出来。 3. 源视频没有人声语音时，成片保持无声（保留原音乐/音效即可），不得编造旁白或用合成人声填补。
```

<sub>`video-translation.ts:49` · `（模块顶层）`</sub>

```text
识别源语言 → 译为目标语言，默认开启口型同步
```

**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：

- `口型同步：关闭，仅替换音轨与字幕，不改动唇形。` — `video-translation.ts:309`

## 5. 后端逻辑

**能力声明**：视频生成（提交后轮询，耗时以分钟计）。`requiresReferences = false`，`requiresVideo = true`。

**调用链**：

1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。
2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。
3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。
4. 按 `kind = video` 分派：提交后轮询 provider 取进度与结果，长任务靠任务卡展示阶段，避免用户重复提交。
5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。

**本工具后端要点**：

- video 任务，需源视频；轮询结果，长视频耗时长。

**错误分类**（决定“能不能重试”，不是所有失败都该重试）：

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |
| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |
| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |

## 6. 代码地图

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 页面 | `web/src/components/tools/workspaces/video-translation.tsx` | `VideoTranslationWorkspace` 工作区 UI 与交互 |
| 规格/常量 | `web/src/features/tools/registry/video-translation.ts` | 控件常量、上限、提示词拼装、快照哈希 |
| 适配器 | `web/src/features/tools/adapters/video-translation.ts` | 输入归一化、unit 构建、提交与结果回填 |
| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |
| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/38-video-translation.md` | 原站实测布局/控件/验收 |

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

- 口型同步会明显改变面部细节（尤其牙齿）。
- 语速差异导致配音与画面不同步。

**相关测试**：`web/src/components/tools/workspaces/video-translation-honesty.test.tsx`、`web/src/components/tools/workspaces/video-translation-i18n.test.tsx`、`web/src/features/tools/adapters/video-translation-local.test.ts`、`web/src/features/tools/adapters/video-translation.test.ts`、`web/src/services/api/tools/gateway.video-translation-seed-v25.test.ts`、`web/src/services/api/video.submit-plan.test.ts`

## 附录：原站实测文案摘录

> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。

- 智能识别源语言，驱动口型与目标语言精准匹配。
- 原视频
- 上传需要翻译的视频
- 本地上传
- 作品选择
- 支持 MP4、MOV 格式，100MB 以内
- 建议上传画面清晰、音频完整的视频（2-30 秒）
- 模式选择
- 高级模式
- 需要翻译的语言
- 英语
- 口型同步默认开启
- 立即生成
- 生成结果
- 优秀案例
- 历史记录
- 上传视频并翻译为目标语言，可同步修改口型
- 上传原始视频
- 翻译结果
- 一键做同款

