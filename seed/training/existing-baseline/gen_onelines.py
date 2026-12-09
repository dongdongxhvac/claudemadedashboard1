"""HVAC one-line worked examples — 2 per site, drawn in the Part D style.
Each building: boxes on three bands (water / air / exhaust) in columns, pumps as circles, edges with colour.
Sources: 300 Mass Ave = COVE systems tree (Nov 2026) + inbox #9; 750 Main = PM12 register (May 2026);
675 West Kendall + 50 Hampshire = Binney Portfolio Equipment List. Counts flagged ×__ were not in the data."""
import html
OUT='/home/claude/v2/docs_v2/hvac_oneline_examples.html'
def esc(t): return html.escape(t, quote=False)
W=980; BAND={'w':(30,175),'a':(195,335),'x':(365,500)}; BH=66; BW=136
COL={'hot':'#b91c1c','cold':'#1d4ed8','cw':'#1a1f2b','air':'#15803d','exh':'#b45309','stm':'#7c3aed','gly':'#0f766e'}
MK={k:f'mk{k}' for k in COL}

def layout(boxes,ncol):
    """boxes: dict id -> (band, col, title, sub, pumps). returns id -> (x,y)"""
    pos={}
    slot=(W-20)/ncol
    for i,(band,col,*_) in boxes.items():
        y0,y1=BAND[band]; x=10+slot*col+(slot-BW)/2; y=y0+20
        pos[i]=(x,y)
    return pos

def draw(b):
    boxes=b['boxes']; pos=layout(boxes,b['ncol']); out=[]
    out.append(f'<svg viewBox="0 0 {W} 520" xmlns="http://www.w3.org/2000/svg" font-family="Space Grotesk, sans-serif" font-weight="700"><defs>')
    for k,c in COL.items():
        out.append(f'<marker id="{MK[k]}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{c}"/></marker>')
    out.append('</defs>')
    out.append(f'<rect x="0" y="0" width="{W}" height="185" fill="#fafafa"/><rect x="0" y="355" width="{W}" height="165" fill="#fafafa"/>')
    for band,label in (('w','WATER SIDE'),('a',b.get('airlabel','AIR SIDE')),('x',b.get('exlabel','EXHAUST'))):
        out.append(f'<text x="10" y="{BAND[band][0]-14}" font-family="IBM Plex Mono, monospace" font-size="11" fill="#334155" letter-spacing="1">{esc(label)}</text>')
    # edges first (under boxes)
    for e in b['edges']:
        a,c,colr=e[0],e[1],e[2]; style=e[3] if len(e)>3 else ''; lab=e[4] if len(e)>4 else ''
        ax,ay=pos[a]; cx,cy=pos[c]; col=COL[colr]; dash=' stroke-dasharray="6 4"' if style=='dash' else ''
        wd=3 if colr in ('hot','cold','air','exh') else 2
        if style=='path':
            out.append(f'<path d="{e[5]}" stroke="{col}" stroke-width="{wd}" fill="none" stroke-dasharray="6 4" marker-end="url(#{MK[colr]})"/>')
            if lab: out.append(f'<text x="{e[6][0]}" y="{e[6][1]}" font-size="9.5" fill="{col}">{esc(lab)}</text>')
            continue
        if boxes[a][0]==boxes[c][0]:  # same band: horizontal
            if ax<cx: x1,x2=ax+BW,cx
            else: x1,x2=ax,cx+BW
            y=ay+BH/2+(e[5] if len(e)>5 else 0)
            out.append(f'<path d="M{x1} {y} L{x2} {y}" stroke="{col}" stroke-width="{wd}" fill="none"{dash} marker-end="url(#{MK[colr]})"/>')
            if lab: out.append(f'<text x="{(x1+x2)/2}" y="{y-5}" text-anchor="middle" font-size="9.5" fill="{col}">{esc(lab)}</text>')
        else:
            down=cy>ay
            x1=ax+BW/2+(e[5] if len(e)>5 else 0); y1=ay+BH+14 if down else ay  # below pump circle
            x2=cx+BW/2+(e[6] if len(e)>6 else 0); y2=cy if down else cy+BH+14
            ym=(y1+y2)/2+(e[7] if len(e)>7 else 0)
            out.append(f'<path d="M{x1} {y1} L{x1} {ym} L{x2} {ym} L{x2} {y2}" stroke="{col}" stroke-width="{wd}" fill="none"{dash} marker-end="url(#{MK[colr]})"/>')
            if lab: out.append(f'<text x="{(x1+x2)/2 if x1!=x2 else x1+6}" y="{ym-4}" text-anchor="{"middle" if x1!=x2 else "start"}" font-size="9.5" fill="{col}">{esc(lab)}</text>')
    for i,(band,col,title,sub,pumps) in boxes.items():
        x,y=pos[i]
        out.append(f'<rect x="{x}" y="{y}" width="{BW}" height="{BH}" rx="4" stroke="#1a1f2b" stroke-width="2" fill="#fff"/>')
        out.append(f'<text x="{x+BW/2}" y="{y+26}" text-anchor="middle" font-size="14">{esc(title)}</text>')
        for k,ln in enumerate(sub.split('|')):
            out.append(f'<text x="{x+BW/2}" y="{y+43+k*13}" text-anchor="middle" font-size="10" fill="#3f4756" font-weight="600">{esc(ln)}</text>')
        if pumps:
            out.append(f'<circle cx="{x+BW/2}" cy="{y+BH+10}" r="9" stroke="#1a1f2b" stroke-width="2" fill="#fff"/><text x="{x+BW/2}" y="{y+BH+13.5}" text-anchor="middle" font-size="9">P</text><text x="{x+BW/2+13}" y="{y+BH+13.5}" font-size="9.5" fill="#3f4756" font-weight="600">{esc(pumps)}</text>')
    out.append('</svg>')
    return '\n'.join(out)

