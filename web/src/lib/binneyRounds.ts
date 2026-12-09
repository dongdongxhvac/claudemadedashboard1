// Binney St clusters · rounds rotation · weekend plans — pure types + helpers.
// Data lives in site_reference (jsonb docs) and weekend_plans (0154); this
// file is the shape contract + the week-A/B math + the name resolver used to
// put a cluster badge next to the first names the managers write on their
// sheets ("Herb", "Rick", "Harry", "Mike", "Bob"…).
import { addDays } from './dashboard';

export type Cluster = 'east' | 'west';
export type GroupCode = 'E1' | 'E2' | 'EBMS' | 'W1' | 'W2' | 'WBMS';
export type WeekLetter = 'A' | 'B';
export type Crew = 'saturday' | 'sunday' | null;
export type DayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export const DAY_KEYS: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DAY_LABELS: Record<DayKey, string> = {
  sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday',
};
export const GROUP_CODES: GroupCode[] = ['E1', 'E2', 'EBMS', 'W1', 'W2', 'WBMS'];

export const CLUSTER_LABEL: Record<Cluster, string> = { east: 'East', west: 'West' };

/** Badge / header tints per cluster (light theme; matches FocusBoardBanner's palette). */
export const CLUSTER_STYLE: Record<Cluster, { letter: string; bg: string; fg: string; border: string }> = {
  east: { letter: 'E', bg: '#dbeafe', fg: '#1e40af', border: '#bfdbfe' },
  west: { letter: 'W', bg: '#fef3c7', fg: '#92400e', border: '#fde68a' },
};

/** Role inside the cluster (0155): walks rounds, floats (PMs, fills a round
 *  in a gap), or BMS. Drives the badge suffix and the profile picker. */
export type ClusterRole = 'round' | 'floater' | 'bms';
export const CLUSTER_ROLES: ClusterRole[] = ['round', 'floater', 'bms'];
const ROLE_WORD: Record<ClusterRole, string> = { round: '', floater: 'Floater', bms: 'BMS' };
const ROLE_SUFFIX: Record<ClusterRole, string> = { round: '', floater: 'F', bms: 'B' };

/** "East", "East Floater", "West BMS". */
export function clusterRoleLabel(cluster: Cluster, role: ClusterRole | null | undefined): string {
  const w = ROLE_WORD[role ?? 'round'];
  return w ? `${CLUSTER_LABEL[cluster]} ${w}` : CLUSTER_LABEL[cluster];
}

/** "E", "EF", "EB", "W", "WF", "WB". */
export function clusterBadgeLetters(cluster: Cluster, role: ClusterRole | null | undefined): string {
  return CLUSTER_STYLE[cluster].letter + ROLE_SUFFIX[role ?? 'round'];
}

/** Form control border/background used across the Binney ops section. */
export const inputStyle = { borderColor: 'var(--color-border)', background: 'var(--color-card)' } as const;

export type RoundsRotation = {
  anchor_sunday: string;                               // a Sunday whose week is anchor_week
  anchor_week: WeekLetter;
  wednesday_rule: Record<WeekLetter, 'saturday' | 'sunday'>; // which crew walks the Wednesday round
  groups: { code: GroupCode; label: string; cluster: Cluster }[];
  weeks: Record<WeekLetter, Record<DayKey, Record<GroupCode, string>>>;
  /** Legacy single shadow row (applies to both weeks when trainees_by_week is absent). */
  trainees?: Partial<Record<GroupCode, string>>;
  /** Shadow row per week (user 2026-10-29: Week B gets its own slots). */
  trainees_by_week?: Record<WeekLetter, Partial<Record<GroupCode, string>>>;
  group_stats?: Partial<Record<GroupCode, { points: number; hours: number }>>;
  cluster_stats?: Partial<Record<Cluster, { points: number; hours: number }>>;
  roles?: { role: string; duty: string }[];
  weekend_staffing?: Record<'saturday' | 'sunday', { floaters: number; leads: number }>;
  note?: string;
};

