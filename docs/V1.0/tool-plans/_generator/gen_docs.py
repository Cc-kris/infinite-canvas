# -*- coding: utf-8 -*-
import json, os, re, sys, textwrap
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from auth_notes import AUTH

ROOT = os.getcwd()
FACTS = json.load(open('docs/V1.0/tool-plans/_generator/facts.json'))
PS_DIR = 'docs/V1.0/plan_linkfox_navigation/page-specs'
PS_MAP = {}
for fn in os.listdir(PS_DIR):
    m = re.match(r'(\d+)-', fn)
    if m: PS_MAP[int(m.group(1))] = fn
OUT = 'docs/V1.0/tool-plans'
os.makedirs(OUT, exist_ok=True)

# ---- 能力表 ----
gw = open('web/src/services/api/tools/gateway.ts').read()
tbl_txt = gw.split('const TOOL_ADAPTER_TABLE = {')[1].split('} as const satisfies')[0]
CAP = {}
for m in re.finditer(r'^\s{4}([A-Z_0-9]+): \{(.*?)\},\s*$', tbl_txt, re.M | re.S):
    tid, body = m.group(1), m.group(2)
    def g(k, default=None):
        mm = re.search(k + r':\s*(true|false|"[^"]*")', body)
        return mm.group(1) if mm else default
    CAP[tid] = dict(kind=(g('kind') or '""').strip('"'), refs=g('requiresReferences'), video=g('requiresVideo'), prompt=g('promptRequired'))

def sections(ps):
    out = {}
    parts = re.split(r'\n## ', ps)
    for p in parts[1:]:
        head, _, body = p.partition('\n')
        out[head.strip()] = body.strip()
    return out

def bullets(text, sep='；'):
    items = [x.strip() for x in re.split(r'[；。]\s*(?![^()（）]*(?:\)|）))', text) if x.strip()]
    return items

def one_line(t):
    return re.sub(r'\s+', ' ', t).strip()

def fenced(text, lang='text'):
    return '```' + lang + '\n' + text.rstrip() + '\n```'

PROMPTY = re.compile(r'prompt|Prompt|PROMPT|INSTRUCTION|SYSTEM|TEMPLATE|AUTOPROMPT')
INSTR_START = re.compile(r'^(请|以|按|只|不要|保持|确保|输出|生成|把|将|在|严禁|禁止|规格：|要求)')
def pick_prompts(ps, code_blob='', limit=8, maxlen=700):
    seen, prompts, others = set(), [], []
    BAD_FN = re.compile(r'validate|assert|guard|Error|error|issue|Issue|check|Check')
    BAD_TXT = re.compile(r'必须与原图|请先|请重新|不能为空|不支持|不小于|不得超过')
    JUNK = ('*/', '/**', 'export function', 'import ', '=> ', 'console.', 'notices.push(', 'return ', 'const ')
    for p in ps:
        t = one_line(p['text'])
        if BAD_FN.search(p['fn'] or '') or BAD_TXT.search(t) or any(j in t for j in JUNK):
            continue
        k = t[:80]
        if k in seen: continue
        seen.add(k)
        if t.startswith('?') or '.slice(' in t or t.endswith(' :') or ' ? ' in t:
            continue
        if not PROMPTY.search(p['fn'] or '') and re.search(r'[`\[\]{}]|=>|\?\s|\.join\(|\.map\(|\bconst\b', t):
            continue
        if t.startswith(',') or t.startswith('+') or t.startswith(')'):
            continue
        is_prompt = bool(PROMPTY.search(p['fn'] or '')) or bool(INSTR_START.match(t))
        if not is_prompt and code_blob and len(t) > 24 and one_line(t)[:24] in code_blob:
            is_prompt = True
        (prompts if is_prompt else others).append((p, t))
    prompts.sort(key=lambda x: -len(x[1]))
    others.sort(key=lambda x: -len(x[1]))
    if len(prompts) < 3:   # 提示词少时用其它文案兜底，但仍标注来源
        prompts = prompts + others[:3]
    return prompts[:limit], others[:4]

USERMSG = re.compile(r'^(请|最多|不能|当前|该|这张|未|需要|只支持|图片|文件|视频|蒙版|比例|尺寸|输出|内容|商品|提示词|脚本|参考)')
def pick_msgs(ms, limit=6):
    out, seen = [], set()
    for m in ms:
        t = one_line(m['text'])
        if not USERMSG.match(t) or len(t) < 6 or len(t) > 110: continue
        if t in seen: continue
        seen.add(t); out.append(t)
        if len(out) >= limit: break
    return out

