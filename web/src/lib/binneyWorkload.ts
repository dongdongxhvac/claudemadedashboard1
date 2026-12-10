// Binney St — the workload and labor rules, in one place.
//
// The wall (/binney/tv, BinneyTvView) and the manager page
// (BinneyWorkloadPanel) show the same two things and must agree (user
// 2026-12-10: "apply the same rule as tv kiosk"), so the rules live here
// and both screens only draw the result:
//
//   Workload — open PMs that are overdue or due within 30 days, counted per
//   person. Cove's spelling is matched to the roster ("Ed Nardone" is
//   Edward Nardone). Engineers come first, most PMs first; the unassigned
//   pile is last; the managers' own PMs are a separate list (both screens
//   put them in the foot row beside the stale-WO count).
//
//   PMs closed · labor — every active engineer has a row, hours or not,
//   over the last 8 days. Days = the crew's scheduled days through
//   yesterday, minus company holidays and approved full-day PTO. Sorted by
//   hours per workday, least first; nobody with zero workdays is judged.
//   Under 8.5 h a day is "low" (red on both screens).
import { isClosed, addDays, localISODate } from './dashboard';
import { BMR_HOLIDAYS } from './bmrHolidays';
import { resolveName, type Crew, type NameTarget } from './binneyRounds';

/** user 2026-12-09: PMs overdue + PMs due in 30 days. */
export const WORKLOAD_AHEAD_DAYS = 30;
/** user 2026-12-09: under this many logged hours per workday is red. */
export const LOW_HOURS_PER_DAY = 8.5;
export const CREW_WINDOW_DAYS = 8;
export const BINNEY_HOLIDAY_ISOS = new Set(BMR_HOLIDAYS.map((h) => h.date));
export const UNASSIGNED = 'Unassigned';

/** Does this crew work on the given local date? 4×10 crews: Sun–Wed /
 *  Wed–Sat; no crew (or an unassigned shift) counts as Mon–Fri — a
 *  denominator needs a definite schedule. */
export function crewWorksOn(crew: Crew | undefined, d: Date): boolean {
  const dow = d.getDay();
  if (crew === 'sunday') return dow <= 3;
  if (crew === 'saturday') return dow >= 3;
  return dow >= 1 && dow <= 5;
}

export type WorkloadPerson = NameTarget & { is_manager?: boolean | null };
export type WorkloadCard = { name: string; count: number; overdue: number };
export type BinneyWorkload = {
  /** Engineers by count, then the unassigned pile. */
  cards: WorkloadCard[];
  /** The managers' own PMs. */
  managers: WorkloadCard[];
  /** Open PMs past their due date. */
  overdue: number;
  /** Open PMs due today through WORKLOAD_AHEAD_DAYS out. */
  due: number;
};

export function binneyWorkload(
  pmRows: { status: string | null; due_date: string | null; assigned_to_name: string | null }[],
  people: WorkloadPerson[],
  now: Date,
): BinneyWorkload {
  const displayByCmms = new Map<string, string>();
  for (const e of people) {
    if (e.cmms_assignee_name) displayByCmms.set(e.cmms_assignee_name, e.full_name);
    displayByCmms.set(e.full_name, e.full_name);
  }
  const todayD = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayStr = localISODate(todayD);
  const aheadStr = localISODate(addDays(todayD, WORKLOAD_AHEAD_DAYS));
  const managerNames = new Set(people.filter((e) => e.is_manager || e.role === 'manager').map((e) => e.full_name));
  // Cove's spelling is not always ours ("Ed Nardone" for Edward Nardone):
  // a name that matches nobody exactly goes through the roster resolver.
  const resolved = new Map<string, string>();
  const display = (raw: string): string => {
    if (raw === UNASSIGNED) return raw;
    const hit = displayByCmms.get(raw);
    if (hit) return hit;
    if (!resolved.has(raw)) resolved.set(raw, resolveName(raw, people)?.full_name ?? raw);
    return resolved.get(raw)!;
  };
  const byTech = new Map<string, { count: number; overdue: number }>();
  let overdue = 0, due = 0;
  for (const r of pmRows) {
    if (isClosed(r.status) || !r.due_date || r.due_date > aheadStr) continue;
    const name = display((r.assigned_to_name ?? '').trim() || UNASSIGNED);
    const acc = byTech.get(name) ?? { count: 0, overdue: 0 };
    acc.count++;
    if (r.due_date < todayStr) { overdue++; acc.overdue++; }
    else due++;
    byTech.set(name, acc);
  }
  const all = Array.from(byTech.entries())
    .map(([name, a]) => ({ name, ...a }))
    .sort((a, b) => b.count - a.count || b.overdue - a.overdue || a.name.localeCompare(b.name));
  return {
    cards: [
      ...all.filter((c) => c.name !== UNASSIGNED && !managerNames.has(c.name)),
      ...all.filter((c) => c.name === UNASSIGNED),
    ],
    managers: all.filter((c) => managerNames.has(c.name)),
    overdue,
    due,
  };
}

