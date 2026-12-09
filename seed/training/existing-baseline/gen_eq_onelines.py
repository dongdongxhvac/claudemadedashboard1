"""Equipment one-lines — one page per major equipment, boxes and lines in flow order.
Same style as the building one-lines; bands are per equipment (air / water / gas / refrigerant ...).
These are generic (what every unit of this type has); the engineer draws THEIR unit with tags on Day 1."""
import html
OUT='/home/claude/v2/docs_v2/equipment_onelines.html'
def esc(t): return html.escape(t, quote=False)
W=980; BH=62; BW=128
COL={'hot':'#b91c1c','cold':'#1d4ed8','cw':'#1a1f2b','air':'#15803d','exh':'#b45309','stm':'#7c3aed','gly':'#0f766e','gas':'#ca8a04','ref':'#be185d','elec':'#4b5563','fuel':'#92400e','ctl':'#6b7280'}
MK={k:f'mk{k}' for k in COL}

def draw(b):
    bands={k:(y0,y1) for k,_,y0,y1 in b['bands']}
    boxes=b['boxes']; ncol=b['ncol']; slot=(W-20)/ncol
    pos={i:(10+slot*c+(slot-BW)/2, bands[bd][0]+18) for i,(bd,c,*_) in boxes.items()}
    out=[f'<svg viewBox="0 0 {W} {b["h"]}" xmlns="http://www.w3.org/2000/svg" font-family="Space Grotesk, sans-serif" font-weight="700"><defs>']
    for k,c in COL.items():
        out.append(f'<marker id="{MK[k]}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{c}"/></marker>')
    out.append('</defs>')
    for n,(k,label,y0,y1) in enumerate(b['bands']):
        if n%2==0: out.append(f'<rect x="0" y="{y0-16}" width="{W}" height="{y1-y0+16}" fill="#fafafa"/>')
        out.append(f'<text x="10" y="{y0-3}" font-family="IBM Plex Mono, monospace" font-size="11" fill="#334155" letter-spacing="1">{esc(label)}</text>')
    for e in b['edges']:
        a,c,colr=e[0],e[1],e[2]; style=e[3] if len(e)>3 else ''; lab=e[4] if len(e)>4 else ''
        col=COL[colr]; dash=' stroke-dasharray="6 4"' if style in('dash',) else ''; wd=3 if colr in ('hot','cold','air','exh','ref','gas') else 2
        if style=='path':
            out.append(f'<path d="{e[5]}" stroke="{col}" stroke-width="{wd}" fill="none"{" stroke-dasharray=\"6 4\"" if e[6] else ""} marker-end="url(#{MK[colr]})"/>')
            if lab: out.append(f'<text x="{e[7][0]}" y="{e[7][1]}" font-size="9.5" fill="{col}">{esc(lab)}</text>');
            continue
        ax,ay=pos[a]; cx,cy=pos[c]
        if boxes[a][0]==boxes[c][0]:
            x1,x2=(ax+BW,cx) if ax<cx else (ax,cx+BW); y=ay+BH/2+(e[5] if len(e)>5 else 0)
            out.append(f'<path d="M{x1} {y} L{x2} {y}" stroke="{col}" stroke-width="{wd}" fill="none"{dash} marker-end="url(#{MK[colr]})"/>')
            if lab: out.append(f'<text x="{(x1+x2)/2}" y="{y-5}" text-anchor="middle" font-size="9.5" fill="{col}">{esc(lab)}</text>')
        else:
            down=cy>ay; x1=ax+BW/2+(e[5] if len(e)>5 else 0); x2=cx+BW/2+(e[6] if len(e)>6 else 0)
            y1=ay+BH if down else ay; y2=cy if down else cy+BH; ym=(y1+y2)/2+(e[7] if len(e)>7 else 0)
            out.append(f'<path d="M{x1} {y1} L{x1} {ym} L{x2} {ym} L{x2} {y2}" stroke="{col}" stroke-width="{wd}" fill="none"{dash} marker-end="url(#{MK[colr]})"/>')
            if lab: out.append(f'<text x="{(x1+x2)/2 if x1!=x2 else x1+6}" y="{ym-4}" text-anchor="{"middle" if x1!=x2 else "start"}" font-size="9.5" fill="{col}">{esc(lab)}</text>')
    for i,(bd,c,title,sub) in boxes.items():
        x,y=pos[i]
        out.append(f'<rect x="{x}" y="{y}" width="{BW}" height="{BH}" rx="4" stroke="#1a1f2b" stroke-width="2" fill="#fff"/>')
        out.append(f'<text x="{x+BW/2}" y="{y+24}" text-anchor="middle" font-size="13">{esc(title)}</text>')
        for k,ln in enumerate(sub.split('|')):
            out.append(f'<text x="{x+BW/2}" y="{y+40+k*12}" text-anchor="middle" font-size="9.5" fill="#3f4756" font-weight="600">{esc(ln)}</text>')
    out.append('</svg>'); return '\n'.join(out)