KIND_TXT = {
    'image': '图像生成/编辑（一次请求一张或一批）',
    'video': '视频生成（提交后轮询，耗时以分钟计）',
    'designer-host': '设计器宿主（不经过本仓库执行链路）',
}

def doc_for(f):
    s = f['spec']; tid = s['id']; a = AUTH[tid]
    cap = CAP.get(tid, {})
    sec = sections(f['page_spec'])
    L = []
    L.append(f"# {s['index']:02d}｜{s['label']} `{tid}`")
    L.append('')
    L.append(f"> {one_line(s['goal'])}")
    L.append('')
    L.append('| 项 | 值 |')
    L.append('| --- | --- |')
    L.append(f"| 路由 | `{s['route']}` |")
    L.append(f"| 分类 | {s['categoryLabel']}（`{s['categorySlug']}`） |")
    L.append(f"| 布局族 | `{s['layout']}` |")
    L.append(f"| 能力 | `kind = {cap.get('kind')}`，参考图必填 `{cap.get('refs')}`，源视频 `{cap.get('video')}`，提示词必填 `{cap.get('prompt')}` |")
    L.append(f"| 批量 | {'支持多单元提交' if s['batchCapable'] else '单结果工具'} |")
    L.append(f"| 来源 | `{s['origin']}` |")
    L.append(f"| 工作区组件 | `{f['workspace'] or '规格驱动占位页'}` |")
    L.append(f"| 字段数 | {len(s['fields'])} |")
    L.append('')

    # 1 功能介绍
    L.append('## 1. 功能介绍')
    L.append('')
    L.append(f"**一句话**：{one_line(s['goal'])}。")
    L.append('')
    L.append(f"**使用场景**：{a['scene']}")
    L.append('')
    L.append(f"**交互定位**：{one_line(s['interaction'])}")
    L.append('')
    path = sec.get('4. 主操作路径', '')
    if path:
        L.append('**主操作路径**（取自 page-spec §4）：')
        L.append('')
        head = re.split(r'(?<=。)\s', path.strip())[0]
        for st in re.split(r'→', head.rstrip('。')):
            st = st.strip()
            if st: L.append(f"1. {st}")
        L.append('')
    L.append(f"**输入**：{', '.join('`%s`' % x for x in s['fields'][:10])}{' 等' if len(s['fields'])>10 else ''}")
    L.append('')
    L.append(f"**输出**：{'多单元结果，按单元聚合与单单元重试' if s['batchCapable'] else '单条结果'}；结果可下载、存为资产、发送到画布，并保留本次输入快照。")
    L.append('')

    # 2 前端布局
    L.append('## 2. 前端布局')
    L.append('')
    regions = [x.strip() for x in re.split(r'[｜|]', sec.get('1. 页面区域与布局', '').split('。')[0]) if x.strip()]
    if regions:
        L.append('**区域划分**（左→右 / 上→下）：')
        L.append('')
        for i, r in enumerate(regions, 1):
            L.append(f"{i}. {r}")
        L.append('')
    L.append(f"**布局骨架**：{one_line(s['layoutText'])}")
    L.append('')
    comps = [c.strip() for c in re.split(r'[、,，]', str(s.get('components') or '')) if c.strip()]
    if comps:
        L.append('**关键组件**：' + '、'.join('`%s`' % c for c in comps[:8]))
        L.append('')
    L.append(f"**响应式**：{one_line(s['responsive'])}")
    L.append('')
    L.append('**本工具布局要点**：')
    L.append('')
    for b in a['layout']: L.append(f"- {b}")
    L.append('')
    ctrl = sec.get('2. 真实控件与内容', '')
    if ctrl:
        L.append('**控件清单**（来自原站实测）：')
        L.append('')
        for c in bullets(one_line(ctrl))[:12]:
            L.append(f"- {c}")
        L.append('')
    vis = sec.get('6. UI 组件与视觉', '')
    if vis:
        L.append('**视觉规格**（页面内既有约定，直接沿用设计令牌）：')
        L.append('')
        L.append(one_line(vis))
        L.append('')

    # 3 实现逻辑
    L.append('## 3. 实现逻辑')
    L.append('')
    L.append('**状态机**：`draft/dirty → validating → submitting → running → succeeded | failed | cancelled`；网络超时进入 `unknown`，先查询任务再决定是否重试，禁止盲目重复提交。')
    L.append('')
    rel = sec.get('3. 状态联动与校验', '')
    if rel:
        L.append('**联动与校验**：')
        L.append('')
        L.append(one_line(rel.split('通用状态必须落到具体字段')[0]))
        L.append('')
    bind = sec.get('7. 技术绑定与数据', '')
    if bind:
        lines7 = [l.strip() for l in bind.split('\n') if l.strip().startswith('- ')]
        if lines7:
            L.append('**草稿与任务绑定**：')
            L.append('')
            for l7 in lines7[:3]:
                L.append(l7.replace('- ', '- ', 1))
            L.append('')
    L.append('**本工具实现要点**：')
    L.append('')
    for b in a['logic']: L.append(f"- {b}")
    L.append('')
    msgs = pick_msgs(f.get('messages', []))
    if msgs:
        L.append('**代码内可复用的校验文案**（逐条取自 registry/adapter 字面量）：')
        L.append('')
        for m in msgs: L.append(f"- `{m}`")
        L.append('')
    fields = s['fields']
    if fields:
        L.append(f"**字段契约**（{len(fields)} 个，全部进入任务 `fields` 参与指纹）：")
        L.append('')
        L.append('| 字段 | 说明 |')
        L.append('| --- | --- |')
        show = fields[:16]
        for k in show:
            hint = one_line((s.get('field_controls') or {}).get(k, ''))
            if hint.startswith('按字段语义'):
                hint = ''
            L.append(f"| `{k}` | {hint[:90] or '—'} |")
        if len(fields) > len(show):
            L.append(f"| … | 其余 {len(fields)-len(show)} 个字段见 `tool_specs.json` |")
        L.append('')

    # 4 提示词
    L.append('## 4. 提示词')
    L.append('')
    code_blob = '\n'.join(c['code'] for c in f.get('code', []))
    picked, others = pick_prompts(f['prompts'], code_blob)
    _seen = {one_line(t).lower() for _, t in picked}
    others = [o for o in others if one_line(o[1]).lower() not in _seen]
    L.append(f"**事实**：`{tid}` 源码中共 {len(f['prompts'])} 条字符串级提示词/指令，去噪后下表保留 {len(picked)} 条可直接复用的模板（逐条带 `文件:行号`，均为代码原文）。")
    L.append('')
    L.append('**提示词策略**：')
    L.append('')
    for b in a['prompt']: L.append(f"- {b}")
    L.append('')
    snippets = [c for c in f.get('code', []) if len(c['code']) > 120][:2]
    if snippets:
        L.append('**拼装函数（源码原文，复刻直接照抄这段逻辑）**：')
        L.append('')
        for c in snippets:
            lines = c['code'].split('\n')
            body = '\n'.join(lines[:55])
            if len(lines) > 55:
                body += '\n    // …（截断，共 %d 行，见源码）' % len(lines)
            L.append(f"<sub>`{os.path.basename(c['file'])}:{c['line']}` · `{c['fn']}()`</sub>")
            L.append('')
            L.append(fenced(body, lang='ts'))
            L.append('')
    if picked:
        L.append('**关键模板（代码原文）**：')
        L.append('')
        for p, t in picked:
            fn = p['fn'] or '（模块顶层）'
            L.append(f"<sub>`{os.path.basename(p['file'])}:{p['line']}` · `{fn}`</sub>")
            L.append('')
            L.append(fenced(t[:max(0,700)]))
            L.append('')
        if others:
            L.append('**同文件内的其它文案**（通知/摘要，非提示词；供 UI 提示与状态说明复用）：')
            L.append('')
            for p_, t_ in others:
                L.append(f"- `{one_line(t_)[:120]}` — `{os.path.basename(p_['file'])}:{p_['line']}`")
            L.append('')
    else:
        L.append('> 本工具未抽取到文本提示词字面量：执行链路不依赖文本模型，或提示词由上游模板生成。')
        L.append('')

    # 5 后端逻辑
    L.append('## 5. 后端逻辑')
    L.append('')
    L.append(f"**能力声明**：{KIND_TXT.get(cap.get('kind'), '见能力表')}。`requiresReferences = {cap.get('refs')}`，`requiresVideo = {cap.get('video')}`。")
    L.append('')
    L.append('**调用链**：')
    L.append('')
    L.append('1. 页面把控件状态序列化为 adapter input（`prompt`、`references[]`、`videos[]`、`fields`）。')
    L.append('2. `getToolAdapter(toolId)` 取本工具适配器；未知 id 直接抛 `unknown-tool`，不落默认实现。')
    L.append('3. `ToolTaskGateway.submit` 做字段守卫（必填素材/提示词）→ 计算 `fingerprint` 去重未完成任务 → `transitionTask(validating → submitting)` → 持有跨标签租约。')
    if cap.get('kind') == 'video':
        L.append("4. 按 `kind = video` 分派：提交后轮询 provider 取进度与结果，长任务靠任务卡展示阶段，避免用户重复提交。")
    elif cap.get('kind') == 'designer-host':
        L.append("4. 按 `kind = designer-host` 分派：交给宿主设计器接管，本仓库不发起 provider 请求（执行会抛 `adapter-not-executable`）。")
    else:
        L.append("4. 按 `kind = image` 分派：单次请求，图片链路超时 10 分钟；多单元工具由适配器拆成 N 个 unit 顺序提交。")
    L.append('5. 结果落 `ToolTaskResultItem` 并带 `snapshotHash`；输入变更后旧结果标记 stale，不冒充当前结果。')
    L.append('')
    L.append('**本工具后端要点**：')
    L.append('')
    for b in a['backend']: L.append(f"- {b}")
    L.append('')
    L.append('**错误分类**（决定“能不能重试”，不是所有失败都该重试）：')
    L.append('')
    L.append('| 类别 | 判定 | 处理 |')
    L.append('| --- | --- | --- |')
    L.append('| `TIMEOUT` | 请求超时/取消 | 查任务状态后再决定，不直接重提 |')
    L.append('| `DEFINITIVE` | 4xx 与参数/素材类错误 | 修正输入后新建任务，不自动重试 |')
    L.append('| `TRANSIENT` | 5xx/网关错误/限流 | 可退避重试，保留同一快照 |')
    L.append('')

    # 6 代码地图
    L.append('## 6. 代码地图')
    L.append('')
    L.append('| 层 | 文件 | 职责 |')
    L.append('| --- | --- | --- |')
    if f['workspace']:
        L.append(f"| 页面 | `{f['workspace']}` | `{f['workspace_export']}` 工作区 UI 与交互 |")
    regs = [x for x in f['registry_files'] if not x.endswith('registry/index.ts')]
    if regs:
        L.append(f"| 规格/常量 | `{regs[0]}` | 控件常量、上限、提示词拼装、快照哈希 |")
    if f['adapter_files']:
        L.append(f"| 适配器 | `{f['adapter_files'][0]}` | 输入归一化、unit 构建、提交与结果回填 |")
    L.append("| 网关 | `web/src/services/api/tools/gateway.ts` | 能力表、字段守卫、任务状态机、租约与去重 |")
    L.append(f"| 规格源 | `docs/V1.0/plan_linkfox_navigation/page-specs/{PS_MAP.get(s['index'], 'README.md')}` | 原站实测布局/控件/验收 |")
    L.append('')

    # 7 验收与风险
    L.append('## 7. 验收与风险')
    L.append('')
    acc = sec.get('4. 主操作路径', '')
    L.append('**验收要点**：')
    L.append('')
    L.append('1. 空态：未满足必填时不发请求，按钮禁用并给出具体原因（不是通用“请完善信息”）。')
    L.append('2. 正链：按主操作路径走通一次真实任务，结果与输入快照可对应。')
    L.append('3. 失败态：构造一次 provider 失败，确认保留全部输入与工作数据且可原快照重试。')
    L.append(f"4. {'批量' if s['batchCapable'] else '单结果'}：{'部分失败只重试失败单元，成功单元不重复生成' if s['batchCapable'] else '重复提交被 fingerprint 拦截，不产生双份任务'}。")
    L.append('')
    acc8 = sec.get('8. 本页验收', '')
    if acc8:
        L.append('**页面级验收（page-spec §8）**：')
        L.append('')
        for l8 in [x.strip() for x in acc8.split('\n') if x.strip()][:6]:
            L.append(l8 if re.match(r'^\d', l8) else f"- {l8}")
        L.append('')
    L.append('**风险与坑**：')
    L.append('')
    for b in a['risk']: L.append(f"- {b}")
    L.append('')
    tests = [t for t in f['tests'] if tid.lower().replace('_','-') in t.lower() or os.path.basename(t).split('.')[0] in (os.path.basename(f['adapter_files'][0]).replace('.ts','') if f['adapter_files'] else '')]
    if tests:
        L.append('**相关测试**：' + '、'.join('`%s`' % t for t in tests[:6]))
        L.append('')
    txt9 = sec.get('9. 原站实测文案摘录', '')
    if txt9:
        L.append('## 附录：原站实测文案摘录')
        L.append('')
        L.append('> 复刻时用于对齐控件名称与空/错误态措辞；算力与促销相关文案不复制。')
        L.append('')
        items9 = [x.strip('- ').strip() for x in txt9.split('\n') if x.strip().startswith('- ')]
        keep9 = [x for x in items9 if x and '算力' not in x and '特惠' not in x and '限免' not in x]
        for x in keep9[:20]:
            L.append(f"- {x}")
        L.append('')
    return '\n'.join(L)

