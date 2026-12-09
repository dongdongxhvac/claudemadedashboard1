"""Appends to bms_overview_v2.html: page 2 = BMS quiz (10 MC + 2 open), page 3 = mentor key.
Also fixes the chain-diagram layout (box text overflow) and the voltage labels (120 / 240 / 480 V)."""
import html, random, re
P='/home/claude/v2/docs_v2/bms_overview_v2.html'
def esc(t): return html.escape(t, quote=False)
Q=[
 ('The graphic shows the supply fan commanded ON, status OFF, and the fan is not running. Where is the problem?',
  'Between the controller and the fan — relay, contactor, H-O-A',
  ['In the graphic page — refresh it and read the status a second time','In the setpoint — call the controls tech and have it raised','In the sensor reading — put a meter on the duct temperature AI point'],
  'Command left the controller, proof never came back: boxes 3–4. Go look at the starter.'),
 ('Fan commanded ON, status ON, but no air at the diffusers. Most likely:',
  'Mechanical — belt, coupling, linkage, a closed damper',
  ['The BO relay has failed and needs to be replaced this shift','The schedule has the unit sitting in unoccupied mode','The current sensor is set too low on the motor lead'],
  'Status is a proof the motor is drawing current, not that air moves. From here it is hands-on, not the BMS.'),
 ('Which of these is a hardware point?',
  'Supply fan status from a current sensor — a BI',
  ['The zone cooling setpoint shown on the graphic','The occupied schedule for the air handling unit','The calculated ΔT across the cooling coil point'],
  'A wire runs from the current sensor to the controller. The other three live only in the program.'),
 ('Which of these is a software point?',
  'The discharge air temperature setpoint',
  ['The discharge air temperature sensor reading','The chilled-water valve command, 0–10 V','The flow switch on the chiller barrel'],
  'A setpoint is a number in the program. The other three are AI, AO and BI — each has a wire.'),
 ('A space temperature reads −40 °F and the heating valve is 100 % open. What is it, and whose job?',
  'AI sensor or wiring failure — hardware, you meter it',
  ['A wrong setpoint — software, you call the controls tech','A failed valve actuator — you replace it the same day','The AHU is off — you check the supply fan status'],
  'An impossible reading is an open or shorted sensor circuit. The valve is doing what a −40 °F reading tells it to.'),
 ('The controller\'s BO closes a relay. What actually switches the line voltage — 120 / 240 / 480 V — to the fan motor?',
  'The contactor or starter, or the VFD — not the controller',
  ['The controller output terminal, wired straight to the motor leads','The BMS server, over the network, through the graphic page','The H-O-A switch, as long as it has been left in AUTO'],
  'Box 3. A small signal pulls in a contactor or tells the VFD; those carry the motor current.'),
 ('Which signals belong where?',
  'Small signals at the controller — 24 V, 0–10 V DC, 4–20 mA · 120 / 240 / 480 V at the load',
  ['480 V at the controller outputs · 24 V, 0–10 V DC or 4–20 mA at the equipment side','120 V at the controller outputs and relay coils · 24 V at the equipment side, always','240 V at the controller outputs and relay coils · 240 V at the equipment side as well too'],
  'Controls side is small signals: 24 V on/off for relays, 0–10 V DC or 4–20 mA for valves and VFD speed. Power side is 120 V (small motors, heaters), 240 V, or 480 V three-phase.'),
 ('The VFD display says HAND and the fan runs at 60 Hz whatever the BMS commands. This means:',
  'Someone put it in hand — the BMS is ignored until AUTO',
  ['The controller is sending a 100 % speed command out','The static pressure sensor has failed on the high side','The VFD has an overcurrent fault that needs a reset'],
  'H-O-A in HAND cuts the controller out of the loop. Find out who and why before you switch it back.'),
 ('The tech asks "what has the chiller been doing since last night?" Which page do you open first?',
  'The trend — one point over the last 24 hours',
  ['The alarm page — the active alarms only','The graphic page — the reading right now','The schedule page — the occupied hours'],
  'A reading is a snapshot; the trend is the story. Pick the point that answers the question (CHWS temp, amps, approach).'),
 ('A hot-water valve swings fully open and closed every two minutes; the sensor trend is smooth. Who fixes it, and what do you say?',
  'Controls — "loop hunting, sensor steady", page and point name',
  ['You — replace the valve actuator, it is cycling itself to death','You — tighten the sensor wiring at the controller terminal strip','Electrical — the relay is chattering on the fan starter coil'],
  'Smooth reading + regular swing = tuning = software. Your call is first response with the facts, not a fix.'),
]
def length_check(qs, label):
    long_n=0; bad=[]
    for i,(stem,ok,wrong,why) in enumerate(qs,1):
        L=[len(ok)]+[len(w) for w in wrong]; m=sum(L)/4
        if len(ok)==max(L): long_n+=1
        if max(L)>m*1.15 or min(L)<m*0.85: bad.append((i,L))
    lo,hi=max(1,round(len(qs)*0.12)),round(len(qs)*0.3)
    assert lo<=long_n<=hi, f'{label}: correct answer is the longest in {long_n} of {len(qs)} (want {lo}–{hi}) — rewrite options'
    assert not bad, f'{label}: option lengths out of band: {bad}'
    print(f'{label}: length check ok — correct longest in {long_n}/{len(qs)}')
length_check(Q,'BMS quiz')
OPEN=['The manager calls: "AHU-2 is in alarm, what\'s going on?" Write the six things you read off the screen, in order, before you answer.',
      'Write the service call to the controls tech for the hunting hot-water valve in Q10 — the facts, nothing else.']
