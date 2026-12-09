"""Existing-Engineer Baseline Tracker — same markup as the new-hire tracker so
web/src/lib/trainingBoard.ts parses it unchanged (.board .fg .fgh .cnt .fi
.num .t .bx .box .wk .under .hw .wkb.lab, .idrow .v.prog, log table, .hab,
ul.c first meeting, .mail ×2, .sigk). Pre-check boxes (Have / Seen / Need)
live in a .pre span the parser ignores — paper only."""
import html
OUT='/home/claude/v2/docs_v2/baseline_tracker.html'
def esc(t): return html.escape(t,quote=False)

# (section title, [(item, control)])  control: 'check' | ('count',n) | 'hours8' | 'weeks8' | ('labels','a,b,c')
CATS=[
 ('Set-up',[
   ('BMS logins',('labels','Siemens,Delta,JCI,Schneider')),
   ('PC login','check'),
   ('COVE — login, app, my PM list','check'),
   ('LOTO — own locks, evaluation',('count',2)),
   ('PlantLog app','check'),
   ('Tools — issued list','check'),
   ('Keys — ring vs list','check'),
   ('Badges — every building','check'),
   ('UKG — punches, PTO','check'),
   ('Workday — trainings current','check')]),
 ('Communicate · plan · document',[
   ('Week at ≥35 h in COVE','hours8'),
   ('Daily target met — 7 h / 8.5 h','weeks8'),
   ('PM closed with a note',('count',3)),
   ('WO / ODT closed with a note',('count',3)),
   ('WO / NPM created when needed',('count',2)),
   ('Plans the day from the PM list','check'),
   ('No PM overdue without a decision','check'),
   ('Answers email · text · call, same shift','check')]),
 ('PM training — routine',[
   ('Water treatment',('count',2)),('Drip-drum',('count',2)),('Roof drain',('count',2)),('SPCC',('count',2)),
   ('Generator test',('count',2)),('Fire pump test',('count',2)),('Water meter read',('count',2)),('Electrical meter read',('count',2)),
   ('Building round — each area',('count',4))]),
 ('PM training — small MEP',[
   ('VAV',('count',2)),('FCU',('count',2)),('UH / CUH',('count',2)),('Water heater',('count',2)),
   ('Pump',('count',2)),('Motor',('count',2)),('Big exhaust fan',('count',2)),('Small exhaust fan',('count',2))]),
 ('PM training — major',[
   ('AHU',('count',2)),('RTU',('count',2)),
   ('Boiler — HE',('count',2)),('Boiler — LE',('count',2)),('Boiler — efficiency test','check'),('Boiler — punching','check'),
   ('Chiller — water cooled',('count',2)),('Chiller — punching','check'),('Chiller — air cooled (coil · fan · comp)',('count',2)),
   ('Cooling tower',('count',2)),('Tower cleaning support','check')]),
 ('Overview + quiz · tag it',[
   ('HVAC — quiz','check'),('Plumbing — quiz','check'),('Electrical — quiz','check'),('Life Safety — quiz','check'),('BMS — quiz','check'),
   ('Boiler — tag it 100%','check'),('Chiller — tag it 100%','check'),('Cooling tower — tag it 100%','check'),('AHU — tag it 100%','check')]),
]

PRE='<span class="pre"><i class="pbox"></i><i class="mo"></i></span>'

def item(num,text,ctl):
    under=None; tail=''
    if ctl=='hours8':
        under=''.join(f'<span class="hw"><em>{w}</em><i class="wk"></i></span>' for w in range(1,9))
    elif ctl=='weeks8':
        under=''.join(f'<span class="wkb"><i class="box"></i><em>{w}</em></span>' for w in range(1,9))
    elif isinstance(ctl,tuple) and ctl[0]=='labels':
        under=''.join(f'<span class="wkb lab"><i class="box"></i><em>{l}</em></span>' for l in ctl[1].split(','))
    elif isinstance(ctl,tuple) and ctl[0]=='count':
        tail='<span class="bx">'+''.join('<i class="box"></i>' for _ in range(ctl[1]))+'<i class="wk"></i></span>'
    else:
        tail='<span class="bx"><i class="box"></i><i class="wk"></i></span>'
    if under is not None:
        return f'<div class="fi">{PRE}<span class="num">{num}</span><span class="t">{esc(text)}<span class="under">{under}</span></span></div>'
    return f'<div class="fi">{PRE}<span class="num">{num}</span><span class="t">{esc(text)}</span>{tail}</div>'