E=[]
# ---------------- AHU ----------------
E.append(dict(name='AHU — 100 % outdoor air',tag='AHU',h=430,ncol=6,
 bands=[('a','AIR — IN THE ORDER THE AIR SEES IT',40,120),('w','WATER / GLYCOL — WHAT FEEDS EACH COIL',175,255),('c','CONTROLS · SAFETIES — WHAT STOPS IT',300,380)],
 boxes={
  'oa':('a',0,'OA damper','actuator · end switch'),
  'pf':('a',1,'Pre-filter','MERV 8 · ΔP gauge'),
  'hrc':('a',2,'HRC','heat recovery coil'),
  'hwc':('a',3,'HWC','heating coil'),
  'chwc':('a',4,'CHWC','cooling coil · drain pan'),
  'sf':('a',5,'Supply fan','fan wall · VFD · SA'),
  'hrs':('w',2,'HR skid','glycol pumps'),
  'hhw':('w',3,'HHW','valve · 3-way or 2-way'),
  'chw':('w',4,'CHW','valve · 2-way'),
  'fz':('c',0,'Freeze stat','fan off · OA closed'),
  'sp':('c',1,'Static sensor','sets VFD speed'),
  'sd':('c',5,'Duct smoke det.','fan off'),
 },
 edges=[('oa','pf','air',''),('pf','hrc','air',''),('hrc','hwc','air',''),('hwc','chwc','air',''),('chwc','sf','air',''),
        ('hrs','hrc','gly','dash','glycol'),('hhw','hwc','hot','','HHW'),('chw','chwc','cold','','CHW'),
        ('fz','sf','ctl','dash','trip',0,-30,-84),('sp','sf','ctl','dash','',0,-10,-56),('sd','sf','ctl','dash','trip',0,30,-60)],
 notes=['Air order: damper → pre-filter → heat recovery → heating → cooling → fan. Heat recovery is first so the heating coil sees pre-warmed air.',
        'Every coil has one valve and one supply — find the valve, find the pipe, and the DAT sensor that moves it.',
        'Four things stop the fan: freeze stat, duct smoke detector, high static, VFD fault. Know where each one is.'],
 find=['OA damper + actuator','pre-filter ΔP gauge','HRC supply · return','HWC valve + actuator','CHWC valve + actuator','drain pan · trap','freeze stat (capillary across the coil)','duct smoke detector','static pressure tube','supply fan VFD','DAT sensor','disconnect']))

# ---------------- Boiler ----------------
E.append(dict(name='Boiler — gas-fired hot water (HE condensing)',tag='BLR',h=430,ncol=6,
 bands=[('g','GAS → FLAME → FLUE',40,120),('w','WATER — RETURN IN, SUPPLY OUT',175,255),('c','SAFETIES — WHAT LOCKS IT OUT',300,380)],
 boxes={
  'gv':('g',0,'Gas shut-off','manual valve · gas train'),
  'gt':('g',1,'Gas train','regulator · 2 safety valves'),
  'bl':('g',2,'Blower','pre-purge · air switch'),
  'bn':('g',3,'Burner','spark / pilot · flame rod'),
  'hx':('g',4,'Heat exchanger','fire side · water side'),
  'fl':('g',5,'Flue','stack temp · condensate'),
  'ret':('w',1,'Return','RWT sensor · strainer'),
  'pmp':('w',2,'Boiler pump','primary · flow switch'),
  'hxw':('w',4,'HX (water side)','SWT sensor'),
  'sup':('w',5,'Supply','relief valve · to system'),
  'fsg':('c',3,'Flame safeguard','lockout · reset'),
  'lwco':('c',2,'Low-water cut-off','probe · test'),
  'hl':('c',4,'High limit','manual reset'),
  'pr':('c',0,'Pressure','gauge · exp tank · fill PRV'),
  'neut':('w',3,'Condensate','neutralizer · drain'),
 },
 edges=[('gv','gt','gas',''),('gt','bl','gas',''),('bl','bn','gas',''),('bn','hx','gas','','fire'),('hx','fl','exh','','flue'),
        ('ret','pmp','hot',''),('pmp','hxw','hot','','',-12),('hxw','sup','hot','','SWT'),
        ('fsg','bn','ctl','dash','proves flame',0,0,-45),('lwco','pmp','ctl','dash','',0,30,0),('hl','hxw','ctl','dash','trip'),('fl','neut','gly','dash','condensate',0,0,0)],
 notes=['Two paths cross at the heat exchanger: gas becomes flame on one side, water picks the heat up on the other. Everything else is a safety on one of the two paths.',
        'No flow, no fire: the pump proves flow (flow switch) before the flame safeguard allows ignition.',
        'HE = condensing: the flue is cool and wet, the condensate is acid — find the neutralizer and the drain.'],
 find=['manual gas shut-off','gas train safety valves','air proving switch','flame rod / UV scanner','flame safeguard panel + reset','boiler pump + flow switch','LWCO probe','high limit (manual reset)','relief valve + discharge pipe','SWT / RWT sensors','stack temp sensor','condensate neutralizer','expansion tank · fill PRV']))

