# 39 个工具方案（LinkFox 复刻）

每个工具一份方案，覆盖 **功能介绍 / 前端布局 / 实现逻辑 / 提示词 / 后端逻辑**，并附代码地图与验收风险。

- 规格源：`docs/V1.0/plan_linkfox_navigation/tool_specs.json`（39 工具）与 `page-specs/`（原站实测）
- 提示词来源：`web/src/features/tools/registry/*`、`web/src/features/tools/adapters/*` 中的真实字面量，逐条带 `文件:行号`
- 后端来源：`web/src/services/api/tools/gateway.ts`（`TOOL_ADAPTER_TABLE` 能力表 + `ToolTaskGateway.submit`）

## 索引

| # | 工具 | ID | 分类 | kind | 批量 |
| --- | --- | --- | --- | --- | --- |
| 01 | [商品套图](01-product-image-suite.md) | `PRODUCT_IMAGE_SUITE` | 电商套图 | `image` | 是 |
| 02 | [服装套图](02-dress-wear-set.md) | `DRESS_WEAR_SET` | 电商套图 | `image` | 是 |
| 03 | [套图换色](03-change-color-v2.md) | `CHANGE_COLOR_V2` | 电商套图 | `image` | 否 |
| 04 | [批量翻译](04-image-translation.md) | `IMAGE_TRANSLATION` | 电商套图 | `image` | 是 |
| 05 | [高清放大](05-scale-up.md) | `SCALE_UP` | 电商套图 | `image` | 是 |
| 06 | [智能扩图](06-ai-outpainting.md) | `AI_OUTPAINTING` | 电商套图 | `image` | 是 |
| 07 | [局部重绘](07-area-repair.md) | `AREA_REPAIR` | 智能修图 | `image` | 是 |
| 08 | [局部消除](08-remove-pen.md) | `REMOVE_PEN` | 智能修图 | `image` | 否 |
| 09 | [一键换色](09-change-color.md) | `CHANGE_COLOR` | 智能修图 | `image` | 是 |
| 10 | [图片裁剪](10-image-crop.md) | `IMAGE_CROP` | 智能修图 | `image` | 是 |
| 11 | [商品精修](11-product-refine.md) | `PRODUCT_REFINE` | 智能修图 | `image` | 是 |
| 12 | [色差修复](12-fix-color.md) | `FIX_COLOR` | 智能修图 | `image` | 否 |
| 13 | [印花修复](13-printing-repair.md) | `PRINTING_REPAIR` | 智能修图 | `image` | 否 |
| 14 | [手部修复](14-hand-repair.md) | `HAND_REPAIR` | 智能修图 | `image` | 否 |
| 15 | [商品图](15-new-replace-bg-v2.md) | `NEW_REPLACE_BG_V2` | 商品图设计 | `image` | 否 |
| 16 | [商品替换](16-replace-goods.md) | `REPLACE_GOODS` | 商品图设计 | `image` | 否 |
| 17 | [场景裂变](17-product-scene.md) | `PRODUCT_SCENE` | 商品图设计 | `image` | 是 |
| 18 | [手持商品](18-handheld-goods.md) | `HANDHELD_GOODS` | 商品图设计 | `image` | 否 |
| 19 | [AI穿衣](19-ai-dressing-v2.md) | `AI_DRESSING_V2` | 商品图设计 | `image` | 否 |
| 20 | [姿势裂变](20-ai-posture.md) | `AI_POSTURE` | 商品图设计 | `image` | 否 |
| 21 | [AI穿戴](21-ai-wearable.md) | `AI_WEARABLE` | 商品图设计 | `image` | 否 |
| 22 | [POD素材](22-ai-text.md) | `AI_TEXT` | 商品图设计 | `image` | 是 |
| 23 | [饰品文字](23-ornament-text.md) | `ORNAMENT_TEXT` | 商品图设计 | `image` | 否 |
| 24 | [素材贴合](24-sds-design.md) | `SDS_DESIGN` | 商品图设计 | `image` | 否 |
| 25 | [印花提取](25-print-extract.md) | `PRINT_EXTRACT` | 商品图设计 | `image` | 否 |
| 26 | [AI姿势生成](26-ai-pose-generator.md) | `AI_POSE_GENERATOR` | 商品图设计 | `image` | 否 |
| 27 | [AI试衣XSY](27-ai-dressing-xsy.md) | `AI_DRESSING_XSY` | 商品图设计 | `image` | 否 |
| 28 | [链接裂变](28-fission-link.md) | `FISSION_LINK` | 商品图设计 | `image` | 否 |
| 29 | [图片文字编辑](29-image-text-edit.md) | `IMAGE_TEXT_EDIT` | 商品图设计 | `image` | 否 |
| 30 | [商品预览效果](30-material-upper-body.md) | `MATERIAL_UPPER_BODY` | 商品图设计 | `image` | 否 |
| 31 | [商品图设计器](31-new-designer.md) | `NEW_DESIGNER` | 商品图设计 | `designer-host` | 否 |
| 32 | [商品营销素材](32-product-market-material.md) | `PRODUCT_MARKET_MATERIAL` | 商品图设计 | `image` | 否 |
| 33 | [场景迁移](33-scene-transfer.md) | `SCENE_TRANSFER` | 商品图设计 | `image` | 否 |
| 34 | [图转视频](34-image-to-video.md) | `IMAGE_TO_VIDEO` | AI视频 | `video` | 是 |
| 35 | [带货口播](35-sale-video.md) | `SALE_VIDEO` | AI视频 | `video` | 否 |
| 36 | [视频复刻](36-video-replication.md) | `VIDEO_REPLICATION` | AI视频 | `video` | 否 |
| 37 | [视频编辑](37-ai-video-editing.md) | `AI_VIDEO_EDITING` | AI视频 | `video` | 否 |
| 38 | [视频翻译](38-video-translation.md) | `VIDEO_TRANSLATION` | AI视频 | `video` | 否 |
| 39 | [视频拼接](39-video-concat.md) | `VIDEO_CONCAT` | AI视频 | `video` | 否 |

