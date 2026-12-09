"""Day 1 · Part B — basic knowledge check. 5 areas × 4 multiple-choice + 1 open.
Cold, before any reading. Scenario questions from our buildings; wrong options are
real field mistakes. Options are the same length and form; positions shuffled by seed.
Pages: 1–2 questions (engineer), 3 key (mentor)."""
import html, random
OUT='/home/claude/v2/docs_v2/assessment_partB.html'
def esc(t): return html.escape(t, quote=False)

# (area, [(stem, correct, [wrong×3], why)], open question)
Q=[
 ('HVAC',[
  ('A lab at 300 Mass Ave is 3 °F above setpoint at 2 pm. The VAV damper is at 100 % and the box reads its maximum CFM; box discharge 55 °F, AHU discharge 55 °F. Most likely:',
   'The box is at maximum airflow — the load is above design',
   ['The AHU chilled-water valve has failed in the closed position','The reheat valve on the box is leaking hot water through','The zone temperature sensor is reading lower than the room'],
   'Cold air at full flow; nothing upstream is wrong. The space needs more air than the box can give. Sensor reading low would not drive the damper to 100 %.'),
  ('A 100 % outdoor-air AHU in January: the preheat coil valve fails closed. What shuts the unit down before the coils freeze?',
   'The freeze stat trips — fan stops, outdoor damper closes',
   ['The duct smoke detector trips — fan stops, relief damper opens','The static sensor ramps the supply fan VFD down to minimum','The economizer closes and mixes return air into the supply'],
   'Freeze stat is the only coil protection. A 100 % OA unit has no return air to mix — that option is a real mistake.'),
  ('Chilled-water ΔT across a chiller is 4 °F; design is 10 °F at this load. This means:',
   'Too much flow through the evaporator for the load',
   ['Not enough condenser water is reaching the condenser bundle','The chilled-water setpoint has been lowered by 2 °F','The cooling-tower fan is running too slow for the day'],
   'Low ΔT = high flow for the heat picked up. Check bypass, three-way valves, coils with valves stuck open. A setpoint change moves both temps, not the ΔT.'),
  ('Cooling tower: condenser-water supply 85 °F, outdoor wet bulb 75 °F. The 10 °F approach is:',
   'Normal — 7 to 10 °F is what a clean tower does',
   ['Too high — a clean tower should be under 3 °F','Too low — the fill is fouled and water bypasses it','Unknown — you need the return temperature as well'],
   'Approach = CWS − wet bulb. 7–10 is design; it rises as fill fouls or flow drops.'),
 ],'Your AHU tripped on freeze stat at 6 am. Write what you check, in order, before you reset it.'),
 ('Plumbing',[
  ('Domestic hot-water return reads 95 °F at the recirc pump; the heater supply is 125 °F. First check:',
   'The recirc pump runs and its check valve holds',
   ['The mixing valve at the heater is set too low','The cold-water makeup pressure is set too high','The heater T&P relief valve is leaking to drain'],
   'A 30 °F drop on the return loop means the loop is not moving. Pump, check valve, closed valve on the return.'),
  ('Roof drain PM: where does the overflow (secondary) drain sit relative to the primary drain?',
   'Higher — it takes water once the primary is blocked',
   ['Lower — it takes the water before the primary drain fills','Same level — the two share the flow all of the time','It is only fitted on roofs that have no primary drain'],
   'If the overflow is running, the primary is blocked — that is the finding to write down.'),
  ('Water meter read: register shows 004521; last month it showed 004380. The meter dial says ×10 CF. Usage:',
   '1,410 CF — the difference times the multiplier',
   ['141 CF — the register already includes the ×10 factor','14,100 CF — multiplier applies to both reads','1,410 gallons — the register reads in gallons'],
   '(4521 − 4380) × 10 = 1,410 CF = 14.1 CCF ≈ 10,548 gal. The multiplier is the most common read error.'),
  ('An RPZ backflow preventer drips from the relief vent all day with no flow downstream. This means:',
   'A check valve inside the RPZ is fouled or has failed',
   ['Normal — the vent drips whenever water is flowing','Normal in winter — it drips so it will not freeze','The downstream isolation valve was left closed'],
   'Continuous relief discharge with no flow = first check leaking by. It needs a test, not a bucket.'),
 ],'A lab reports a sewer smell. List three things you check first, and what you do if the smell comes back.'),
 ('Electrical',[
  ('A pump VFD faults on overcurrent the moment it starts; the shaft turns freely by hand. Before you reset it:',
   'Megger the motor and check the leads and box for a short',
   ['Raise the current limit in the drive and restart it','Put the drive in bypass and run it across the line','Reset the fault and try it three more times to be sure'],
   'Instant OC with a free shaft = short in the motor or leads. Resetting or bypass puts full current into the fault.'),
  ('Electrical meter read: display 12,345 kWh, meter label says multiplier 40. Energy used since zero:',
   '493,800 kWh — the display times the multiplier',
   ['12,345 kWh — the display is already corrected','308.6 kWh — the display divided by the multiplier','49,380 kWh — multiplier applies to the last digit'],
   'CT-metered displays are scaled. Write the multiplier on the read every time.'),
  ('Before you put a meter on a 480 V panel to check a breaker, you:',
   'Verify the meter on a live source, test, verify it again',
   ['Switch the meter to ohms and check the bus bars for continuity','Ask the controls tech to confirm the panel is dead first','Open the cover and look for discoloration before testing'],
   'Live–dead–live, with the PPE for the panel. Nobody else\'s word makes a panel dead.'),
  ('A three-phase motor hums and will not start; the breaker holds and the shaft turns freely by hand. Most likely:',
   'One phase is lost — the motor is single-phasing',
   ['The motor is undersized for the load on the shaft','The VFD carrier frequency is set too high for it','The bearings are dry and the shaft has seized tight'],
   'Hum with no rotation, breaker in, free shaft = missing phase. Check fuses, contactor, each leg. A seized shaft would not turn by hand.'),
 ],'The generator did not transfer during the monthly test. Write what you check on the ATS and on the generator, in order.'),
 ('BMS · controls',[
  ('The BMS shows a space temperature of −40 °F and the heating valve at 100 % open. What is it, and whose job?',
   'A sensor or wiring failure — hardware point, you put a meter on it',
   ['A wrong setpoint — software point, you call the controls tech','A failed valve actuator — you replace the actuator same day','The AHU is off — you check the supply fan status first of all'],
   'An impossible reading is an open or shorted sensor. Hardware point = something to put a meter on.'),
  ('Which of these can you put a meter on in the field?',
   'The AO signal to a chilled-water valve actuator, 0–10 V',
   ['The cooling setpoint for the zone on the graphic','The occupancy schedule for the air handling unit','The calculated ΔT point across the cooling coil'],
   'AI / AO / BI / BO are wired. Setpoints, schedules and calculations are software — nothing to meter.'),
  ('A hot-water valve swings fully open and fully closed every two minutes. The trend shows the sensor reading is smooth and believable. This is:',
   'The loop is hunting — tuning, call the controls tech',
   ['The sensor is loose — a bad signal, check the wiring','The valve is undersized for the coil — swap the valve','The pump is cycling on and off — check its VFD drive'],
   'Smooth reading + regular swing = tuning. Jumpy reading + irregular swing = sensor or wiring. Say which one you saw.'),
  ('A BI point for supply-fan status reads OFF while the fan is clearly running. First check:',
   'The current sensor and its setting on the motor lead',
   ['The BO start command — it never went out to the fan starter','The duct smoke detector — it has tripped the supply fan','The schedule — the fan is in unoccupied mode right now'],
   'Status is a proof, not a command. The fan runs, so the proof device is wrong. The other three would stop the fan.'),
 ],'Write the service call to the controls tech for the hunting valve above. What facts do you give them?'),
 ('Life safety',[
  ('Weekly churn test on an electric fire pump — how long does it run?',
   '10 minutes, no flow — pressures and drip logged',
   ['30 minutes, no flow — pressures and packing drip logged','2 minutes, with flow through the test header outside','60 minutes, with flow until the tank is drawn down'],
   'Electric 10 min, diesel 30 min, weekly, no flow. Flow test is annual.'),
  ('Monthly generator test, ATS test switch held in TEST: the ATS transfers to generator, then goes back to utility after a few seconds. This means:',
   'The retransfer timer is too short, or utility never read as failed',
   ['Normal — the monthly test only checks that the engine starts and runs','The generator breaker tripped on overload during the transfer to load','The block heater kept the engine too warm to carry the building load'],
   'A test transfer should hold until released. An early retransfer is a settings or wiring finding — write it up.'),
  ('A duct smoke detector on a lab exhaust trips. The smoke damper:',
   'Closes, and the fan shuts down on the interlock',
   ['Opens fully to purge the smoke out of the duct system','Stays where it is until the fire alarm panel is reset by hand','Closes only when a sprinkler head starts flowing water'],
   'Detector → damper closed + fan off. Reset at the panel after the cause is found.'),
  ('Monthly emergency-lighting test is:',
   'A 30-second push-button test — every fixture lights, logged',
   ['A 90-minute full discharge test on every single fixture','A visual check that the charging pilot light is on','Not required — the annual 90-minute test covers the month'],
   'Monthly 30 s function test; annual 90 min discharge. The pilot light alone proves nothing.'),
 ],'On a round you find the fire pump controller switched to OFF. What do you do, in order, and who do you tell?'),
]