# ---------------- Chiller ----------------
E.append(dict(name='Chiller — water-cooled centrifugal',tag='CHLR',h=430,ncol=6,
 bands=[('r','REFRIGERANT — THE LOOP INSIDE',40,120),('w','WATER — TWO LOOPS THROUGH IT',175,255),('c','PERMISSIVES · SAFETIES',300,380)],
 boxes={
  'ev':('r',1,'Evaporator','cooler · refrigerant boils'),
  'cp':('r',2,'Compressor','motor · vanes / VFD'),
  'cd':('r',4,'Condenser','refrigerant condenses'),
  'ex':('r',5,'Expansion','orifice / valve · economizer'),
  'oil':('r',3,'Oil system','sump heater · oil pump'),
  'chwi':('w',0,'CHW return','from building · flow switch'),
  'chwo':('w',1,'CHW supply','to building · setpoint'),
  'cwi':('w',4,'CW in','from tower · flow switch'),
  'cwo':('w',5,'CW out','to tower'),
  'pg':('r',0,'Purge','low-pressure units'),
  'pn':('c',0,'Control panel','enable · alarms'),
  'oh':('c',1,'Oil heater 24 h','on before start'),
  'fs':('c',2,'Flow switches','CHW + CW proven'),
  'st':('c',3,'Starter / VFD','amps · motor temp'),
  'lp':('c',4,'Pressure safeties','low evap · high cond'),
 },
 edges=[('ev','cp','ref',''),('cp','cd','ref','path','discharge','M410 58 L410 24 L730 24 L730 58',False,(555,20)),('cd','ex','ref',''),('ex','ev','ref','path','liquid','M890 120 L890 150 L250 150 L250 120',False,(555,146)),
        ('chwi','chwo','cold','','evap'),('cwi','cwo','cw','','cond'),
        ('fs','ev','ctl','dash','permissive',0,30,-80),('st','cp','ctl','dash','',0,30,-70)],
 notes=['One refrigerant loop: evaporator → compressor → condenser → expansion → back. Chilled water goes through the evaporator, condenser water through the condenser — they never mix.',
        'Nothing starts without both flows proven and the oil heater on. That is the permissive list from Part A.',
        'Approach = water leaving temp − refrigerant temp on each side. High approach = dirty tubes.'],
 find=['evaporator · condenser (which shell is which)','compressor motor terminal box','starter / VFD','oil sump · heater · pump','purge unit','CHW in · out + flow switch','CW in · out + flow switch','relief valves + vent line','sight glass','control panel','isolation valves ×4','refrigerant monitor in the room']))

