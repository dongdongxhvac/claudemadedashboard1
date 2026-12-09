"""Day 1 · Part A — major equipment: start sequence + photo circle-and-name.
One landscape page per equipment, then the answer key (mentor copy).
Photos: drop files into PHOTOS below (path or None → dashed placeholder)."""
import html, base64, os
OUT='/home/claude/v2/docs_v2/assessment_partA.html'
def esc(t): return html.escape(t, quote=False)

# equipment: (title, [(step, correct position)], permissives question, expected components, photo caption hints)
# Steps are listed in the SCRAMBLED order they print in; the number is the correct position.
EQ=[
 ('Boiler — gas-fired hot water (HE / LE)',[
   ('Enable the boiler at the BMS or local switch — burner starts pre-purge',5),
   ('Open the gas supply valve and check gas pressure at the train',4),
   ('Confirm system pressure and bleed air at the high points',1),
   ('Watch supply temperature climb and the burner modulate to setpoint',8),
   ('Ignition — pilot / spark, main flame proven on the flame safeguard',6),
   ('Open the supply and return isolation valves',2),
   ('Start the boiler pump (primary) and prove flow — flow switch made',3),
   ('Check stack temperature and the condensate drain (HE) running',7)],
  'Name three things that will stop a boiler from firing (lockout or no call).',
  ['Burner / gas train','Gas shut-off valve','Flame safeguard / control panel','Boiler pump (primary)','Flow switch','Supply · return isolation valves','Relief valve','Expansion tank · air separator','Low-water cut-off','Stack / flue','Condensate neutralizer (HE)','Supply · return temperature sensors']),
 ('Chiller — water-cooled centrifugal / screw',[
   ('Enable the chiller at the BMS — chiller runs its own pre-start checks',6),
   ('Start the chilled-water pump and prove flow',4),
   ('Check oil sump heater has been on (24 h) and oil level / pressure',1),
   ('Compressor starts at minimum load, then loads up on chilled-water return',7),
   ('Start the condenser-water pump and prove flow',3),
   ('Confirm cooling tower is available — basin level, fan on BMS call',2),
   ('Set the chilled-water setpoint and check the vane / slide position',5),
   ('Record approach, ΔT, amps and oil pressure after 15 minutes',8)],
  'Name three permissives the chiller needs before the compressor will start.',
  ['Compressor','Evaporator (cooler)','Condenser','Chilled-water pump','Condenser-water pump','Flow switches (CHW · CW)','Oil sump / oil pump','Starter / VFD','Control panel','Isolation valves','Refrigerant sight glass / relief','Purge unit (low-pressure)']),
 ('Cooling tower',[
   ('Start the tower fan on BMS call — VFD ramps to hold condenser-water setpoint',6),
   ('Check basin water level, float / makeup valve, and the strainer',1),
   ('Start the condenser-water pump and prove flow',4),
   ('Open the tower supply and return isolation valves',2),
   ('Check water distribution across the fill — no dry spots, no overflow at the basin',5),
   ('Confirm the fan motor, belt / gearbox and vibration switch are in order',3),
   ('Confirm chemical treatment feed and blowdown are running',7),
   ('Record condenser-water supply · return and the approach to wet bulb',8)],
  'Name three things that stop a tower fan from running.',
  ['Fan · motor · VFD','Gearbox / belt drive','Fill','Basin · makeup float','Strainer','Condenser-water supply · return','Spray header / nozzles','Vibration switch','Drift eliminators','Blowdown valve','Chemical feed','Basin heater (winter)']),
 ('AHU — 100 % outdoor air / mixed air',[
   ('Enable the unit at the BMS — dampers drive to start position',4),
   ('Confirm the freeze stat is reset and the coil valves are at the start position',3),
   ('Supply fan starts on the VFD and ramps; status proven (current sensor / airflow)',5),
   ('Check filters, belts and that the fan section is clear',1),
   ('Duct static reaches setpoint; discharge air controls to setpoint',8),
   ('Return / exhaust fan starts and tracks the supply',6),
   ('Confirm OA / RA / exhaust damper positions and that the unit is in the right mode',2),
   ('Outdoor and relief dampers open fully (100 % OA) or modulate (mixed air)',7)],
  'Name three things that trip an AHU off (safety or interlock).',
  ['Supply fan · motor · VFD','Return / exhaust fan','OA · RA · exhaust dampers','Pre-filter · final filter','Heating coil · valve','Cooling coil · valve','Freeze stat','Smoke detector (duct)','Static pressure sensor','Discharge air sensor','Drain pan · trap','Energy recovery (if fitted)']),
 ('Generator + fire pump — life safety tests',[
   ('Generator: check fuel level, coolant, battery charger and block heater — set the switch to AUTO',1),
   ('Generator: start the test (ATS test switch or BMS) — engine cranks and runs',2),
   ('Generator: voltage and frequency on the panel; transfer and retransfer on the ATS',3),
   ('Generator: cooldown run, then back to AUTO — log hours, fuel, any alarm',4),
   ('Fire pump: controller in AUTO, jockey pump holding system pressure, gauges read',5),
   ('Fire pump: drop the pressure at the test header / sensing line — main pump starts',6),
   ('Fire pump: run time (10 min electric · 30 min diesel), packing drip, suction · discharge',7),
   ('Fire pump: stop, confirm jockey restores pressure, controller back to AUTO — log it',8)],
  'What do you check before you leave the room after each test? Name three.',
  ['Generator engine · alternator','ATS (automatic transfer switch)','Battery · charger','Block heater','Fuel tank · day tank','Exhaust · radiator / louvers','Fire pump · driver (motor / diesel)','Fire pump controller','Jockey pump · controller','Test header / flow meter','Suction · discharge gauges','Relief / casing relief valve']),
]