B=[]
# ---------------- 300 Mass Ave (UPark) ----------------
B.append(dict(site='UPARK',name='300 Mass Ave (COVE)',bms='Delta enteliWEB',
 src='COVE systems tree + equipment register (192 units), inbox #9',
 verify='boiler count — register tree says Boiler 1–5, inbox #9 said 8 HE; AHU / EAHU numbering 1–5; tower cell count; where PFX-2 ties in',
 ncol=5, airlabel='AIR SIDE — 100 % OUTDOOR AIR', exlabel='EXHAUST — HEAT RECOVERY',
 boxes={
  'blr':('w',0,'Boilers ×5','HE condensing · HHW|neutralizer · inline pumps','HWP ×3'),
  'ahw':('w',1,'AHW loop · PFX-1','glycol · exp tank 12–15 psi','AHWP ×2'),
  'chl':('w',2,'Chillers ×2','1,200 T + 400 T|CHW · TCHW loops','CHWP ×4 · TCHWP ×2'),
  'pfx':('w',3,'Free cool · PFX-2','500 T · winter','CWP ×4'),
  'ct':('w',4,'Cooling towers','fans ×2 · basin heater|sand filter · chem feed',''),
  'ahu':('a',1,'AHU 1–5','100 % OA · fan wall · filters|HRC → HWC → CHWC',''),
  'fpt':('a',2,'VAV / FPT','VAV ×2 · FPT ×2|UH ×10 · HV 1–3',''),
  'sp':('a',3,'Space','lab · office · retail|thermostat · pressure',''),
  'oa':('a',0,'Outdoor air','OA damper · prefilter',''),
  'eahu':('x',2,'EAHU 1–5','filters · DA iso damper|HRC — heat recovery coil',''),
  'hrs':('x',1,'Heat recovery skid','glycol · relief 75 psi|exp tank · air sep','HRP ×2'),
  'gef':('x',3,'GEF ×10 · REF ×10','iso + bypass dampers|belt drive · to roof',''),
  'atm':('x',4,'To atmosphere','roof stacks',''),
 },
 edges=[
  ('blr','ahu','hot','','HHW',-20,-15,-10),
  ('ahw','ahu','gly','dash','AHW glycol',0,10,25),
  ('chl','ahu','cold','','CHW',-20,40,0),
  ('pfx','chl','cold','dash','free cool'),
  ('ct','pfx','cw','','CW'),
  ('oa','ahu','air','','OA'),
  ('ahu','fpt','air','','SA'),
  ('fpt','sp','air',''),
  ('sp','eahu','exh','','lab exhaust',40,0,0),
  ('eahu','gef','exh',''),
  ('gef','atm','exh',''),
  ('eahu','hrs','gly','dash','HRC',0,0,0),
  ('hrs','ahu','gly','path','recovered heat — first coil','M298 385 L298 350 L205 350 L205 198 L250 198 L250 215',(60,194)),
 ],
 notes=['Water side: two plants — boilers to HHW with an AHW glycol sub-loop, chillers to CHW and TCHW with free cooling off the condenser loop.',
        'Air side: 100 % outdoor air — no return air anywhere. Reheat at the boxes comes from HHW.',
        'Exhaust: EAHU with a heat-recovery coil; the glycol skid carries it back to the AHU. Coil order = air order: HRC first, then heating, then cooling. GEFs and REFs underneath to the roof.']))

