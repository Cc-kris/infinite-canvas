import json, re, os, glob

ROOT = os.getcwd()
BASE = 'docs/V1.0/plan_linkfox_navigation'
spec = json.load(open(f'{BASE}/tool_specs.json'))
tools = spec['tools']

reg_files = {f: open(f).read() for f in glob.glob('web/src/features/tools/registry/*.ts') if not f.endswith('.test.ts')}
adp_files = {f: open(f).read() for f in glob.glob('web/src/features/tools/adapters/*.ts') if not f.endswith('.test.ts')}

page_specs = {}
for f in sorted(glob.glob(f'{BASE}/page-specs/*.md')):
    txt = open(f).read()
    m = re.search(r'\| `([A-Z_0-9]+)`', txt)
    page_specs[os.path.basename(f)] = txt

# workspace map from tool-page.tsx
tp = open('web/src/features/tools/tool-page.tsx').read()
ws_map = {}
for m in re.finditer(r'^\s{4}([A-Z_0-9]+): \(?[^=]*?=>\s*<(\w+)', tp, re.M):
    ws_map[m.group(1)] = m.group(2)
# import map: component -> file
imp = {}
for m in re.finditer(r'import \{([^}]+)\} from "@/components/tools/workspaces/([\w\-]+)"', tp):
    for name in m.group(1).split(','):
        imp[name.strip().split(' as ')[-1].strip()] = f'web/src/components/tools/workspaces/{m.group(2)}.tsx'

PROMPT_STOP = re.compile(r'最多|不能|请先|失败|无效|错误|必填|不支持|非法|超时|已取消|未选择|缺少|仅支持|请检查|请上传|请选择|重复|不存在|为空|超过|至少|格式|请稍|不可|需要|无法|遇到|校验|issue|invalid|error|Error')

def enclosing(lines, idx):
    for j in range(idx, max(-1, idx-400), -1):
        l = lines[j]
        m = re.search(r'(?:export\s+)?(?:async\s+)?function\s+(\w+)', l)
        if m: return m.group(1)
        m = re.search(r'(?:export\s+)?const\s+(\w+)\s*[:=]', l)
        if m and '=>' in l: return m.group(1)
    return ''

STR = re.compile(r'"((?:[^"\\\n]|\\.){10,600})"|`((?:[^`\\]|\\.){10,600})`|\'((?:[^\'\\\n]|\\.){10,600})\'')

def extract_prompts(path):
    txt = open(path).read()
    lines = txt.split('\n')
    out = []
    msgs = []
    for m in STR.finditer(txt):
        s = (m.group(1) or m.group(2) or m.group(3) or '').replace('\\n', '\n')
        cjk = len(re.findall(r'[\u4e00-\u9fa5]', s))
        words = len(re.findall(r'[A-Za-z]{3,}', s))
        if not (cjk >= 8 or words >= 8):
            continue
        if s.startswith('http') or s.startswith('/') or s.startswith('@'):
            continue
        line = txt[:m.start()].count('\n') + 1
        if PROMPT_STOP.search(s) or 'page-specs/' in s or s.startswith('无独立'):
            msgs.append({'line': line, 'text': s.strip(), 'fn': enclosing(lines, line-1)})
            continue
        out.append({'line': line, 'text': s.strip(), 'fn': enclosing(lines, line-1)})
    # dedupe by text
    seen = set(); uniq = []
    for o in out:
        k = o['text']
        if k in seen: continue
        seen.add(k); uniq.append(o)
    return uniq, msgs


FN_PAT = re.compile(r'(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_]+)|(?:export\s+)?const\s+([A-Za-z0-9_]+)\s*(?::[^=]+)?=\s*(?:async\s*)?\(?')
NAME_OK = re.compile(r'prompt|Prompt|PROMPT|instruction|INSTRUCTION|system|SYSTEM|compose|build.*(Text|Line|Script)')

