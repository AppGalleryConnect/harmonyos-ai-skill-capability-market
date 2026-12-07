# hifi_check.py —— 高保真 HTML 结构配平、DOM 形状与几何校验
#
# 用法: python hifi_check.py hifi-B01.html [hifi-B02.html ...] [--no-geo]
# 判定: 逐文件输出「结构 OK」「几何 OK」且退出码 0 才通过。
#   结构层: div 开闭配平、多余闭合、未闭合残留、device-frame/screen-wrap/anno 父级错位。
#   几何层: 驱动系统 Edge/Chrome 无头渲染（--dump-dom 注入探针，零第三方依赖），逐设备框检测:
#     - 截断: 内容元素超出 device-ui 画布边界（状态栏等系统层除外）
#     - 遮挡: 同画布内两段文本矩形重叠超过小方面积的 20%
#     - 溢出: device-ui scrollHeight 超过画布高（内容被 overflow:hidden 静默裁切）
#     - 断点不一致: 同节内断点相同（按画布宽 <600 sm / <840 md / <1240 lg / 其余 xl 推导）的帧
#       结构指纹（元素数/文本叶数/图片数）不一致，说明同断点帧布局结构被画成了两样
#   未找到可用浏览器或指定 --no-geo 时跳过几何校验并打印提示，不阻断结构判定。
import html as html_mod
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from html.parser import HTMLParser

VOID = {"meta", "br", "img", "hr", "input", "link"}

BROWSER_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]