# ---------------- 750 Main St (UPark) ----------------
B.append(dict(site='UPARK',name='750 Main St',bms='Schneider EcoStruxure',
 src='COVE PM12 register, May 2026 (108 tasks)',
 verify='chiller and boiler counts (no chiller / boiler PMs in the Mar–Jun window) · whether HVAC HW is boilers or steam · free-cooling HX tag and tonnage · ERU-1/2 are glycol run-around skids',
 ncol=5, airlabel='AIR SIDE', exlabel='EXHAUST — ENERGY RECOVERY',
 boxes={
  'eru':('w',0,'ERU-1 · ERU-2','energy recovery skids|snow melt SMP-3 each','HRP ×2 each'),
  'blr':('w',1,'Boilers ×__','HVAC HW · ET-3|HWH-1/2 = DHW','HWP ×3'),
  'chl':('w',2,'Chillers ×__','CHW · ET-2','CHWP ×4'),
  'fc':('w',3,'Free cooling HX','plate & frame · winter|CW → CHW',''),
  'ct':('w',4,'CT-1 · CT-2','sand filter · chem feed','CWP ×4'),
  'oa':('a',0,'Outdoor air','OA damper · filters',''),
  'ahu':('a',1,'AHU-1 · 2A/B/C','VFD AHU-1A/1B · filters|HRC → HWC → CHWC',''),
  'fpt':('a',2,'Terminal units','VAV / FPT|UH ×20 · HV-1',''),
  'sp':('a',3,'Space','lab · office',''),
  'eahu':('x',2,'EAHU-1 · 2A/B/C','filters · HRC',''),
  'atm':('x',3,'To atmosphere','roof',''),
 },
 edges=[
  ('eru','ahu','gly','dash','recovered heat — first coil',0,-42,-22),
  ('blr','ahu','hot','','HHW',0,-10,-6),
  ('chl','ahu','cold','','CHW',0,30,8),
  ('fc','chl','cold','dash','free cool'),
  ('ct','fc','cw','','CW'),
  ('oa','ahu','air','','OA'),
  ('ahu','fpt','air','','SA'),
  ('fpt','sp','air',''),
  ('sp','eahu','exh','','exhaust',30,0,0),
  ('eahu','atm','exh',''),
  ('eahu','eru','gly','dash','HRC return',-40,-52,80),
 ],
 notes=['One AHU with three sections (2A / 2B / 2C) is still one box on this drawing — the sections matter for PMs, not for the one-line.',
        'Two energy-recovery skids (ERU-1, ERU-2): each has heat-recovery pumps and a snow-melt pump on the same skid.',
        'Free cooling: in winter the towers make chilled water through the plate HX and the chillers stay off — same idea as PFX-2 at 300 Mass Ave. Know the changeover.']))