def board():
    nums={}; k=0
    for ci,(name,items) in enumerate(CATS):
        for j,_ in enumerate(items):
            k+=1; nums[(ci,j)]=k
    def col(cis):
        out=['<div class="bcol">']
        for ci in cis:
            name,items=CATS[ci]
            out.append(f'<div class="fg"><div class="fgh">{ci+1} · {esc(name)}<span class="cnt">__ / {len(items)}</span></div>')
            for j,(t,c) in enumerate(items): out.append(item(nums[(ci,j)],t,c))
            out.append('</div>')
        out.append('</div>')
        return '\n'.join(out)
    return '<div class="board">'+col([0,1])+col([2,3])+col([4,5])+'</div>', k

BOARD,TOTAL=board()

CSS=open('/home/claude/v2/tracker_css.txt').read()
CSS+='''
.board{display:block;column-count:3;column-gap:14px;column-fill:auto;height:6.5in;font-size:.93rem}
.bcol{display:contents}
.fg{break-inside:auto;margin-bottom:6px}
.fi{break-inside:avoid}
.fgh{break-after:avoid}
.fi{padding:2.5px 0 2.5px 2px;line-height:1.2}
.pre{flex:0 0 auto;white-space:nowrap;font-family:'IBM Plex Mono',monospace;font-size:.6rem;color:var(--muted);margin-right:2px;margin-top:2px}
.pre b{margin:0 1px 0 3px;font-weight:700}
.pre .pbox{display:inline-block;width:16px;height:16px;border:1.6px solid var(--ink);border-radius:2px;vertical-align:middle}
.pre .mo{display:inline-block;width:18px;border-bottom:1.5px solid var(--line);height:.9em;vertical-align:bottom;margin-left:5px}
.num{flex:0 0 22px}
.box{width:13px;height:13px}
.wk{width:22px}
.key{display:flex;gap:16px;flex-wrap:wrap;font-size:.8rem;color:var(--muted);margin:0 0 6px;font-weight:600}
.key b{color:var(--ink)}
.under{white-space:normal}
.hw{margin-right:4px}
.hw .wk{width:16px}
.wkb{margin-right:3px}
.wkb.lab{margin-right:8px}
.srow{display:flex;gap:10px;align-items:flex-end;padding:5px 0;border-bottom:1px solid #e6e9ee;font-size:.92rem;font-weight:600}
.srow:last-child{border-bottom:0}
.sl{flex:0 0 60px;font-family:'IBM Plex Mono',monospace;font-weight:700}
.sc{flex:1 1 auto;white-space:nowrap}
.sc span{display:block;font-size:.72rem;color:var(--muted);font-weight:700;margin-bottom:2px}
.sc i{display:inline-block;width:34px;border-bottom:1.5px solid var(--ink);height:1em;vertical-align:bottom}
'''

def row(m,h):
    cats=''.join(f'<div>{c} <i class="ln2"></i></div>' for c in ['Routine PMs','Small MEP','Major','Quiz · tag it'])
    return f'<tr><td class="c" style="height:{h}em">W{m}<div class="hab"><div>Set-up <i class="ln2"></i></div><div>COVE <i class="ln2"></i> h</div>{cats}</div></td><td></td><td></td><td></td></tr>'
THEAD='''    <colgroup><col style="width:13%"><col style="width:42%"><col style="width:17%"><col style="width:28%"></colgroup>
    <thead><tr><th>Week · by group</th><th class="l">Review — Day 1 assess · Day 8 review · field reps with the lead</th><th class="l">Done — ticked on the board (#)</th><th class="l">Focus — next week</th></tr></thead>'''
def logtable(ws):
    return '  <table>\n'+THEAD+'\n    <tbody>\n'+'\n'.join(row(m,'15') for m in ws)+'\n    </tbody>\n  </table>\n'
SCORE_AREAS=['HVAC','Plumbing','Electrical','Life safety','BMS']
def score(label):
    cells=''.join(f'<div class="sc"><span>{a}</span><i></i> / 5</div>' for a in SCORE_AREAS)
    return f'<div class="srow"><div class="sl">{label}</div><div class="sc"><span>A · sequence</span><i></i> / 5</div><div class="sc"><span>A · components</span><i></i> / 60</div>{cells}<div class="sc"><span>C · items 1–18 H</span><i></i> / 18</div><div class="sc"><span>D · diagram</span><i></i></div></div>'