files = []
for f in FACTS:
    s = f['spec']
    name = f"{s['index']:02d}-{s['slug']}.md"
    p = os.path.join(OUT, name)
    open(p, 'w').write(doc_for(f) + '\n')
    files.append((s['index'], name, s['id'], s['label'], s['categoryLabel'], CAP.get(s['id'], {}).get('kind'), s['batchCapable']))

# README
r = []
r.append('# 39 个工具方案（LinkFox 复刻）')
r.append('')
r.append('每个工具一份方案，覆盖 **功能介绍 / 前端布局 / 实现逻辑 / 提示词 / 后端逻辑**，并附代码地图与验收风险。')
r.append('')
r.append('- 规格源：`docs/V1.0/plan_linkfox_navigation/tool_specs.json`（39 工具）与 `page-specs/`（原站实测）')
r.append('- 提示词来源：`web/src/features/tools/registry/*`、`web/src/features/tools/adapters/*` 中的真实字面量，逐条带 `文件:行号`')
r.append('- 后端来源：`web/src/services/api/tools/gateway.ts`（`TOOL_ADAPTER_TABLE` 能力表 + `ToolTaskGateway.submit`）')
r.append('')
r.append('## 索引')
r.append('')
r.append('| # | 工具 | ID | 分类 | kind | 批量 |')
r.append('| --- | --- | --- | --- | --- | --- |')
for idx, name, tid, label, cat, kind, batch in files:
    r.append(f"| {idx:02d} | [{label}]({name}) | `{tid}` | {cat} | `{kind}` | {'是' if batch else '否'} |")