## 通用约定（所有工具一致）

1. **真实优先**：不使用演示/模拟成功；上游无结果即判失败。
2. **快照可追溯**：每次提交锁定配置快照，输入变更后旧结果标 `stale`，不冒充当前结果。
3. **错误三分类**：`TIMEOUT / DEFINITIVE / TRANSIENT` 决定查/修/退避，禁止无脑重试。
4. **计费口径**：不复制原站算力，提交前只显示本次产物数量。
5. **移动端**：≤767px 按“输入/编辑/结果”分步，保留当前步骤草稿。

## 单篇结构（每份工具方案一致）

| 章节 | 内容 | 事实来源 |
| --- | --- | --- |
| 1 功能介绍 | 一句话定位、使用场景、交互定位、主操作路径、输入输出 | 规格表 + page-spec §1/§4 |
| 2 前端布局 | 区域清单、布局骨架、关键组件、响应式断点、视觉令牌、本工具布局要点 | 规格表 + page-spec §2/§6 |
| 3 实现逻辑 | 状态机、联动校验、草稿键与任务绑定、字段契约表 | page-spec §3/§7 + 适配器字段 |
| 4 提示词 | 提示词策略、`build*Prompt` 拼装函数源码、关键模板原文（带 `文件:行号`） | registry / adapters 源码 |
| 5 后端逻辑 | 能力声明、调用链、本工具后端要点、错误三分类 | `gateway.ts` 能力表与 `submit` |
| 6 代码地图 | 规格、注册表、适配器、工作区、测试、page-spec 的路径 | 仓库实际文件 |
| 7 验收与风险 | 通用验收、page-spec §8 页面级验收、风险与坑、相关测试 | page-spec §8 + 实现经验 |
| 附录 | 原站实测文案摘录（控件名、空/错误态措辞） | page-spec §9 |

## 再生成方式

这些方案由脚本从仓库源码抽取事实后拼装，源码变更后可整批刷新（脚本不进入构建产物）：

```bash
python3 docs/V1.0/tool-plans/_generator/extract.py   # 抽取 39 工具事实 → facts.json
python3 docs/V1.0/tool-plans/_generator/gen_docs.py  # 生成 39 份 md + README
```

`_generator/auth_notes.py` 是人工撰写的逐工具要点（场景/布局/实现/提示词/后端/风险），改文案改这里，不要手改生成的 md。