SCORES='<div class="card" style="margin-bottom:8px"><div class="hl">Scores — same questions both days · Day 14 minus Day 1 = the trend</div>'+score('Day 1')+score('Day 14')+'</div>'
LOG=('  <div class="pb"></div>\n  <div class="cont"><div class="badge">BASELINE TRACKER · PAGE 2 · SCORES · 2-WEEK LOG</div><div class="who">Engineer <i></i></div></div>\n'
     +SCORES+logtable([1,2]))
MAIL_W=f'''<b>Title:</b>   [Engineer] baseline – Day [1 / 8 / 14]
<b>When:</b>    Jie's block · Wed 10–12 Binney · Thu 10–12 UPark · engineer required · manager, director optional
<b>Focus:</b>

<b>To do:</b>

<b>Review with Jie:</b>

<b>Done:</b>
'''
MAIL_R='''<b>Mid-term (Day 8):</b>  gap list updated · report to manager
<b>Final (Day 14):</b>     board signed · scores · report to manager'''

page=f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Baseline Tracker — existing engineer — board · scores · 2-week log · Day 1 agenda</title>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>{CSS}</style>
</head>
<body>
<div class="wrap">
  <div class="badge">PORTFOLIO · TRAINING · BASELINE FOR EXISTING ENGINEERS · PAGE 1 · BOARD — ONE SHEET PER ENGINEER, 2 WEEKS</div>
  <h1>Existing Engineer Baseline Board</h1>
  <div class="idrow">
    <div class="f"><div class="lbl">Engineer</div><div class="v"></div></div>
    <div class="f"><div class="lbl">Manager</div><div class="v"></div></div>
    <div class="f"><div class="lbl">Day 1 date</div><div class="v"></div></div>
    <div class="f"><div class="lbl">Site · daily COVE target</div><div class="v"></div></div>
    <div class="f"><div class="lbl">Progress</div><div class="v prog">____ / {TOTAL}</div></div>
  </div>
  <div class="key"><span>Day 1 box: write <b>H</b> have it (passed on Day 1) · <b>S</b> seen it (one rep with the lead) · <b>N</b> need it (the gap — trained Day 2–14)</span><span>line = day due (D2–D14)</span></div>
{BOARD}
{LOG}
  <div class="pb"></div>
  <div class="cont"><div class="badge">BASELINE TRACKER · PAGE 3 · DAY 1 AGENDA · INVITE</div><div class="who">Engineer <i></i></div></div>
  <div class="two">
    <div>
      <div class="card g">
        <div class="hl">Day 1 — classroom, Wed 10–12, tick as done</div>
        <ul class="c">
          <li><i class="box"></i>Purpose — same baseline as the new hires, credit for what you already do; nothing taught before the gap is known</li>
          <li><i class="box"></i>A · Major equipment — start sequence, then circle and name the components on the photo, 35 min</li>
          <li><i class="box"></i>B · Basic knowledge check — 5 areas × 4 multiple-choice + 1 open, cold, 25 min</li>
          <li><i class="box"></i>C · Set-up + Group 2 — items 1–18 live and from the dashboard, 20 min</li>
          <li><i class="box"></i>D · One-line diagram started — one building, finished at home, photo by Day 4</li>
          <li><i class="box"></i>Scored at the table; board marked H / S / N; gap list sent as the invite same day</li>
          <li><i class="box"></i>Field pairs set — 2 engineers per topic with the lead; self-study 4 h on the training NPM</li>
        </ul>
      </div>
    </div>
    <div>
      <div class="card">
        <div class="hl">Invite = the report — Day 1 gap list · Day 8 · Day 14</div>
        <div class="mail">{MAIL_W}</div>
        <div class="mail" style="margin-top:6px">{MAIL_R}</div>
      </div>
      <div class="sigrow"><div class="sig"><div class="sigline"></div><div class="sigk">Day 1 assessed · date</div></div><div class="sig"><div class="sigline"></div><div class="sigk">Day 8 reviewed · date</div></div><div class="sig"><div class="sigline"></div><div class="sigk">Day 14 report sent · date</div></div></div>
    </div>
  </div>
</div>
</body>
</html>
'''
import os
os.makedirs(os.path.dirname(OUT),exist_ok=True)
open(OUT,'w').write(page)
print('items',TOTAL)