export type PmPlanGroup = {
  key: string;
  label: string;
  manager: string | null;
  saturday: string[];
  sunday: string[];
  pm_hours: number;      // PM hours per engineer per month
  month_hours: number;   // group total per month (= pm_hours × headcount)
};
export type PmPlan = {
  groups: PmPlanGroup[];
  totals: { month_hours: number; days_per_week: number; weeks: number; hours_per_day: number; hours_per_month: number };
};

export type PlanLevel = 'info' | 'alert' | 'warning';
export type PlanItem = { text: string; level?: PlanLevel };
export type WeekendRounds = Partial<Record<'saturday' | 'sunday', Partial<Record<GroupCode, string>>>>;
export type WeekendPlan = {
  id: string;
  site_code: string;
  weekend_start: string;         // the Saturday, YYYY-MM-DD
  manager_on_call: string | null;
  notes: PlanItem[];
  rounds: WeekendRounds;
  saturday_items: PlanItem[];
  sunday_items: PlanItem[];
  reminders: PlanItem[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** The shadow (trainee) row for a week — per-week when set, else the legacy shared row. */
export function traineesFor(rot: RoundsRotation, w: WeekLetter): Partial<Record<GroupCode, string>> {
  return rot.trainees_by_week?.[w] ?? rot.trainees ?? {};
}

/** First name when no one else on the roster shares it, else "First L.",
 *  else "First Las." — so Justin McCarthy / Justin McGaffigan read
 *  "Justin McC." / "Justin McG." in a tight grid. */
export function uniqueShortName(full: string, roster: string[]): string {
  const parts = full.trim().split(/\s+/);
  const first = parts[0];
  const last = parts[parts.length - 1] ?? '';
  const firstOf = (n: string) => n.trim().split(/\s+/)[0].toLowerCase();
  const lastOf = (n: string) => { const ps = n.trim().split(/\s+/); return (ps[ps.length - 1] ?? '').toLowerCase(); };
  const sameFirst = roster.filter((n) => firstOf(n) === first.toLowerCase());
  if (sameFirst.length <= 1 || parts.length === 1) return first;
  const sameInitial = sameFirst.filter((n) => lastOf(n)[0] === last[0]?.toLowerCase());
  if (sameInitial.length <= 1) return `${first} ${last[0]}.`;
  return `${first} ${last.slice(0, 3)}.`;
}

// ── on-call (site_reference key 'oncall', 0172) ────────────────────────────

/** One on-call week from the managers' "ON CALL thru …" sheet: two people,
 *  changeover on Wednesday (start = the Wednesday it begins, end = the next). */
export type BinneyOncallWeek = { start: string; end: string; names: string[] };

/** A change laid over the list (user 2026-12-09) — the list itself is never
 *  rewritten, so the original name stays on screen, crossed out.
 *    kind 'week' — `cover` takes `original`'s whole week (starts_on = the
 *                  week's Wednesday, ends_on = the Tuesday that ends it).
 *                  Two of them sharing `swap_id` are a swap of two weeks.
 *    kind 'days' — `cover` stands in for some days only (ends_on inclusive). */
export type BinneyOncallChange = {
  id: string;
  kind: 'week' | 'days';
  original: string;
  cover: string;
  starts_on: string;
  ends_on: string;
  swap_id?: string | null;
  reason?: string | null;
  created_at: string;
  created_by?: string | null;
};
export type BinneyOncall = { weeks: BinneyOncallWeek[]; changes?: BinneyOncallChange[] };

/** YYYY-MM-DD plus n days (date-only maths, no timezone drift). */
export function isoAddDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** The week on call on `iso` (start ≤ day < end) and the one after it. */
export function oncallAround(oc: BinneyOncall | null | undefined, iso: string): {
  current: BinneyOncallWeek | null; next: BinneyOncallWeek | null; upcoming: BinneyOncallWeek[];
} {
  const weeks = [...(oc?.weeks ?? [])].sort((a, b) => a.start.localeCompare(b.start));
  const current = weeks.find((w) => w.start <= iso && iso < w.end) ?? null;
  const upcoming = weeks.filter((w) => w.end > iso);
  const next = upcoming.find((w) => w.start > iso) ?? null;
  return { current, next, upcoming };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const newest = (a: BinneyOncallChange, b: BinneyOncallChange) => b.created_at.localeCompare(a.created_at);

/** One name on the list for a week, with what was laid over it. */
export type OncallSlotView = {
  original: string;
  /** Whole-week cover or swap half, if any (newest wins). */
  weekChange: BinneyOncallChange | null;
  /** Who holds the week after the week change. */
  holder: string;
  /** Day covers inside this week for this slot, earliest first. */
  dayChanges: BinneyOncallChange[];
};

/** A list week with its changes resolved, slot by slot. */
export function oncallWeekView(oc: BinneyOncall | null | undefined, week: BinneyOncallWeek): OncallSlotView[] {
  const changes = oc?.changes ?? [];
  const last = isoAddDays(week.end, -1);
  return week.names.map((original) => {
    const weekChange = changes
      .filter((c) => c.kind === 'week' && sameName(c.original, original) && c.starts_on === week.start)
      .sort(newest)[0] ?? null;
    const holder = weekChange?.cover ?? original;
    const dayChanges = changes
      .filter((c) => c.kind === 'days' && c.starts_on <= last && c.ends_on >= week.start
        && (sameName(c.original, original) || sameName(c.original, holder)))
      .sort((a, b) => a.starts_on.localeCompare(b.starts_on) || newest(a, b));
    return { original, weekChange, holder, dayChanges };
  });
}

/** Who is actually on call on `iso`: the list week, then week changes, then
 *  any day cover for that date. `changed` = someone other than the list name. */
export function oncallOn(oc: BinneyOncall | null | undefined, iso: string): {
  week: BinneyOncallWeek | null;
  people: { name: string; original: string; changed: boolean }[];
} {
  const { current } = oncallAround(oc, iso);
  if (!current) return { week: null, people: [] };
  const people = oncallWeekView(oc, current).map((s) => {
    const day = [...s.dayChanges].sort(newest).find((c) => c.starts_on <= iso && iso <= c.ends_on);
    const name = day?.cover ?? s.holder;
    return { name, original: s.original, changed: !sameName(name, s.original) };
  });
  return { week: current, people };
}

/** Changes that no longer match a name on the list (the list was edited
 *  under them) — shown in the editor so they can be removed. */
export function oncallOrphanChanges(oc: BinneyOncall | null | undefined): BinneyOncallChange[] {
  const weeks = oc?.weeks ?? [];
  return (oc?.changes ?? []).filter((c) => {
    const touched = weeks.filter((w) => c.starts_on < w.end && c.ends_on >= w.start);
    return !touched.some((w) => oncallWeekView(oc, w).some((s) => s.weekChange === c || s.dayChanges.includes(c)));
  });
}

export function otherWeek(w: WeekLetter): WeekLetter {
  return w === 'A' ? 'B' : 'A';
}

/** Local-midnight Sunday on/before d. */
export function sundayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - x.getDay());
  return x;
}

/** Saturday on/after d (today if d is a Saturday). */
export function saturdayOnOrAfter(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + ((6 - x.getDay() + 7) % 7));
  return x;
}