PHOTOS={  # equipment index -> list of (image path or None, caption)
 0:[(None,'Photo 1 — boiler room'),(None,'Photo 2 — gas train / pump side')],
 1:[(None,'Photo 1 — chiller'),(None,'Photo 2 — pumps / piping')],
 2:[(None,'Photo 1 — tower, roof'),(None,'Photo 2 — basin / fan deck')],
 3:[(None,'Photo 1 — AHU, mechanical room'),(None,'Photo 2 — fan section / coils')],
 4:[(None,'Photo 1 — generator / ATS'),(None,'Photo 2 — fire pump room')],
}

def img(path):
    if path and os.path.exists(path):
        b=base64.b64encode(open(path,'rb').read()).decode()
        ext=os.path.splitext(path)[1].lstrip('.').lower().replace('jpg','jpeg')
        return f'<img src="data:image/{ext};base64,{b}">'
    return '<div class="ph">photo</div>'

def page(i,eq):
    title,steps,perm,comps=eq
    seq=''.join(f'<div class="stp"><i class="nb"></i><span>{esc(s)}</span></div>' for s,_ in steps)
    photos=''.join(f'<div class="pbox">{img(p)}<div class="cap">{esc(c)}</div></div>' for p,c in PHOTOS[i])
    names=''.join(f'<div class="nm"><b>{n}</b><i></i></div>' for n in range(1,13))
    return f'''<div class="pg">
  <div class="top"><div class="badge">DAY 1 · PART A · MAJOR EQUIPMENT · {i+1} OF {len(EQ)}</div><div class="who">Engineer <i></i> Date <i class="s"></i></div></div>
  <h1>{esc(title)}</h1>
  <div class="cols">
    <div>
      <div class="hl">1 · Start sequence — number the steps 1–8 in the order you would do them</div>
      <div class="seq">{seq}</div>
      <div class="hl" style="margin-top:7px">2 · {esc(perm)}</div>
      <div class="ans"><i></i><i></i><i></i></div>
    </div>
    <div>
      <div class="hl">3 · Circle and number the components on the photo, then name them — like a one-line</div>
      <div class="photos">{photos}</div>
      <div class="names">{names}</div>
    </div>
  </div>
  <div class="foot">Score: sequence __ / 8 in position &nbsp;·&nbsp; permissives __ / 3 &nbsp;·&nbsp; components named __ / __ &nbsp;·&nbsp; <b>Pass</b> = 6 / 8 · 2 / 3 · 8 named. No reading, no hints, no phone.</div>
</div>'''