def length_check(qs, label):
    """No gray tells: correct answer may be the longest option in at most 25 % of questions,
    and every option sits within ±15 % of the question's mean option length."""
    long_n=0; bad=[]
    for i,(stem,ok,wrong,why) in enumerate(qs,1):
        L=[len(ok)]+[len(w) for w in wrong]; m=sum(L)/4
        if len(ok)==max(L): long_n+=1
        if max(L)>m*1.15 or min(L)<m*0.85: bad.append((i,L))
    lo,hi=max(1,round(len(qs)*0.12)),round(len(qs)*0.3)
    assert lo<=long_n<=hi, f'{label}: correct answer is the longest in {long_n} of {len(qs)} (want {lo}–{hi}) — rewrite options'
    assert not bad, f'{label}: option lengths out of band: {bad}'
    print(f'{label}: length check ok — correct longest in {long_n}/{len(qs)}')
length_check([q for a,ql,o in Q for q in ql], 'Part B')
rng=random.Random(73)
LET='ABCD'
def build():
    pages=[]; key=[]; n=0; pos=[0,0,0,0]
    for ai,(area,qs,openq) in enumerate(Q):
        block=[f'<div class="area"><div class="ah">{ai+1} · {esc(area)}</div>']
        for stem,ok,wrong,why in qs:
            n+=1
            opts=[(ok,True)]+[(w,False) for w in wrong]
            rng.shuffle(opts)
            ci=[i for i,(t,c) in enumerate(opts) if c][0]; pos[ci]+=1
            key.append((n,LET[ci],why))
            block.append(f'<div class="q"><div class="stem"><b>{n}.</b> {esc(stem)}</div>'+''.join(f'<div class="opt"><i class="cb"></i><b>{LET[i]}</b> {esc(t)}</div>' for i,(t,c) in enumerate(opts))+'</div>')
        n+=1
        block.append(f'<div class="q open"><div class="stem"><b>{n}.</b> {esc(openq)}</div><div class="lines"><i></i><i></i><i></i><i></i></div></div>')
        key.append((n,'open',''))
        block.append('</div>')
        pages.append('\n'.join(block))
    return pages,key,pos