def grab_functions(txt, limit=3, maxlines=70):
    """括号配平抓取提示词拼装函数源码（真实代码，不猜测）。"""
    out = []
    for m in FN_PAT.finditer(txt):
        name = m.group(1) or m.group(2) or ''
        if not NAME_OK.search(name):
            continue
        i = txt.find('{', m.end())
        if i < 0:
            continue
        depth, j = 0, i
        while j < len(txt):
            ch = txt[j]
            if ch == '{':
                depth += 1
            elif ch == '}':
                depth -= 1
                if depth == 0:
                    break
            j += 1
        code = txt[m.start():j + 1]
        if len(code) < 60:
            continue
        line = txt[:m.start()].count('\n') + 1
        out.append({'fn': name, 'line': line, 'code': code, 'len': len(code)})
        if len(out) >= limit:
            break
    return out

def symbols(path):
    txt = open(path).read()
    consts = re.findall(r'export const (\w+)', txt)
    funcs = re.findall(r'export (?:async )?function (\w+)', txt)
    limits = re.findall(r'export const (\w*(?:MAX|LIMIT|MIN|STEP|RATIO|BYTES)\w*)\s*=\s*([^;\n]+)', txt)
    return consts, funcs, limits

def tests_for(slug, tid):
    out = []
    for pat in [f'web/src/features/tools/registry/{slug}*.test.ts', f'web/src/features/tools/adapters/{slug}*.test.ts',
                f'web/src/components/tools/workspaces/{slug}*.test.ts*']:
        out += glob.glob(pat)
    if tid:
        for f in glob.glob('web/src/**/*.test.ts*', recursive=True):
            if tid in open(f, errors='ignore').read() and f not in out:
                out.append(f)
    return sorted(set(out))

facts = []
for t in tools:
    tid = t['id']; slug = t['slug']
    regs = [f for f, s in reg_files.items() if f'"{tid}"' in s]
    adps = [f for f, s in adp_files.items() if f'"{tid}"' in s]
    if not adps:
        cand = [f for f in adp_files if os.path.basename(f)[:-3] == slug]
        adps = cand
    ws = ws_map.get(tid)
    entry = {
        'spec': t,
        'workspace': imp.get(ws or '', ''),
        'workspace_export': ws or '',
        'registry_files': regs,
        'adapter_files': adps,
        'prompts': [],
        'symbols': {},
        'tests': tests_for(slug, tid),
        'page_spec': '',
    }
    m = re.match(r'(\d{2})-', os.path.basename(glob.glob(f'{BASE}/page-specs/*-{slug}.md')[0]) if glob.glob(f'{BASE}/page-specs/*-{slug}.md') else '')
    ps = glob.glob(f'{BASE}/page-specs/*{slug}*.md')
    if ps: entry['page_spec'] = open(ps[0]).read()
    for f in regs + adps:
        ps_, msgs_ = extract_prompts(f)
        for p in ps_:
            p['file'] = f
        for m_ in msgs_:
            m_['file'] = f
        entry['prompts'] += ps_
        entry.setdefault('messages', []).extend(msgs_)
        entry.setdefault('code', []).extend([{**c, 'file': f} for c in grab_functions(open(f).read())])
        c, fn, lim = symbols(f)
        entry['symbols'][f] = {'consts': c[:60], 'funcs': fn[:60], 'limits': [list(x) for x in lim]}
    # dedupe prompts globally
    seen=set(); keep=[]
    for p in entry['prompts']:
        k=p['text']
        if k in seen: continue
        seen.add(k); keep.append(p)
    entry['prompts'] = keep
    facts.append(entry)

json.dump(facts, open('docs/V1.0/tool-plans/_generator/facts.json','w'), ensure_ascii=False, indent=1)
print('tools', len(facts))
for f in facts[:4]:
    print(f['spec']['id'], f['workspace'], len(f['prompts']), [os.path.basename(x) for x in f['registry_files']], [os.path.basename(x) for x in f['adapter_files']], len(f['page_spec']))
print('prompt counts', sorted([(len(f['prompts']), f['spec']['id']) for f in facts])[:8])
