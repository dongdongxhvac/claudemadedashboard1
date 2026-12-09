"""Build existing_engineer_print_station.html from the v1 shell + v2 doc list.
Docs come from docs/ (unpacked v1) and docs_v2/ (new)."""
import re,base64,json,html,os
V1='/mnt/user-data/outputs/new_hire_print_station.html'
OUT='/home/claude/v2/existing_engineer_print_station.html'
D1='/home/claude/v2/docs/'; D2='/home/claude/v2/docs_v2/'

# (group, title, file, checked, warn)
# ---- gates: nothing ships with an overlapping diagram or a quiz with a tell ----
import subprocess, glob as _glob
_svg_docs=[f for f in sorted(_glob.glob('/home/claude/v2/docs_v2/*.html')) if '<svg' in open(f,encoding='utf-8').read()]
_r=subprocess.run(['python3','/home/claude/v2/check_svg.py',*_svg_docs],capture_output=True,text=True)
print(_r.stdout.strip())
if _r.returncode: raise SystemExit('SVG overlap check failed — fix the diagram before building the station')
_EXPECTED_PAGES={'bms_overview_v2.html':3,'bms_find_on_screen_v2.html':1,'baseline_2wk_workflow.html':1,'group2_standard.html':1,
 'manager_sop_baseline.html':1,'baseline_tracker.html':3,'assessment_partA.html':6,'assessment_partB.html':3,
 'hvac_oneline_examples.html':4,'equipment_onelines.html':6}
from playwright.sync_api import sync_playwright as _spw
from pypdf import PdfReader as _PR
with _spw() as _p:
    _b=_p.chromium.launch(); _pg=_b.new_page(); _bad=[]
    for _f,_n in _EXPECTED_PAGES.items():
        _pg.goto('file:///home/claude/v2/docs_v2/'+_f); _pg.wait_for_timeout(300)
        _pg.pdf(path='/tmp/_pc.pdf',landscape=True,prefer_css_page_size=True,print_background=True)
        _got=len(_PR('/tmp/_pc.pdf').pages)
        if _got!=_n: _bad.append(f'{_f}: {_got} pages, expected {_n}')
    _b.close()
if _bad: raise SystemExit('page-count check failed — '+'; '.join(_bad))
print('page counts ok')
for _g in ('/home/claude/v2/gen_quiz.py','/home/claude/v2/gen_bms_quiz.py'):
    _q=subprocess.run(['python3',_g],capture_output=True,text=True)
    if _q.returncode: raise SystemExit(_q.stderr.strip().splitlines()[-1])
LIST=[
 ('Program','Baseline Tracker — board · scores · 2-week log · Day 1 agenda (3 pages)',D2+'baseline_tracker.html',True,False),
 ('Program','2-Week Workflow — assess · gap · train',D2+'baseline_2wk_workflow.html',True,False),
 ('Program','Day 1 · Part A — major equipment: start sequence + circle and name (5 pages + key)',D2+'assessment_partA.html',True,False),
 ('Program','Day 1 · Part B + D — basic knowledge check (25 q) + one-line diagram (2 pages + key)',D2+'assessment_partB.html',True,False),
 ('Program','Communicate · Plan · Document — the standard',D2+'group2_standard.html',True,False),
 ('Set-up','Building Check (access / BMS / remote)',D1+'05.html',True,False),
 ('Set-up','UPark Site Map (printable view)',D1+'03.html',False,False),
 ('Set-up','Binney Site Map (printable view)',D1+'04.html',False,False),
 ('Overviews — print per gap','HVAC one-line — worked examples, 2 per site (300 Mass Ave · 750 Main · 675 West Kendall · 50 Hampshire)',D2+'hvac_oneline_examples.html',True,False),
 ('Overviews — print per gap','HVAC Overview',D1+'06.html',False,False),
 ('Overviews — print per gap','Plumbing Overview',D1+'07.html',False,False),
 ('Overviews — print per gap','Electrical Overview',D1+'08.html',False,False),
 ('Overviews — print per gap','Life Safety Overview',D1+'09.html',False,False),
 ('Overviews — print per gap','BMS Overview — one page: graphics → controller → relay → equipment · hardware vs software points',D2+'bms_overview_v2.html',False,False),
 ('Equipment — print per gap','Equipment one-lines — AHU · boiler · chiller · tower · generator · fire pump (6 pages)',D2+'equipment_onelines.html',True,False),
 ('Equipment — print per gap','Boiler — Overview',D1+'11.html',False,False),
 ('Equipment — print per gap','Boiler — Find It & Tag It (24)',D1+'12.html',False,False),
 ('Equipment — print per gap','Chiller — Overview',D1+'13.html',False,False),
 ('Equipment — print per gap','Chiller — Find It & Tag It (19)',D1+'14.html',False,False),
 ('Equipment — print per gap','Cooling Tower — Overview',D1+'15.html',False,False),
 ('Equipment — print per gap','Cooling Tower — Find It & Tag It (18)',D1+'16.html',False,False),
 ('Equipment — print per gap','AHU — Overview',D1+'17.html',False,False),
 ('Equipment — print per gap','AHU — Find It & Tag It (17)',D1+'18.html',False,False),
 ('Equipment — print per gap','Find It On Screen — BMS (5 systems × graphics · alarm · trend)',D2+'bms_find_on_screen_v2.html',False,False),
 ('Reference','Equipment Glossary',D1+'20.html',False,False),
 ('Reference','Terminology & Coverage (2-col reference)',D1+'21.html',False,False),
 ('Manager only','Manager SOP — run the 2-week baseline',D2+'manager_sop_baseline.html',False,True),
 ('Manager only','Quiz Answer Key — MENTOR COPY',D1+'22.html',False,True),
 ('Manager only','2027 Training Plan — quarterly goals',D1+'24.html',False,True),
 ('Manager only','8-Week Program — Brief (QBR)',D1+'25.html',False,True),
]