PAGES,KEY,POS=build()
CSS='''
:root{--ink:#1a1f2b;--muted:#3f4756;--line:#aeb6c2;--slate:#334155;--amber:#b45309}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Space Grotesk',sans-serif;color:var(--ink);background:#fff;font-size:10.2px;line-height:1.26;font-weight:600}
.pg{padding:10px 16px;page-break-after:always;break-after:page}
.pg:last-child{page-break-after:auto;break-after:auto}
.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:3px}
.badge{display:inline-block;font-family:'IBM Plex Mono',monospace;font-size:.66rem;font-weight:700;letter-spacing:.08em;background:var(--ink);color:#fff;padding:3px 9px;border-radius:3px}
.badge.warn{background:var(--amber)}
.who{font-size:.95em}.who i{display:inline-block;width:170px;border-bottom:1.5px solid var(--ink);height:1em;vertical-align:bottom;margin:0 10px 0 4px}.who i.s{width:90px}
h1{font-size:1.1rem;font-weight:700;line-height:1.15}
.sub{font-size:.95em;color:var(--muted);margin:2px 0 6px}
.cols{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
.area{break-inside:avoid}
.ah{font-family:'IBM Plex Mono',monospace;font-size:.7rem;font-weight:700;letter-spacing:.06em;color:#fff;background:var(--slate);padding:2px 7px;border-radius:2px;margin-bottom:4px}
.q{margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid #e6e9ee}
.stem{margin-bottom:2px}
.opt{display:flex;gap:5px;align-items:flex-start;padding:1px 0 1px 6px}
.opt b{flex:0 0 11px}
.cb{flex:0 0 11px;height:11px;border:1.4px solid var(--ink);border-radius:2px;display:inline-block;margin-top:2px}
.open .lines i{display:block;border-bottom:1.3px solid var(--ink);height:1.6em}
.foot{margin-top:4px;font-size:.92em;color:var(--muted);border-top:1.5px solid var(--ink);padding-top:3px}
.foot b{color:var(--ink)}
table{width:100%;border-collapse:collapse}
th{background:var(--ink);color:#fff;text-align:left;padding:3px 6px;font-size:.68rem}
td{border-bottom:1px solid #e6e9ee;padding:3px 6px;vertical-align:top}
td.n{font-family:'IBM Plex Mono',monospace;font-weight:700;width:34px}
td.a{font-family:'IBM Plex Mono',monospace;font-weight:700;width:44px}
.ln{display:inline-block;width:150px;border-bottom:1.4px solid var(--ink);height:1em;vertical-align:bottom}
.dbox{height:4.9in;border:1.4px solid var(--line);border-radius:4px;background-image:radial-gradient(#c9ced6 .8px,transparent .9px);background-size:14px 14px;margin-top:4px}
.kg{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media print{@page{size:landscape;margin:8mm}.badge,.ah,th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
'''
DBLOCK='''<div class="area"><div class="ah">D · One-line diagram — start here, finish at home</div>
<div class="q"><div class="stem">Building: <i class="ln"></i></div>
<div class="stem">Draw the main path, boxes and lines only. Water side on top: boilers · chillers · heat exchanger → pumps → AHU → VAV / fan-powered box → space. Exhaust and heat recovery on the bottom. One box per group of equipment (8 boilers = one box, "×8"). Name each box. Finish at home and send a photo to Jie by Day 4.</div>
<div class="dbox"></div></div></div>'''
def qpage(idx,blocks,label):
    return f'''<div class="pg">
  <div class="top"><div class="badge">DAY 1 · PART B · BASIC KNOWLEDGE CHECK · {label}</div><div class="who">Engineer <i></i> Date <i class="s"></i></div></div>
  <h1>Basic knowledge check — {label}</h1>
  <div class="sub">One answer per question. No reading first, no phone, no help — this is to find the gap, not to grade you. 25 minutes.</div>
  <div class="cols">{''.join(blocks)}</div>
  <div class="foot">Score per area: __ / 5 (4 multiple-choice + the open question, yes / no). <b>Gap</b> = 3 or less in an area. Same questions on Day 14.</div>
</div>'''
rows=''.join(f'<tr><td class="n">{n}</td><td class="a">{a}</td><td>{esc(w) if w else "Open — yes if the order is safe and the escalation is named; otherwise no, and write what was missing."}</td></tr>' for n,a,w in KEY)
half=len(KEY)//2+1
rows1=''.join(f'<tr><td class="n">{n}</td><td class="a">{a}</td><td>{esc(w) if w else "Open — yes if the steps are in a safe order and the escalation is named."}</td></tr>' for n,a,w in KEY[:half])
rows2=''.join(f'<tr><td class="n">{n}</td><td class="a">{a}</td><td>{esc(w) if w else "Open — yes if the steps are in a safe order and the escalation is named."}</td></tr>' for n,a,w in KEY[half:])
keypage=f'''<div class="pg">
  <div class="top"><div class="badge warn">DAY 1 · PART B · ANSWER KEY — MENTOR COPY · DO NOT PRINT FOR THE ENGINEER</div></div>
  <h1>Part B — key</h1>
  <div class="sub">Correct positions: A {POS[0]} · B {POS[1]} · C {POS[2]} · D {POS[3]}. Options are the same length and form on purpose — the old quiz could be passed by picking the longest. Wrong options are mistakes seen in the field; a wrong pick tells you which mistake to train on.</div>
  <div class="kg"><table><thead><tr><th>#</th><th>Ans</th><th>Why — and what a wrong answer tells you</th></tr></thead><tbody>{rows1}</tbody></table>
  <table><thead><tr><th>#</th><th>Ans</th><th>Why — and what a wrong answer tells you</th></tr></thead><tbody>{rows2}</tbody></table></div>
</div>'''
doc=f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Day 1 · Part B — basic knowledge check (5 areas)</title>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>{CSS}</style></head><body>
{qpage(0,PAGES[:3],'1 OF 2 · HVAC · PLUMBING · ELECTRICAL')}
{qpage(1,PAGES[3:]+[DBLOCK],'2 OF 2 · BMS · LIFE SAFETY · PART D')}
{keypage}
</body></html>'''
open(OUT,'w').write(doc)
print('questions',len(KEY),'positions',POS)