PROBE = r"""
<script>
(function(){
  var TOL=2, out=[], SEC={}, CONTRAST_SEEN={};
  document.querySelectorAll('.device-frame').forEach(function(frame){
    var device=frame.getAttribute('data-device')||'?';
    var sec=frame.closest?frame.closest('section.hifi-page'):null;
    var page=sec?(sec.getAttribute('data-page')||'?'):'?';
    var chg=sec?(sec.getAttribute('data-changes')||''):'';
    var ui=frame.querySelector('.device-ui');
    if(!ui)return;
    var uiRect=ui.getBoundingClientRect();
    var scale=uiRect.width/ui.offsetWidth||1;
    var W=ui.offsetWidth,H=ui.offsetHeight;
    function isStatusbar(el){while(el&&el!==frame){var c=(el.className||'').toString();if(c.indexOf('statusbar')>=0||c.indexOf('sb-')===0)return true;el=el.parentElement;}return false;}
    function directText(el){for(var i=0;i<el.childNodes.length;i++){var n=el.childNodes[i];if(n.nodeType===3&&n.textContent.trim())return true;}return false;}
    function scrollableAxis(cs,el){var ax=['overflowX','overflowY'];for(var i=0;i<ax.length;i++){var v=cs[ax[i]];if(v==='auto'||v==='scroll'||v==='overlay'){if(i===0&&el.scrollWidth>el.clientWidth+1)return true;if(i===1&&el.scrollHeight>el.clientHeight+1)return true;}}return false;}
    function inScrollCtx(el){
      var a=el.parentElement;
      while(a&&a!==ui){if(scrollableAxis(getComputedStyle(a),a))return true;a=a.parentElement;}
      return scrollableAxis(getComputedStyle(ui),ui);
    }
    function hasContent(el){
      if(el.tagName==='IMG')return true;
      if(directText(el))return true;
      var cs=getComputedStyle(el);
      if(cs.backgroundImage!=='none')return true;
      var bg=cs.backgroundColor;
      if(bg&&bg!=='rgba(0, 0, 0, 0)'&&bg!=='transparent')return true;
      if(parseFloat(cs.borderTopWidth)>0||parseFloat(cs.borderLeftWidth)>0)return true;
      return false;
    }
    function parseC(c){var m=c&&c.match&&c.match(/rgba?\(([^)]+)\)/);if(!m)return null;var p=m[1].split(',').map(parseFloat);return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
    function lumC(c){var f=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);};return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b);}
    function bgOf(el){
      var chain=[],a=el;
      while(a&&a!==frame){chain.push(a);a=a.parentElement;}
      var cur={r:255,g:255,b:255,a:1};
      for(var i=chain.length-1;i>=0;i--){
        var cs2=getComputedStyle(chain[i]);
        if(cs2.backgroundImage!=='none')return null;
        var bg=parseC(cs2.backgroundColor);
        if(bg&&bg.a>0){var na=bg.a+cur.a*(1-bg.a);cur={r:(bg.r*bg.a+cur.r*cur.a*(1-bg.a))/na,g:(bg.g*bg.a+cur.g*cur.a*(1-bg.a))/na,b:(bg.b*bg.a+cur.b*cur.a*(1-bg.a))/na,a:1};}
      }
      return cur;
    }
    function rgb2lab(r,g,b){
      var f=function(v){v/=255;return v>0.04045?Math.pow((v+0.055)/1.055,2.4):v/12.92;};
      var R=f(r),G=f(g),B=f(b);
      var x=(R*0.4124+G*0.3576+B*0.1805)/0.95047,y=R*0.2126+G*0.7152+B*0.0722,z=(R*0.0193+G*0.1192+B*0.9505)/1.08883;
      var g2=function(t){return t>0.008856?Math.cbrt(t):7.787*t+16/116;};
      var fx=g2(x),fy=g2(y),fz=g2(z);
      return [116*fy-16,500*(fx-fy),200*(fy-fz)];
    }
    function deltaE(c1,c2){
      var a=rgb2lab(c1.r,c1.g,c1.b),b=rgb2lab(c2.r,c2.g,c2.b);
      return Math.sqrt(Math.pow(a[0]-b[0],2)+Math.pow(a[1]-b[1],2)+Math.pow(a[2]-b[2],2));
    }
    function contrastOf(el){
      var cs2=getComputedStyle(el);
      var tc=parseC(cs2.color),bg=bgOf(el);
      if(!tc||!bg||tc.a<0.1)return null;
      if(tc.a<1){var na=tc.a+bg.a*(1-tc.a);tc={r:(tc.r*tc.a+bg.r*bg.a*(1-tc.a))/na,g:(tc.g*tc.a+bg.g*bg.a*(1-tc.a))/na,b:(tc.b*tc.a+bg.b*bg.a*(1-tc.a))/na,a:1};}
      return {dE:deltaE(tc,bg)};
    }
    function clippedInScroll(el){
      var a=el.parentElement;
      while(a&&a!==ui){
        if(scrollableAxis(getComputedStyle(a),a)){
          var r=a.getBoundingClientRect(), er=el.getBoundingClientRect(), tol=3;
          if(er.bottom>r.bottom+tol||er.top<r.top-tol||er.right>r.right+tol||er.left<r.left-tol)return true;
        }
        a=a.parentElement;
      }
      return false;
    }
    function vis(el){var cs=getComputedStyle(el);return cs.display!=='none'&&cs.visibility!=='hidden'&&parseFloat(cs.opacity||'1')>0.05;}
    var els=Array.prototype.filter.call(ui.querySelectorAll('*'),vis), texts=[], imgs=0;
    els.forEach(function(el){
      if(el.tagName==='IMG')imgs++;
      if(isStatusbar(el))return;
      var r=el.getBoundingClientRect();
      if(r.width<=0&&r.height<=0)return;
      var x=(r.left-uiRect.left)/scale, y=(r.top-uiRect.top)/scale, w=r.width/scale, h=r.height/scale;
      var over=[];
      if(x<-TOL)over.push('左'+(-x).toFixed(0));
      if(y<-TOL)over.push('上'+(-y).toFixed(0));
      if(x+w>W+TOL)over.push('右'+(x+w-W).toFixed(0));
      if(y+h>H+TOL)over.push('下'+(y+h-H).toFixed(0));
      if(over.length&&hasContent(el)&&!inScrollCtx(el)){
        out.push({p:page,c:chg,d:device,k:'截断',t:(el.className||el.tagName).toString().slice(0,40)+' 超出画布 '+over.join('/')+'px（无滚动容器，静默裁切）'});
      }
      if(directText(el)){
        texts.push({el:el,x:x,y:y,w:w,h:h});
        var ct=contrastOf(el);
        if(ct&&ct.dE<25){
          var seenKey=page+'||'+chg+'||'+el.textContent.trim().slice(0,12)+'||'+ct.dE.toFixed(0);
          if(!CONTRAST_SEEN[seenKey]){
            CONTRAST_SEEN[seenKey]=1;
            out.push({p:page,c:chg,d:'*',k:'对比度不足',t:'文本「'+el.textContent.trim().slice(0,12)+'」色差 ΔE '+ct.dE.toFixed(0)+'（<25），人眼难以辨识（各设备帧同）'});
          }
        }
      }
    });
    for(var i=0;i<texts.length;i++)for(var j=i+1;j<texts.length;j++){
      var a=texts[i],b=texts[j];
      if(a.el.contains(b.el)||b.el.contains(a.el))continue;
      if(clippedInScroll(a.el)||clippedInScroll(b.el))continue;
      var ix=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x));
      var iy=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
      if(ix>0&&iy>0){
        var inter=ix*iy, smaller=Math.min(a.w*a.h,b.w*b.h);
        if(smaller>0&&inter/smaller>0.2){
          out.push({p:page,c:chg,d:device,k:'遮挡',t:'文本「'+a.el.textContent.trim().slice(0,12)+'」与「'+b.el.textContent.trim().slice(0,12)+'」重叠'+Math.round(inter/smaller*100)+'%'});
        }
      }
    }
    if(ui.scrollHeight>H+TOL&&!scrollableAxis(getComputedStyle(ui),ui))out.push({p:page,c:chg,d:device,k:'溢出',t:'内容总高超出画布 '+(ui.scrollHeight-H).toFixed(0)+'px 且根容器不可滚动，被静默裁切'});
    var bp=W<600?'sm':(W<840?'md':(W<1240?'lg':'xl'));
    var key=page+'||'+chg;
    (SEC[key]=SEC[key]||[]).push({dev:device,bp:bp,el:els.length,tx:texts.length,im:imgs});
    out.push({p:page,c:chg,d:device,k:'__fp',t:els.length+'|'+texts.length+'|'+imgs});
  });
  Object.keys(SEC).forEach(function(key){
    var groups={};
    SEC[key].forEach(function(f){(groups[f.bp]=groups[f.bp]||[]).push(f);});
    Object.keys(groups).forEach(function(bp){
      var g=groups[bp];
      if(g.length<2)return;
      var a=g[0];
      for(var i=1;i<g.length;i++){
        var b=g[i];
        if(a.el!==b.el||a.tx!==b.tx||a.im!==b.im){
          out.push({p:key.split('||')[0],c:key.split('||')[1],d:bp,k:'断点不一致',t:'同节 '+bp+' 帧（'+g.map(function(x){return x.dev;}).join(' 与 ')+'）结构不一致: 元素 '+g.map(function(x){return x.el;}).join('/')+'，文本 '+g.map(function(x){return x.tx;}).join('/')+'，图片 '+g.map(function(x){return x.im;}).join('/')});
        }
      }
    });
    var txs={};
    SEC[key].forEach(function(f){txs[f.tx]=1;});
    if(Object.keys(txs).length>1){
      out.push({p:key.split('||')[0],c:key.split('||')[1],d:'*',k:'断点间不一致',t:'同节各断点帧文本叶数不一致（区块/条目被增删）: '+SEC[key].map(function(f){return f.dev+':'+f.tx;}).join(' ')});
    }
  });
  var pre=document.createElement('pre');
  pre.id='__hifi_geo_result__';
  pre.textContent=JSON.stringify(out);
  document.body.appendChild(pre);
})();
</script>
"""


