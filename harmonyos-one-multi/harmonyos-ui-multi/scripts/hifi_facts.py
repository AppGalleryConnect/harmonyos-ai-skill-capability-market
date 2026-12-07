# hifi_facts.py —— ArkTS 页面结构摘要（高保真「摘要 + 下钻」读取用）
# 用法: python hifi_facts.py Page1.ets [Page2.ets ...]
# 输出: 每页本地 import 下钻指引、build()/@Builder 容器链（带行号）、文案、
#       ForEach 数据源与顶层条目数（定义在本文件时可解析）、条件/断点分支、
#       资源引用。摘要用于确定结构事实与下钻位置；视觉细节（对齐、间距语义）
#       按 references/hifi-html.md 生成规则的平台语义翻译，不在此提取。
import os
import re
import sys

CONTAINER = re.compile(
    r'^\s*(NavDestination|Navigation|Tabs|TabContent|SideBarContainer|'
    r'Column|Row|Flex|Stack|Scroll|List|ListItem|Grid|GridRow|GridCol|'
    r'Swiper|WaterFlow|Button|TitleBar)\s*[\(\{]')
COMPONENT = re.compile(r'^\s*[A-Z][A-Za-z0-9_]*\s*\(')
LEAF = re.compile(
    r'^\s*(Text|Image|Icon|SymbolGlyph|TextInput|TextArea|TextField|Search|'
    r'Checkbox|Radio|Toggle|Slider|Progress|Divider|Badge|Marquee|Rating|'
    r'QRCode|TextClock|TextTimer|Circle|Rect|Path|Polygon|Polyline|Ellipse|'
    r'Line|Web|XComponent|Video|RichText|DataPanel|Gauge|Menu|MenuItem)\s*\(')
ATTR = re.compile(
    r'^\s*\.(alignItems|justifyContent|width|height|constraintSize|layoutWeight|'
    r'lanes|columnsTemplate|tabBar|barPosition|vertical|barWidth|barHeight|'
    r'hideTitleBar|mode|space)\(')
IMPORT = re.compile(r"^\s*import\b.*from\s+['\"]([^'\"]+)['\"]")
IMPORT_SYMS = re.compile(r"import\s+(?:type\s+)?\{([^}]+)\}")
TEXT_LIT = re.compile(r"""Text\s*\(\s*(['"])((?:(?!\1).)*)\1""")
FOREACH = re.compile(r"\bForEach\s*\(\s*([A-Za-z_][\w.]*)")
IFCOND = re.compile(r"^\s*(if|else\s+if)\s*\((.{0,90})")
RES = re.compile(r"\$r\s*\(\s*'([^']+)'")

MAX_CHAIN = 60
MAX_TEXT = 30
MAX_RES = 15


def brace_delta(line):
    return line.count('{') - line.count('}')


def block_end(lines, start):
    depth = 0
    for j in range(start, len(lines)):
        depth += brace_delta(lines[j])
        if depth <= 0 and j > start:
            return j
    return len(lines) - 1


def array_body(src, start_idx):
    depth = 0
    for i in range(start_idx, min(start_idx + 200000, len(src))):
        c = src[i]
        if c == '[':
            depth += 1
        elif c == ']':
            depth -= 1
            if depth == 0:
                return src[start_idx + 1:i]
    return None


def top_count(body):
    if body is None:
        return None
    depth, parts, has = 0, 1, False
    for c in body:
        if c in '{[(':
            depth += 1
            has = True
        elif c in '}])':
            depth -= 1
        elif c == ',' and depth == 0:
            parts += 1
        elif not c.isspace():
            has = True
    return parts if has else 0


def find_array_def(src, name):
    for pat in (r'\b%s\s*:\s*[A-Za-z_<>\[\], ]{0,60}\[' % re.escape(name),
                r'\b(?:const|let)\s+%s\s*=\s*\[' % re.escape(name)):
        m = re.search(pat, src)
        if m:
            line_no = src[:m.start()].count('\n') + 1
            bracket = src.index('[', m.start())
            return line_no, top_count(array_body(src, bracket))
    return None


