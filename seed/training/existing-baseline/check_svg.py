"""Overlap / overflow check for inline SVG diagrams. Loads the page in Chromium, measures every <text>
and <rect>, and fails if (a) a text that starts inside a box runs past the box edge, (b) two texts
overlap, or (c) a text that is outside every box crosses a box border (arrow labels over borders).
usage: python3 check_svg.py doc.html [more.html ...]   → exit 1 on any problem"""
import sys, json
from playwright.sync_api import sync_playwright
JS = r"""
() => {
  const out=[];
  document.querySelectorAll('svg').forEach((svg,si)=>{
    const rects=[...svg.querySelectorAll('rect')].filter(r=>+r.getAttribute('width')<svg.viewBox.baseVal.width-5)
      .map(r=>({x:+r.getAttribute('x'),y:+r.getAttribute('y'),w:+r.getAttribute('width'),h:+r.getAttribute('height'),stroke:r.getAttribute('stroke')}))
      .filter(r=>r.stroke && r.stroke!=='none');
    const texts=[...svg.querySelectorAll('text')].map(t=>{const b=t.getBBox();return {t:t.textContent.trim(),x:b.x,y:b.y,w:b.width,h:b.height}}).filter(t=>t.t);
    const inside=(t,r,pad)=>t.x>=r.x-pad&&t.x+t.w<=r.x+r.w+pad&&t.y>=r.y-pad&&t.y+t.h<=r.y+r.h+pad;
    const hits=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
    const center=(t)=>({x:t.x+t.w/2,y:t.y+t.h/2});
    for(const t of texts){
      const host=rects.find(r=>{const c=center(t);return c.x>r.x&&c.x<r.x+r.w&&c.y>r.y&&c.y<r.y+r.h});
      if(host){ if(!inside(t,host,-2)) out.push({svg:si,kind:'overflow',text:t.t}); }
      else { for(const r of rects){ if(hits(t,r)) out.push({svg:si,kind:'crosses-border',text:t.t}); } }
    }
    for(let i=0;i<texts.length;i++) for(let j=i+1;j<texts.length;j++) if(hits(texts[i],texts[j])) out.push({svg:si,kind:'text-overlap',text:texts[i].t+'  ×  '+texts[j].t});
  });
  return out;
}
"""
bad=0
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page()
    for f in sys.argv[1:]:
        pg.goto('file://'+f); pg.wait_for_timeout(400)
        probs=pg.evaluate(JS)
        print(f"{f.split('/')[-1]}: {'ok' if not probs else str(len(probs))+' problem(s)'}")
        for x in probs: print('   ',x['kind'],'—',x['text'][:90]); bad+=1
    b.close()
sys.exit(1 if bad else 0)