/** Which rotation week (A/B) the Sun–Sat week containing d is. */
export function weekLetterFor(d: Date, rot: Pick<RoundsRotation, 'anchor_sunday' | 'anchor_week'>): WeekLetter {
  const anchor = new Date(rot.anchor_sunday + 'T00:00:00');
  const weeks = Math.round((sundayOf(d).getTime() - anchor.getTime()) / (7 * 86_400_000));
  const even = ((weeks % 2) + 2) % 2 === 0;
  return even ? rot.anchor_week : otherWeek(rot.anchor_week);
}

/** This week's Wednesday and the next n−1, each with its week letter and the
 *  crew that walks the Wednesday round (the sheet's DATE / Rounds table). */
export function upcomingWednesdays(from: Date, n: number, rot: RoundsRotation) {
  const wed = addDays(sundayOf(from), 3);
  const out: { date: Date; week: WeekLetter; crew: 'saturday' | 'sunday' }[] = [];
  for (let i = 0; i < n; i++) {
    const date = addDays(wed, 7 * i);
    const week = weekLetterFor(date, rot);
    out.push({ date, week, crew: rot.wednesday_rule[week] });
  }
  return out;
}

export function dayKeyOf(d: Date): DayKey {
  return DAY_KEYS[d.getDay()];
}