def key():
    rows=[]
    for i,(title,steps,perm,comps) in enumerate(EQ):
        order=sorted(steps,key=lambda x:x[1])
        rows.append(f'''<div class="kcard"><div class="hl">{i+1} · {esc(title)}</div>
      <ol class="ko">{''.join(f'<li>{esc(s)}</li>' for s,_ in order)}</ol>
      <div class="kc"><b>Components to find:</b> {esc(' · '.join(comps))}</div></div>''')
    return f'''<div class="pg key">
  <div class="top"><div class="badge warn">DAY 1 · PART A · ANSWER KEY — MENTOR COPY · DO NOT PRINT FOR THE ENGINEER</div></div>
  <h1>Part A — key</h1>
  <div class="sub">Sequence pass = 6 of 8 steps in the right position (±0 — count exact positions). Permissives: any three true ones count. Components: the list is what the photo should show — score what is circled <i>and</i> named right; a wrong name on a right circle is 0. Sequences are general, not site-specific — a site-specific step the engineer adds in the right place counts.</div>
  <div class="kgrid">{''.join(rows)}</div>
</div>'''

CSS='''
:root{--ink:#1a1f2b;--muted:#3f4756;--line:#aeb6c2;--slate:#334155;--amber:#b45309}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Space Grotesk',sans-serif;color:var(--ink);background:#fff;font-size:11.5px;line-height:1.28;font-weight:600}
.pg{padding:10px 16px;page-break-after:always;break-after:page}
.pg:last-child{page-break-after:auto;break-after:auto}
.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:3px}
.badge{display:inline-block;font-family:'IBM Plex Mono',monospace;font-size:.68rem;font-weight:700;letter-spacing:.08em;background:var(--ink);color:#fff;padding:3px 9px;border-radius:3px}
.badge.warn{background:var(--amber)}
.who{font-size:.95em}.who i{display:inline-block;width:170px;border-bottom:1.5px solid var(--ink);height:1em;vertical-align:bottom;margin:0 10px 0 4px}.who i.s{width:90px}
h1{font-size:1.2rem;font-weight:700;line-height:1.15;margin-bottom:6px}
.hl{font-family:'IBM Plex Mono',monospace;font-size:.68rem;font-weight:700;letter-spacing:.06em;color:var(--slate);text-transform:uppercase;margin-bottom:4px}
.cols{display:grid;grid-template-columns:1fr 1.15fr;gap:16px}
.seq .stp{display:flex;gap:8px;align-items:flex-start;padding:4px 0;border-bottom:1px solid #e6e9ee;font-size:1em}
.nb{flex:0 0 26px;height:22px;border:1.6px solid var(--ink);border-radius:3px;display:inline-block}
.ans i{display:block;border-bottom:1.5px solid var(--ink);height:1.9em}
.photos{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px}
.pbox{border:1.5px solid var(--line);border-radius:4px;overflow:hidden;background:#fff}
.pbox img{display:block;width:100%;height:3.6in;object-fit:contain;background:#f3f4f6}
.ph{height:3.6in;border:2px dashed var(--line);display:flex;align-items:center;justify-content:center;color:var(--line);font-family:'IBM Plex Mono',monospace;font-size:.8rem;letter-spacing:.1em;text-transform:uppercase}
.cap{font-family:'IBM Plex Mono',monospace;font-size:.66rem;font-weight:700;padding:2px 6px;background:#f7f8fa;border-top:1px solid #e6e9ee}
.names{display:grid;grid-template-columns:repeat(3,1fr);gap:3px 12px}
.nm{display:flex;gap:5px;align-items:flex-end;font-family:'IBM Plex Mono',monospace;font-size:.72rem}
.nm i{flex:1;border-bottom:1.5px solid var(--ink);height:1.5em}
.foot{margin-top:7px;font-size:.92em;color:var(--muted);border-top:1.5px solid var(--ink);padding-top:4px}
.foot b{color:var(--ink)}
.key .sub{font-size:.95em;color:var(--muted);margin-bottom:6px}
.kgrid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.kcard{border:1.4px solid var(--line);border-radius:3px;padding:5px 7px;font-size:.9em;break-inside:avoid}
.ko{margin:0 0 4px 1.2em;line-height:1.25}
.kc{font-size:.92em;color:var(--muted)}
.kc b{color:var(--ink)}
@media print{@page{size:landscape;margin:8mm}.badge,.cap,.pbox img{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
'''
doc=f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Day 1 · Part A — major equipment: start sequence + circle and name</title>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>{CSS}</style></head><body>
{''.join(page(i,e) for i,e in enumerate(EQ))}
{key()}
</body></html>'''
open(OUT,'w').write(doc)
print('pages',len(EQ)+1)