class Shape(HTMLParser):
    """DOM 形状断言：骨架契约要求的父子关系见 references/hifi-html.md。"""

    def __init__(self):
        super().__init__()
        self.stack = []
        self.errors = []

    def handle_starttag(self, tag, attrs):
        if tag in VOID:
            return
        cls = (dict(attrs).get("class") or "").split()
        if tag == "div" and cls:
            parent = " ".join(self.stack[-1][1]) if self.stack else ""
            if "device-frame" in cls and parent != "compare":
                self.errors.append("device-frame 父级=%s" % (parent or "非 compare"))
            if "screen-wrap" in cls and parent != "device-frame":
                self.errors.append("screen-wrap 父级=%s" % (parent or "非 device-frame"))
            if "anno" in cls and parent != "device-frame":
                self.errors.append("anno 父级=%s" % (parent or "非 device-frame"))
        self.stack.append((tag, cls))

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if not any(t == tag for t, _ in self.stack):
            self.errors.append("多余闭合 </%s>" % tag)
            return
        while self.stack and self.stack[-1][0] != tag:
            self.stack.pop()
        self.stack.pop()


def find_browser():
    for p in BROWSER_CANDIDATES:
        if os.path.isfile(p):
            return p
    for name in ("msedge", "chrome", "chromium", "google-chrome"):
        w = shutil.which(name)
        if w:
            return w
    return None