# ---------------- 675 West Kendall (Binney) ----------------
B.append(dict(site='BINNEY',name='675 West Kendall St',bms='—',
 src='Binney Portfolio Equipment List (COVE)',
 verify='heat source — no boilers listed, HX-1 / HX-2 (TACO) read as steam-to-HW converters on district steam · PHX is the free-cooling exchanger · AHU-6 (Trane) serves what',
 ncol=5, airlabel='AIR SIDE', exlabel='EXHAUST — LAB',
 boxes={
  'stm':('w',0,'District steam','PRV station|HX-4/5/6 tempered water',''),
  'hx':('w',1,'HX-1 · HX-2','steam → HHW converters','HWP ×__'),
  'chl':('w',2,'Chillers ×3','Trane CVHF 1,060 T each|centrifugal · CHW','CHWP ×__'),
  'phx':('w',3,'PHX','plate & frame · free cooling',''),
  'ct':('w',4,'CT 1 · 2 · 3','BAC · roof','CWP ×__'),
  'oa':('a',0,'Outdoor air','MAU make-up air',''),
  'ahu':('a',1,'AHU 1–5 · AHU-6','Govern Air RSA-12|HWC · CHWC',''),
  'fpt':('a',2,'Terminal units','VAV · FCU · reheat',''),
  'sp':('a',3,'Space','lab · office · retail',''),
  'eahu':('x',2,'EAHU 1–4','Greenheck · Haakon|lab exhaust · filters',''),
  'atm':('x',3,'To atmosphere','roof stacks',''),
 },
 edges=[
  ('stm','hx','stm','','steam'),
  ('hx','ahu','hot','','HHW',0,-30,-10),
  ('chl','ahu','cold','','CHW',0,30,0),
  ('phx','chl','cold','dash','free cool'),
  ('ct','phx','cw','','CW'),
  ('oa','ahu','air','','OA'),
  ('ahu','fpt','air','','SA'),
  ('fpt','sp','air',''),
  ('sp','eahu','exh','','lab exhaust',30,0,0),
  ('eahu','atm','exh',''),
 ],
 notes=['No boilers in the building — heat comes in as steam and goes through converters. The question on the round is the PRV station and the converters, not a burner.',
        'Three 1,060-ton centrifugal chillers with three tower cells: one chiller to one cell is the normal pairing — know which is which.',
        'Life safety is off this drawing: GEN life-safety + 3 standby, nitrogen generators are a lab system.']))

# ---------------- 50 Hampshire (Binney) ----------------
B.append(dict(site='BINNEY',name='50 Hampshire St',bms='—',
 src='Binney Portfolio Equipment List (COVE)',
 verify='what CT-01 / CT-02 (Mammoth, model RTU-1 / RTU-2) serve — the Mammoth AHUs look like water-cooled DX rooftops with those towers · which loops PFX-1L / 2L sit on · "L" units = lab tenant fit-out',
 ncol=5, airlabel='AIR SIDE — BASE BUILDING', exlabel='LAB FIT-OUT (L) — SUPPLY · RECOVERY · EXHAUST',
 boxes={
  'blr':('w',0,'Boilers ×5','Aerco BMK2000|B1–B3 · B-1L · B-2L','HWP ×__'),
  'acc':('w',1,'ACWC-1L · 2L','air-cooled chillers|Trane RTAE 180 T each','CHWP ×__'),
  'pfx':('w',2,'PFX-1L · PFX-2L','plate & frame HX',''),
  'ct':('w',3,'CT-01 · CT-02','Mammoth · roof','CWP ×__'),
  'oa':('a',0,'Outdoor air','MAU-1 · MAU-2 make-up',''),
  'ahu':('a',1,'AHU-1 · AHU-2','Mammoth · base building',''),
  'sp':('a',3,'Space','office · lab · HV-1L',''),
  'ahul':('x',1,'AHU-1L · AHU-2L','Ventrol · lab supply',''),
  'eru':('x',2,'ERU-1L','Ventrol exhaust recovery',''),
  'ef':('x',3,'EF-1 · EF-2','MK Plastics lab exhaust',''),
  'atm':('x',4,'To atmosphere','roof',''),
 },
 edges=[
  ('blr','ahu','hot','','HHW',-20,-30,-10),
  ('acc','ahu','cold','','CHW',0,30,0),
  ('acc','pfx','cold','dash','free cool'),
  ('ct','ahu','cw','dash','CW — to what?',0,45,30),
  ('oa','ahu','air','','OA'),
  ('ahu','sp','air','','SA'),
  ('ahul','sp','air','','lab SA',0,-30,0),
  ('sp','ef','exh','','lab exhaust',30,0,0),
  ('ef','atm','exh',''),
  ('eru','ahul','gly','dash',''),
 ],
 notes=['Two systems on one roof: the base building (AHU-1 / 2, B1–B3) and the lab fit-out (everything with an L). Draw them as two rows if that is clearer.',
        'Air-cooled chillers — no condenser water to them. The towers serve something else; find out what before you draw the CW line.',
        'Condensing boilers ×5: five small, not one big. Count the flues on the roof.']))