export type CrewRow = { name: string; pms: number; hours: number; days: number; fullDays: number };

/** Under LOW_HOURS_PER_DAY logged hours per scheduled day (PTO and holidays
 *  already out of the days). No workdays = nothing to judge. */
export function isLowHours(c: CrewRow): boolean {
  return c.days > 0 && c.hours / c.days < LOW_HOURS_PER_DAY;
}

export function binneyCrewRows(
  closes: { assigned_to_name: string | null; completed_on: string }[],
  labor: { assigned_to_name: string | null; day_et: string; hours_that_day: number | null }[],
  pto: { status: string; user_id: string; starts_on: string; ends_on: string; out_from: string | null; out_until: string | null }[],
  engineers: WorkloadPerson[],
  now: Date,
): CrewRow[] {
  const winEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const winStart = addDays(winEnd, -CREW_WINDOW_DAYS);
  // Days are counted through yesterday (today's labor is half-written).
  const cap = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const byKey = new Map<string, WorkloadPerson>();
  for (const e of engineers) {
    byKey.set(e.full_name, e);
    if (e.cmms_assignee_name) byKey.set(e.cmms_assignee_name, e);
  }
  // Approved full-day PTO dates per person (a partial day still counts as worked).
  const off = new Map<string, Set<string>>();
  for (const r of pto) {
    if (r.status !== 'approved' || r.out_from || r.out_until) continue;
    const set = off.get(r.user_id) ?? new Set<string>();
    for (const d = new Date(r.starts_on + 'T00:00:00'); localISODate(d) <= r.ends_on; d.setDate(d.getDate() + 1)) set.add(localISODate(d));
    off.set(r.user_id, set);
  }
  // Every active engineer gets a row, hours or not — a blank week is the point.
  const acc = new Map<string, { eng: WorkloadPerson; pms: number; hours: number }>();
  for (const e of engineers) acc.set(e.user_id, { eng: e, pms: 0, hours: 0 });
  for (const c of closes) {
    const e = byKey.get((c.assigned_to_name ?? '').trim());
    const d = new Date(c.completed_on);
    if (e && d >= winStart && d < winEnd) acc.get(e.user_id)!.pms++;
  }
  for (const l of labor) {
    const e = byKey.get((l.assigned_to_name ?? '').trim());
    const d = new Date(l.day_et + 'T00:00:00');
    if (e && d >= winStart && d < winEnd) acc.get(e.user_id)!.hours += l.hours_that_day ?? 0;
  }
  return Array.from(acc.values()).map(({ eng, pms, hours }) => {
    let fullDays = 0, days = 0;
    const mine = off.get(eng.user_id);
    for (const d = new Date(winStart); d < cap; d.setDate(d.getDate() + 1)) {
      if (!crewWorksOn(eng.crew, d)) continue;
      const iso = localISODate(d);
      if (BINNEY_HOLIDAY_ISOS.has(iso)) continue;
      fullDays++;
      if (!mine?.has(iso)) days++;
    }
    return { name: eng.full_name, pms, hours, days, fullDays };
  // Hours per workday, least first (user 2026-12-08); anyone with no
  // workdays in the window (off the whole stretch) goes to the bottom.
  }).sort((a, b) => {
    if ((a.days === 0) !== (b.days === 0)) return a.days === 0 ? 1 : -1;
    const ra = a.days ? a.hours / a.days : a.hours;
    const rb = b.days ? b.hours / b.days : b.hours;
    return ra - rb || a.pms - b.pms || a.name.localeCompare(b.name);
  });
}