LET='ABCD'
def pick_seed():
    for seed in range(1,999):
        rng=random.Random(seed); pos=[0]*4; seq=[]
        for stem,ok,wrong,why in Q:
            o=[(ok,True)]+[(w,False) for w in wrong]; rng.shuffle(o); ci=[i for i,(t,c) in enumerate(o) if c][0]; pos[ci]+=1; seq.append(ci)
        if max(pos)-min(pos)<=1 and not any(seq[i]==seq[i+1]==seq[i+2] for i in range(len(seq)-2)): return seed
seed=pick_seed(); rng=random.Random(seed); key=[]; qs=[]
for n,(stem,ok,wrong,why) in enumerate(Q,1):
    o=[(ok,True)]+[(w,False) for w in wrong]; rng.shuffle(o); ci=[i for i,(t,c) in enumerate(o) if c][0]; key.append((n,LET[ci],why))
    qs.append(f'<div class="q"><div class="stem"><b>{n}.</b> {esc(stem)}</div>'+''.join(f'<div class="opt"><i class="cb"></i><b>{LET[i]}</b> {esc(t)}</div>' for i,(t,c) in enumerate(o))+'</div>')
openq=''.join(f'<div class="q open"><div class="stem"><b>{11+i}.</b> {esc(t)}</div><div class="lines"><i></i><i></i><i></i><i></i><i></i></div></div>' for i,t in enumerate(OPEN))
pos=[sum(1 for k in key if k[1]==L) for L in LET]
QUIZ=f'''<div class="pg">
  <div class="top"><div class="badge">PORTFOLIO · TRAINING · BASELINE · BMS · QUIZ · 10 + 2</div><div class="who">Engineer <i></i> Date <i class="s"></i></div></div>
  <h1>BMS — quiz</h1>
  <div class="why"><b>Rules</b>One answer per question. No reading first, no phone, no help. 20 minutes. Pass = 8 / 10 and both open answers in a safe order with the escalation named.</div>
  <div class="cols3">{''.join(qs[:4])}</div><div class="cols3" style="margin-top:4px">{''.join(qs[4:8])}</div>
  <div class="cols3" style="margin-top:4px">{''.join(qs[8:])}{openq}</div>
  <div class="foot">Score __ / 10 · open __ / 2 &nbsp;·&nbsp; Same quiz again on Day 14 — the difference is the score that counts.</div>
</div>
<div class="pg">
  <div class="top"><div class="badge warn">PORTFOLIO · TRAINING · BASELINE · BMS · QUIZ KEY — MENTOR COPY · DO NOT PRINT FOR THE ENGINEER</div></div>
  <h1>BMS quiz — key</h1>
  <div class="why"><b>Positions</b>A {pos[0]} · B {pos[1]} · C {pos[2]} · D {pos[3]} — options are the same length and form on purpose. Open 11: page · command · status · reading + setpoint · active alarm text · trend — any order that starts with the page is fine. Open 12: page, point name as it reads, "sensor steady, valve swinging every ~2 min", what was checked, nothing about the fix.</div>
  <table class="kt"><thead><tr><th>#</th><th>Ans</th><th>Why — and what a wrong answer tells you to train on</th></tr></thead><tbody>
  {''.join(f'<tr><td class="n">{n}</td><td class="a">{a}</td><td>{esc(w)}</td></tr>' for n,a,w in key)}
  </tbody></table>
</div>'''
s=open(P).read()
if '<div class="pg">' not in s:
    # wrap the existing body into a page
    s=s.replace('<body>\n','<body>\n<div class="pg">\n',1).replace('</body>','</div>\n'+QUIZ+'\n</body>',1)
else:
    s=re.sub(r'<div class="pg">\n  <div class="top"><div class="badge">PORTFOLIO · TRAINING · BASELINE · BMS · QUIZ.*?</body>', QUIZ+'\n</body>', s, flags=re.S)
# css for pages + quiz
if '.cols3{' not in s:
    s=s.replace('</style>','''.pg{page-break-after:always;break-after:page}.pg:last-child{page-break-after:auto;break-after:auto}
.top{display:flex;justify-content:space-between;align-items:center}
.who{font-size:.95em}.who i{display:inline-block;width:150px;border-bottom:1.5px solid var(--ink);height:1em;vertical-align:bottom;margin:0 10px 0 4px}.who i.s{width:80px}
.badge.warn{background:#b45309}
.cols3{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:10px}
.q{padding-bottom:3px;border-bottom:1px solid #e6e9ee;font-size:.98em}
.stem{margin-bottom:2px}
.opt{display:flex;gap:5px;align-items:flex-start;padding:1px 0 1px 6px}.opt b{flex:0 0 11px}
.cb{flex:0 0 11px;height:11px;border:1.4px solid var(--ink);border-radius:2px;display:inline-block;margin-top:2px}
.open .lines i{display:block;border-bottom:1.3px solid var(--ink);height:1.5em}
.kt{width:100%;border-collapse:collapse}.kt th{background:var(--ink);color:#fff;text-align:left;padding:3px 6px;font-size:.68rem}.kt td{border-bottom:1px solid #e6e9ee;padding:3px 6px;vertical-align:top}.kt td.n,.kt td.a{font-family:'IBM Plex Mono',monospace;font-weight:700;width:40px}
</style>''')
# ---- layout fixes on the chain diagram ----
# chain diagram is hand-laid in the HTML now (user 2026-12-09: no label overlaps, inputs under the controller)
open(P,'w').write(s); print('seed',seed,'positions',pos)