r.append('')
r.append('## 通用约定（所有工具一致）')
r.append('')
r.append('1. **真实优先**：不使用演示/模拟成功；上游无结果即判失败。')
r.append('2. **快照可追溯**：每次提交锁定配置快照，输入变更后旧结果标 `stale`，不冒充当前结果。')
r.append('3. **错误三分类**：`TIMEOUT / DEFINITIVE / TRANSIENT` 决定查/修/退避，禁止无脑重试。')
r.append('4. **计费口径**：不复制原站算力，提交前只显示本次产物数量。')
r.append('5. **移动端**：≤767px 按“输入/编辑/结果”分步，保留当前步骤草稿。')
r.append('')
r.append('## 单篇结构（每份工具方案一致）')
r.append('')
r.append('| 章节 | 内容 | 事实来源 |')
r.append('| --- | --- | --- |')
r.append('| 1 功能介绍 | 一句话定位、使用场景、交互定位、主操作路径、输入输出 | 规格表 + page-spec §1/§4 |')
r.append('| 2 前端布局 | 区域清单、布局骨架、关键组件、响应式断点、视觉令牌、本工具布局要点 | 规格表 + page-spec §2/§6 |')
r.append('| 3 实现逻辑 | 状态机、联动校验、草稿键与任务绑定、字段契约表 | page-spec §3/§7 + 适配器字段 |')
r.append('| 4 提示词 | 提示词策略、`build*Prompt` 拼装函数源码、关键模板原文（带 `文件:行号`） | registry / adapters 源码 |')
r.append('| 5 后端逻辑 | 能力声明、调用链、本工具后端要点、错误三分类 | `gateway.ts` 能力表与 `submit` |')
r.append('| 6 代码地图 | 规格、注册表、适配器、工作区、测试、page-spec 的路径 | 仓库实际文件 |')
r.append('| 7 验收与风险 | 通用验收、page-spec §8 页面级验收、风险与坑、相关测试 | page-spec §8 + 实现经验 |')
r.append('| 附录 | 原站实测文案摘录（控件名、空/错误态措辞） | page-spec §9 |')
r.append('')
r.append('## 再生成方式')
r.append('')
r.append('这些方案由脚本从仓库源码抽取事实后拼装，源码变更后可整批刷新（脚本不进入构建产物）：')
r.append('')
r.append('```bash')
r.append('python3 docs/V1.0/tool-plans/_generator/extract.py   # 抽取 39 工具事实 → facts.json')
r.append('python3 docs/V1.0/tool-plans/_generator/gen_docs.py  # 生成 39 份 md + README')
r.append('```')
r.append('')
r.append('`_generator/auth_notes.py` 是人工撰写的逐工具要点（场景/布局/实现/提示词/后端/风险），改文案改这里，不要手改生成的 md。')
r.append('')
open(os.path.join(OUT, 'README.md'), 'w').write('\n'.join(r) + '\n')
print('generated', len(files), 'docs')
print(sum(len(open(os.path.join(OUT, n)).read()) for _, n, *_ in files) // len(files), 'avg bytes')