# ---------------- Cooling tower ----------------
E.append(dict(name='Cooling tower — induced draft',tag='CT',h=430,ncol=6,
 bands=[('w','WATER — HOT IN THE TOP, COLD OUT THE BOTTOM',40,120),('c','MAKE-UP · TREATMENT · SAFETIES — ALL AT THE BASIN',175,255),('a','AIR — FAN PULLS IT THROUGH THE FILL',300,380)],
 boxes={
  'cwr':('w',0,'CW return','hot, from chiller'),
  'sh':('w',1,'Spray header','nozzles · distribution'),
  'fill':('w',2,'Fill','water meets air'),
  'bas':('w',3,'Basin','level · float · strainer'),
  'cws':('w',4,'CW supply','cold, to chiller'),
  'cwp':('w',5,'CWP','pump · VFD'),
  'lv':('a',1,'Inlet louvers','air in'),
  'de':('a',2,'Drift eliminators','water stays, air leaves'),
  'fan':('a',3,'Fan','motor · drive · VFD'),
  'mu':('c',3,'Make-up','float valve · meter'),
  'bd':('c',4,'Blowdown','conductivity · valve'),
  'ch':('c',2,'Chem feed','biocide · inhibitor'),
  'vs':('c',5,'Vibration switch','fan trip'),
  'bh':('c',0,'Basin heater','winter · low level cut-out'),
  'sf':('c',1,'Sand filter','side stream'),
 },
 edges=[('cwr','sh','cw',''),('sh','fill','cw',''),('fill','bas','cw',''),('bas','cws','cw',''),('cws','cwp','cw',''),
        ('lv','de','air','','air'),('de','fan','air',''),
        ('mu','bas','ctl','dash','make-up'),('bd','bas','ctl','dash','',0,30,0),('ch','bas','ctl','dash','',0,-30,0),('vs','fan','ctl','dash','trip',0,30,0),('bh','bas','ctl','dash','',0,-45,0),('sf','bas','ctl','dash','',0,-15,-12)],
 notes=['Water falls, air rises: hot water in at the spray header, over the fill, into the basin; the fan pulls air up through the same fill. Evaporation does the cooling.',
        'The basin is where everything meets — level, make-up, blowdown, chemistry, strainer, heater. Most tower problems show up there first.',
        'Approach = CW supply − wet bulb. 7–10 °F clean; it climbs as fill fouls or air is short.'],
 find=['spray header · nozzles','fill','drift eliminators','fan · motor · drive','vibration switch','basin float + make-up valve','strainer','blowdown valve','conductivity probe','chem feed pumps','basin heater','isolation valves · equalizer','sand filter']))

# ---------------- Generator + ATS ----------------
E.append(dict(name='Generator + ATS — standby power',tag='GEN',h=430,ncol=6,
 bands=[('f','FUEL → ENGINE → POWER',40,120),('e','POWER PATH — UTILITY OR GENERATOR, NEVER BOTH',175,255),('c','WHAT THE WEEKLY / MONTHLY LOOKS AT',300,380)],
 boxes={
  'tk':('f',0,'Fuel tank','day tank · duplex pumps'),
  'en':('f',1,'Engine','diesel · block heater'),
  'al':('f',2,'Alternator','voltage · frequency'),
  'gb':('f',3,'Gen breaker','main output'),
  'ex':('f',4,'Exhaust','muffler · louvers'),
  'ut':('e',0,'Utility','normal source'),
  'ats':('e',2,'ATS','transfers · retransfers'),
  'ld':('e',4,'Emergency loads','life safety · standby'),
  'bat':('c',1,'Battery · charger','cranking'),
  'cool':('c',2,'Coolant · oil','levels · leaks'),
  'ctl':('c',3,'Controller','AUTO · alarms · hours'),
  'fl':('c',0,'Fuel level','remote monitor'),
  'lv':('c',4,'Louvers','open on run'),
 },
 edges=[('tk','en','fuel','','fuel'),('en','al','elec','','shaft'),('al','gb','elec',''),('en','ex','exh','path','exhaust','M250 58 L250 30 L730 30 L730 58',False,(480,26)),
        ('ut','ats','elec','','normal'),('gb','ats','elec','','emergency',0,20,0),('ats','ld','elec','','one source'),
        ('bat','en','ctl','dash','',0,0,0),('cool','en','ctl','dash','',0,20,-20),('ctl','ats','ctl','dash','start signal'),('lv','ex','ctl','dash','',0,0,0)],
 notes=['Fuel in, power out, one path through the ATS. The ATS sees utility fail, tells the controller to start, waits for voltage and frequency, then transfers. Retransfer is the half people forget to check.',
        'Monthly test = the whole chain under load, not just the engine running. Note the transfer time and the retransfer.',
        'Controller must go back to AUTO. A generator in OFF after a test is the most common finding on a round.'],
 find=['fuel tank · day tank · transfer pumps','block heater','battery + charger','controller (AUTO / OFF / MANUAL)','generator breaker','ATS — normal · emergency · load lugs','ATS test switch','exhaust · louvers','coolant · oil fill','E-stop','fuel level gauge / remote','run-hour meter']))