s=open(V1).read()
titles=[t for _,t,_,_,_ in LIST]
docs=[base64.b64encode(open(f,encoding='utf-8').read().encode('utf-8')).decode() for _,_,f,_,_ in LIST]

# list rows
rows=[]; last=None
for i,(g,t,f,ck,warn) in enumerate(LIST):
    if g!=last:
        gchecked=' checked' if any(c for gg,_,_,c,_ in LIST if gg==g) else ''
        rows.append(f'<div class="grp"><label><input type="checkbox" class="gk" data-g="{html.escape(g)}"{gchecked} onchange="grpToggle(this)"> {html.escape(g)}</label></div>')
        last=g
    rows.append(f'<div class="row{" warn" if warn else ""}" data-g="{html.escape(g)}"><label><input type="checkbox" class="ck" data-i="{i}"{" checked" if ck else ""} onchange="count()"> <span class="t" onclick="preview({i});return false">{html.escape(t)}</span></label></div>')
a=s.index('<div class="grp">'); b=s.index('  </div>\n  <div class="prev">')
s=s[:a]+'\n'.join(rows)+'\n'+s[b:]
# payloads
s=re.sub(r'const DOCS=\[.*?\];', lambda m:'const DOCS='+json.dumps(docs)+';', s, count=1, flags=re.S)
s=re.sub(r'const TITLES=\[.*?\];', lambda m:'const TITLES='+json.dumps(titles)+';', s, count=1, flags=re.S)
# header text
s=s.replace('<title>New-Hire Print Station</title>','<title>Existing Engineer Baseline — Print Station</title>')
s=re.sub(r'<title>[^<]*</title>','<title>Existing Engineer Baseline — Print Station</title>',s,count=1)
s=s.replace('<h1>New-Hire Print Station — every handout, one place</h1>','<h1>Existing Engineer Baseline — Print Station</h1>')
s=s.replace("Tick what the next new hire needs, then PRINT SELECTED — documents print one after another (one dialog each; set the printer once and keep hitting Print). Click a title to preview it on the right. Amber = mentor-only, keep out of the hire's binder.",
            "Default = the three sheets every engineer gets (tracker · 2-week workflow · standard) and the building check. Everything else prints per gap after the pre-check. Click a title to preview. Amber = manager-only.")
open(OUT,'w').write(s)
# verify
s3=open(OUT).read()
d3=json.loads(re.search(r'const DOCS=(\[.*?\]);',s3,re.S).group(1)); t3=json.loads(re.search(r'const TITLES=(\[.*?\]);',s3,re.S).group(1))
assert len(d3)==len(t3)==len(LIST)
idx=sorted(int(x) for x in re.findall(r'data-i="(\d+)"',s3)); assert idx==list(range(len(LIST))), idx
assert s3.count('<div')==s3.count('</div>'), (s3.count('<div'),s3.count('</div>'))
print('ok', len(LIST),'docs', len(s3)//1024,'KB')