def dump_dom(browser, url):
    base = [browser, "--disable-gpu", "--disable-extensions", "--no-first-run",
            "--virtual-time-budget=5000", "--dump-dom", url]
    for extra in ("--headless=new", "--headless"):
        try:
            r = subprocess.run(base[:1] + [extra] + base[1:], capture_output=True, timeout=90)
            if r.returncode == 0 and r.stdout:
                return r.stdout.decode("utf-8", "replace")
        except Exception:
            continue
    return None


def geo_check(paths):
    """返回 {path: [issue,...]}；None 表示跳过（无浏览器）。
    含跨文件比对：同名 data-page 在多个文件中同设备指纹不一致时报「跨文件同页不一致」。"""
    browser = find_browser()
    if not browser:
        print("几何校验跳过: 未找到 Edge/Chrome（可用 --no-geo 显式跳过）")
        return None
    results = {}
    fp_map = {}
    for path in paths:
        src = open(path, encoding="utf-8").read()
        fd, tmp = tempfile.mkstemp(suffix=".geo.html", dir=os.path.dirname(os.path.abspath(path)) or ".")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(src.replace("</body>", PROBE + "</body>", 1) if "</body>" in src else src + PROBE)
            dom = dump_dom(browser, "file:///" + os.path.abspath(tmp).replace("\\", "/"))
            issues = []
            if dom:
                m = re.search(r'<pre id="__hifi_geo_result__">(.*?)</pre>', dom, re.S)
                if m:
                    try:
                        issues = json.loads(html_mod.unescape(m.group(1)))
                    except Exception:
                        issues = [{"p": "?", "c": "", "d": "?", "k": "脚本", "t": "探针结果解析失败"}]
            else:
                issues = [{"p": "?", "c": "", "d": "?", "k": "脚本", "t": "无头浏览器未返回渲染结果"}]
            fps = [i for i in issues if i.get("k") == "__fp"]
            issues = [i for i in issues if i.get("k") != "__fp"]
            fname = os.path.basename(path)
            for fp in fps:
                key = (fp["p"], fp["d"])
                if key in fp_map:
                    prev_file, prev_v = fp_map[key]
                    if prev_v != fp["t"]:
                        issues.append({"p": fp["p"], "c": "", "d": fp["d"], "k": "同页不一致",
                                       "t": "与 %s 中同名节指纹不一致（元素|文本|图片 %s vs %s）；同页各节必须同一目标态与同一 data-page 标识" % (prev_file, prev_v, fp["t"])})
                else:
                    fp_map[key] = (fname, fp["t"])
            results[path] = issues
        finally:
            try:
                os.remove(tmp)
            except OSError:
                pass
    return results


def main(argv):
    no_geo = "--no-geo" in argv
    paths = [a for a in argv if a != "--no-geo"]
    failed = False
    for path in paths:
        src = open(path, encoding="utf-8").read()
        opens = len(re.findall(r"<div\b", src))
        closes = len(re.findall(r"</div>", src))
        errors = []
        if opens != closes:
            errors.append("div 开闭不配平: %d 开 / %d 闭" % (opens, closes))
        chk = Shape()
        chk.feed(src)
        chk.close()
        if chk.stack:
            errors.append("未闭合残留 %d 个" % len(chk.stack))
        errors += chk.errors
        hex8 = sorted(set(re.findall(r"#[0-9a-fA-F]{8}\b", src)))
        if hex8:
            errors.append("8位hex颜色 %d 种（CSS 按 RGBA 解析，与 ArkUI ARGB 语义相反，须转 rgba()）: %s"
                          % (len(hex8), " ".join(hex8[:5])))
        print("%s => %s" % (path, "; ".join(errors[:6]) if errors else "结构 OK"))
        failed = failed or bool(errors)

    if no_geo or not paths:
        return 1 if failed else 0

    geo = geo_check(paths)
    if geo is None:
        return 1 if failed else 0
    for path in paths:
        issues = geo.get(path, [])
        if not issues:
            print("%s => 几何 OK" % path)
            continue
        hard = issues
        if hard:
            failed = True
            print("%s => 几何问题 %d 处" % (path, len(hard)))
        for it in hard[:10]:
            head = "  [节=%s" % it.get("p", "?")
            if it.get("c"):
                head += " | %s" % it["c"]
            head += " | 设备=%s] %s: %s" % (it.get("d", "?"), it.get("k", "?"), it.get("t", ""))
            print(head)
        if len(hard) > 10:
            print("  ... 其余 %d 处略" % (len(hard) - 10))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