# ---------------- Fire pump ----------------
E.append(dict(name='Fire pump — electric or diesel',tag='FP',h=430,ncol=6,
 bands=[('w','WATER — SUCTION → PUMP → SYSTEM',40,120),('c','CONTROL — WHAT STARTS IT, WHAT HOLDS PRESSURE',175,255),('t','WEEKLY CHURN TEST — WHAT YOU RECORD',300,380)],
 boxes={
  'sup':('w',0,'City / tank','supply'),
  'suc':('w',1,'Suction','OS&Y valve · gauge'),
  'fp':('w',2,'Fire pump','driver · packing'),
  'dis':('w',3,'Discharge','check valve · gauge'),
  'rel':('w',4,'Relief / test','casing relief · test header'),
  'sys':('w',5,'Sprinkler riser','wet · dry · alarm valve'),
  'jp':('c',1,'Jockey pump','holds pressure'),
  'jc':('c',2,'Jockey controller','start / stop setpoints'),
  'fc':('c',3,'FP controller','AUTO · pressure switch'),
  'sl':('c',4,'Sensing line','to controllers'),
  'pw':('c',0,'Power / fuel','normal + emergency'),
  't1':('t',1,'Suction psi','before · during'),
  't2':('t',2,'Discharge psi','before · during'),
  't3':('t',3,'Run time','10 min electric · 30 diesel'),
  't4':('t',4,'Packing drip','steady drip = ok'),
  't5':('t',5,'Back to AUTO','log · sign'),
 },
 edges=[('sup','suc','cw',''),('suc','fp','cw',''),('fp','dis','cw',''),('dis','rel','cw',''),('rel','sys','cw',''),
        ('jc','jp','ctl','dash',''),('sl','fc','ctl','dash',''),('fc','fp','ctl','dash','start',0,0,0),('pw','fp','elec','dash','',0,-40,20),
        ('t1','t2','ctl',''),('t2','t3','ctl',''),('t3','t4','ctl',''),('t4','t5','ctl','')],
 notes=['Water path is short: suction → pump → discharge → riser. Everything else is about starting it and proving it.',
        'The jockey holds pressure every day; the fire pump only starts when pressure drops below the jockey can hold — that is what the churn test fakes.',
        'Controller back to AUTO, every time. OFF on a round is a life-safety finding — call it in.'],
 find=['OS&Y suction valve','suction · discharge gauges','pump + driver · coupling guard','packing gland','casing relief valve','main relief (diesel)','test header / flow meter','jockey pump + controller','fire pump controller · AUTO light','sensing line + drain','alarm valve · water-flow switch','diesel tank · batteries (diesel)']))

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
.g{display:grid;grid-template-columns:1fr 240px;gap:12px;align-items:start}
svg{width:100%;height:auto;display:block}
.card{border:1.4px solid var(--line);border-radius:3px;padding:5px 8px;margin-bottom:8px}
.card.k{background:#f7f8fa;border-left:4px solid var(--slate)}
.hl{font-family:'IBM Plex Mono',monospace;font-size:.66rem;font-weight:700;letter-spacing:.06em;color:var(--slate);text-transform:uppercase;margin-bottom:3px}
ul{margin-left:1.1em}li{padding:1px 0}
.find{columns:2;column-gap:10px;font-size:.92em}
.find div{break-inside:avoid;padding:1px 0}
.find i{display:inline-block;width:10px;height:10px;border:1.4px solid var(--ink);border-radius:2px;vertical-align:middle;margin-right:4px}
.foot{margin-top:4px;font-size:.92em;color:var(--muted);border-top:1.5px solid var(--ink);padding-top:3px}
.foot b{color:var(--ink)}
@media print{@page{size:landscape;margin:8mm}.badge,.card.k{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
'''
pages=[]
for i,b in enumerate(E):
    notes=''.join(f'<li>{esc(n)}</li>' for n in b['notes'])
    find=''.join(f'<div><i></i>{esc(f)}</div>' for f in b['find'])
    pages.append(f'''<div class="pg">
  <div class="top"><div class="badge">PORTFOLIO · TRAINING · EQUIPMENT ONE-LINE · {i+1} OF {len(E)} · {esc(b['name']).upper()}</div></div>
  <h1>{esc(b['name'])} — the one-line</h1>
  <div class="sub">Generic — every unit of this type has these parts in this order. On Day 1 you draw <b>your</b> unit the same way with its tags; on the tag-it walk you find each box on the real machine.</div>
  <div class="g">{draw(b)}
  <div>
    <div class="card k"><div class="hl">Read it like this</div><ul>{notes}</ul></div>
    <div class="card"><div class="hl">Find it on your unit — {len(b['find'])}</div><div class="find">{find}</div></div>
  </div></div>
  <div class="foot"><b>Pairs with:</b> Day 1 · Part A page for this equipment (start sequence + photo) and the tag-it list. Draw what is there — a part on this page your unit does not have is a note, not a box.</div>
</div>''')
doc=f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Equipment one-lines — AHU · boiler · chiller · cooling tower · generator · fire pump</title>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>{CSS}</style></head><body>{''.join(pages)}</body></html>'''
open(OUT,'w').write(doc); print('pages',len(E))