def extract(path):
    try:
        src = open(path, encoding='utf-8').read()
    except OSError as e:
        return ['== %s 读取失败: %s' % (path, e)]
    lines = src.split('\n')
    out = ['== %s  (%d 行)' % (path, len(lines))]

    # 本地 import：符号 → 模块，相对路径尝试解析为文件供下钻
    imports = {}
    for i, ln in enumerate(lines[:80]):
        if not IMPORT.match(ln):
            continue
        mod = IMPORT.match(ln).group(1)
        m = IMPORT_SYMS.search(ln)
        syms = [s.strip().split(' as ')[-1] for s in (m.group(1).split(',') if m else [])]
        for s in syms:
            imports[s] = mod
    rel = [(s, m) for s, m in imports.items() if m.startswith('.')]
    if imports:
        out.append('  [本地 import 下钻]')
        for s, m in list(imports.items())[:8]:
            tip = ''
            if m.startswith('.'):
                cand = os.path.normpath(os.path.join(os.path.dirname(path), m))
                for ext in ('.ets', '/index.ets', ''):
                    if os.path.isfile(cand + ext):
                        tip = ' → ' + cand + ext
                        break
            out.append('    %-28s from %s%s' % (s, m, tip or (' → 工程内搜索: %s 定义' % s if not m.startswith('.') else '')))

    texts, foreachs, conds, res = [], [], [], set()
    emitted = 0
    i = 0
    in_chain = False
    build_roots = []  # (kind, root, 是否承载 Tabs, 行号)
    hosted = []       # TabContent 承载的内容组件名
    tc_pending = False
    while i < len(lines):
        ln = lines[i]
        is_build = bool(re.match(r'^\s*build\s*\(', ln))
        if is_build:
            start = i
        elif re.match(r'^\s*@\s*Builder\b', ln):
            start = i
            while start < len(lines) and '{' not in lines[start]:
                start += 1
            if start >= len(lines):
                i += 1
                continue
        else:
            i += 1
            continue
        end = block_end(lines, start)
        if not in_chain:
            out.append('  [build/@Builder 容器链]')
            in_chain = True
        out.append('  L%-5d %s' % (i + 1, ln.strip()[:90]))
        emitted += 1
        root_name = None
        root_comp = None
        block_tabs = False
        for j in range(start, end + 1):
            if emitted >= MAX_CHAIN:
                out.append('    ...(链截断，按行号局部读取)')
                break
            row = lines[j]
            mc = CONTAINER.match(row)
            if mc:
                if mc.group(1) in ('Tabs', 'TabContent'):
                    block_tabs = True
                if mc.group(1) == 'TabContent':
                    tc_pending = True
                if is_build and root_name is None:
                    root_name = mc.group(1)
            mcomp = COMPONENT.match(row)
            if not mc and tc_pending and mcomp:
                nm = mcomp.group(0).strip()[:-1].strip()
                if nm and nm not in hosted:
                    hosted.append(nm)
                tc_pending = False
            if is_build and root_name is None and root_comp is None and mcomp:
                root_comp = mcomp.group(0).strip()[:-1].strip()
            if not LEAF.match(row) and (mc or mcomp or ATTR.match(row)):
                out.append('  L%-5d   %s' % (j + 1, row.strip()[:90]))
                emitted += 1
            m = TEXT_LIT.search(row)
            if m and len(texts) < MAX_TEXT:
                texts.append((j + 1, m.group(2)[:40]))
            for m in FOREACH.finditer(row):
                foreachs.append((j + 1, m.group(1)))
            m = IFCOND.match(row)
            if m:
                conds.append((j + 1, (m.group(1) + '(' + m.group(2)).strip()[:90]))
            for m in RES.finditer(row):
                if len(res) < MAX_RES:
                    res.add(m.group(1))
        i = end + 1
        if is_build:
            if root_name:
                build_roots.append(('container', root_name, block_tabs, start + 1))
            elif root_comp:
                build_roots.append(('component', root_comp, block_tabs, start + 1))

    def shell_line():
        for kind, root, has_tabs, ln in build_roots:
            if kind == 'container' and root == 'NavDestination' and has_tabs:
                return '  [外壳判定] L%d NavDestination 内承载 Tabs → tab 宿主页：各帧画页签（直板底部、宽屏按 SPEC 形态迁移），同一 compare 各帧外壳一致' % ln
        for kind, root, has_tabs, ln in build_roots:
            if kind == 'container' and root in ('Tabs', 'TabContent'):
                return '  [外壳判定] L%d build 根为 %s → tab 根页：各帧画页签（直板底部、宽屏按 SPEC 形态迁移），同一 compare 各帧外壳一致' % (ln, root)
        for kind, root, has_tabs, ln in build_roots:
            if kind == 'container' and root == 'NavDestination':
                return '  [外壳判定] L%d build 根为 NavDestination → 推入页：各帧不画宿主页签；但本页若同时出现在宿主页摘要的 TabContent 清单中，则作为 tab 内容展示的节各帧画页签（双身份以宿主承载为准）' % ln
        for kind, root, has_tabs, ln in build_roots:
            if kind == 'container' and root == 'Navigation':
                return '  [外壳判定] L%d build 根为 Navigation → 导航宿主页：结合是否承载 Tabs 判断页签有无' % ln
        for kind, root, has_tabs, ln in build_roots:
            if kind == 'component':
                return '  [外壳判定] L%d build 根为自定义组件 %s 调用 → 外壳随宿主组件：下钻核实；若宿主为 Tabs/TabContent 承载则各帧画页签' % (ln, root)
        if build_roots:
            roots_txt = '/'.join('%s(L%d)' % (r, ln) for _, r, _, ln in build_roots)
            return '  [外壳判定] build 根为 %s（普通容器）→ 外壳随宿主：若被宿主页 TabContent 承载则等同 tab 根页（各帧画页签），否则按宿主承载关系核实；对照宿主页摘要的 TabContent 清单' % roots_txt
        return '  [外壳判定] 未发现 build() 根容器 → 核实页面类型（内容组件/弹窗页）与宿主关系后再定外壳'
    out.insert(1, shell_line())
    if hosted:
        disp = [(h[:-7] if h.endswith('Builder') else h) for h in hosted[:8]]
        out.insert(2, '  [TabContent 承载] ' + '、'.join(disp) + ' → 这些内容页等同 tab 根页：各帧画宿主页签（直板底部、宽屏按 SPEC 形态迁移）；清单成员即使自带 NavDestination 也以本承载为准')

    if texts:
        out.append('  [文案 Text]')
        for ln_no, t in texts:
            out.append('    L%-5d %s' % (ln_no, t))
    if foreachs:
        out.append('  [ForEach 数据源]')
        for ln_no, name in foreachs:
            base = name.split('.')[-1]
            d = find_array_def(src, base)
            if d:
                out.append('    L%-5d ForEach(%s) → 本文件 L%d 定义，顶层条目 %s' % (ln_no, name, d[0], d[1]))
            elif base in imports:
                out.append('    L%-5d ForEach(%s) → 定义不在本文件，import 自 %s（工程内搜索后局部读取）' % (ln_no, name, imports[base]))
            else:
                out.append('    L%-5d ForEach(%s) → 定义不在本文件（VM/入参），沿赋值来源下钻' % (ln_no, name))
    if conds:
        out.append('  [条件/断点分支]')
        for ln_no, c in conds[:12]:
            out.append('    L%-5d %s' % (ln_no, c))
    if res:
        out.append('  [资源引用] ' + '  '.join(sorted(res)))
    return out


print('注: Column/Row 未显式 .alignItems 时交叉轴默认居中（ArkUI 平台语义，源码不出现）')
for p in sys.argv[1:]:
    for row in extract(p):
        print(row)