CSS='''
:root{--ink:#1a1f2b;--muted:#3f4756;--line:#aeb6c2;--slate:#334155}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Space Grotesk',sans-serif;color:var(--ink);background:#fff;font-size:10.5px;line-height:1.26;font-weight:600}
.pg{padding:10px 16px;page-break-after:always;break-after:page}
.pg:last-child{page-break-after:auto;break-after:auto}
.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:3px}
.badge{display:inline-block;font-family:'IBM Plex Mono',monospace;font-size:.66rem;font-weight:700;letter-spacing:.08em;background:var(--ink);color:#fff;padding:3px 9px;border-radius:3px}
h1{font-size:1.1rem;font-weight:700;line-height:1.15}
.sub{font-size:.95em;color:var(--muted);margin:2px 0 6px}
.g{display:grid;grid-template-columns:1fr 230px;gap:12px;align-items:start}
svg{width:100%;height:auto;display:block}
.card{border:1.4px solid var(--line);border-radius:3px;padding:5px 8px;margin-bottom:8px}
.card.k{background:#f7f8fa;border-left:4px solid var(--slate)}
.hl{font-family:'IBM Plex Mono',monospace;font-size:.66rem;font-weight:700;letter-spacing:.06em;color:var(--slate);text-transform:uppercase;margin-bottom:3px}
ul{margin-left:1.1em}li{padding:1px 0}
.sw{display:inline-block;width:22px;height:0;border-top:3px solid;vertical-align:middle;margin-right:5px}
.foot{margin-top:4px;font-size:.92em;color:var(--muted);border-top:1.5px solid var(--ink);padding-top:3px}
.foot b{color:var(--ink)}
@media print{@page{size:landscape;margin:8mm}.badge,.card.k{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
'''
LEG=''.join(f'<div><span class="sw" style="border-color:{COL[k]}"></span>{t}</div>' for k,t in [('hot','heating hot water'),('cold','chilled water'),('cw','condenser water'),('stm','steam'),('gly','glycol / recovered heat'),('air','outdoor / supply air'),('exh','exhaust air')])
pages=[]
for i,b in enumerate(B):
    notes=''.join(f'<li>{esc(n)}</li>' for n in b['notes'])
    pages.append(f'''<div class="pg">
  <div class="top"><div class="badge">{b['site']} · TRAINING · HVAC ONE-LINE · WORKED EXAMPLE {i+1} OF {len(B)} · {esc(b['name']).upper()}</div></div>
  <h1>HVAC one-line — {esc(b['name'])}</h1>
  <div class="sub">Boxes and lines only. One box per group of equipment, with the count. Water side on top, air in the middle, exhaust at the bottom. BMS: {esc(b['bms'])}.</div>
  <div class="g">{draw(b)}
  <div>
    <div class="card k"><div class="hl">Read it like this</div><ul>{notes}</ul></div>
    <div class="card"><div class="hl">Legend</div>{LEG}<div><span class="sw" style="border-color:#1a1f2b;border-top-style:dashed"></span>seasonal or recovered</div></div>
  </div></div>
  <div class="foot"><b>Source:</b> {esc(b['src'])}. <b>Verify on site before using as the example:</b> {esc(b['verify'])}.</div>
</div>''')
doc=f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>HVAC one-line — worked examples — 2 per site</title>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>{CSS}</style></head><body>{''.join(pages)}</body></html>'''
open(OUT,'w').write(doc); print('pages',len(B))