// ── name resolution ────────────────────────────────────────────────────────

/** Nicknames the sheets use → first names in users.full_name. */
const NICKNAMES: Record<string, string[]> = {
  herb: ['herbert'],
  rick: ['richard'], ricky: ['richard'], rich: ['richard'], dick: ['richard'],
  harry: ['herayre', 'heryare'],
  mike: ['michael'],
  bob: ['robert'], bobby: ['robert'], rob: ['robert'],
  ed: ['edward'], eddie: ['edward'],
  joe: ['jose', 'joseph'],
  tommy: ['thomas'], tom: ['thomas'],
  danny: ['danjel', 'daniel'],
  kev: ['kevin'],
  pete: ['peter'],
};

export type NameTarget = {
  user_id: string;
  full_name: string;
  role: string;
  cmms_assignee_name?: string | null;
  crew?: Crew;
};

const NON_NAMES = new Set(['', '-', '—', 'floater', 'floaters', 'tbd', 'open', 'n/a', 'na']);

/** Split a sheet cell ("Kevin/Gary", "Herb & Kyle", "Alberto, Mike") into tokens. */
export function splitNames(cell: string | null | undefined): string[] {
  if (!cell) return [];
  return cell.split(/\s*[/,&+]\s*|\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
}

/** Resolve one token to a person. Exact full name → nickname/first-name
 *  match (engineers preferred over managers; a crew hint narrows further) →
 *  "First Last-prefix". Null when unknown or ambiguous. */
export function resolveName<T extends NameTarget>(token: string, people: T[], crewHint?: Crew): T | null {
  const t = token.trim().toLowerCase();
  if (NON_NAMES.has(t)) return null;
  const exact = people.find((p) => p.full_name.toLowerCase() === t || (p.cmms_assignee_name ?? '').toLowerCase() === t);
  if (exact) return exact;
  const [first, ...rest] = t.split(/\s+/);
  const firsts = new Set([first, ...(NICKNAMES[first] ?? [])]);
  let cands = people.filter((p) => {
    const f = p.full_name.toLowerCase().split(/\s+/)[0];
    return firsts.has(f) || (first.length >= 3 && f.startsWith(first));
  });
  if (rest.length) {
    const lastPrefix = rest.join(' ').replace(/\./g, '');
    const narrowed = cands.filter((p) => p.full_name.toLowerCase().split(/\s+/).slice(1).join(' ').startsWith(lastPrefix));
    if (narrowed.length) cands = narrowed;
  }
  if (cands.length > 1) {
    const eng = cands.filter((p) => p.role === 'engineer');
    if (eng.length) cands = eng;
  }
  if (cands.length > 1 && crewHint) {
    const crewed = cands.filter((p) => p.crew === crewHint);
    if (crewed.length) cands = crewed;
  }
  return cands.length === 1 ? cands[0] : null;
}

/** "First L." */
export function shortName(fullName: string | null | undefined): string {
  if (!fullName) return '—';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

/** "First L.", or "First Las." when someone else on the roster would read
 *  the same — Justin McCarthy / Justin McGaffigan are both "Justin M.". */
export function shortNameIn(fullName: string | null | undefined, roster: string[]): string {
  const base = shortName(fullName);
  if (!fullName) return base;
  if (!roster.some((n) => n !== fullName && shortName(n) === base)) return base;
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1].slice(0, 3)}.` : base;
}

export function fmtMd(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function fmtIsoMd(iso: string): string {
  return fmtMd(new Date(iso + 'T00:00:00'));
}

/** Parse a textarea into plan items: one per line; "!" prefix = alert
 *  (red), "!!" = warning (red, bold). Blank lines dropped. */
export function parsePlanItems(text: string): PlanItem[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    if (l.startsWith('!!')) return { text: l.slice(2).trim(), level: 'warning' as const };
    if (l.startsWith('!')) return { text: l.slice(1).trim(), level: 'alert' as const };
    return { text: l, level: 'info' as const };
  });
}

export function planItemsToText(items: PlanItem[] | null | undefined): string {
  return (items ?? []).map((it) => (it.level === 'warning' ? '!! ' : it.level === 'alert' ? '! ' : '') + it.text).join('\n');
}
