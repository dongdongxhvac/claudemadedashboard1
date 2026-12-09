// 8-Week Tracker board — pure functions over the print-station document
// (key `tracker`: page 1 board, pages 2–3 weekly log, page 4 first meeting +
// invite). The document defines the board: sections, items and what each
// item records (hours per week, week boxes, count boxes, a date, a note,
// labelled boxes, area lines). Keys come from the item text, like the
// sign-off sheet — rewording an item makes a new key.
//
// State lives in training_board rows (migration 0152): one row per
// (item, week). The board shows the latest week's status/note per item; the
// weekly log row W is exactly the rows of week W.
import { slug } from './signoffSheet.ts';

export type BoardControl =
  | { kind: 'hours8' }                       // 8 blanks "1 __ 2 __ …" — hours per week
  | { kind: 'rounds8' }                      // 8 rounds — hours + learning / solo / next week (items 7 + 9 merged)
  | { kind: 'weeks8' }                       // 8 boxes labelled 1..8 — one tick per week
  | { kind: 'count'; n: number }             // n boxes + a date line — how many times
  | { kind: 'labels'; labels: string[] }     // boxes with labels (COVE · PlantLog · …)
  | { kind: 'areas'; n: number }             // n box+line pairs — named areas
  | { kind: 'note'; box: boolean }           // a note line (+ a done box and date line)
  | { kind: 'check' }                        // one box + date line
  | { kind: 'date' }                         // a date line only
  | { kind: 'none' };

export type BoardItem = {
  num: number; key: string; text: string; hint: string | null; section: string; control: BoardControl;
  /** index of the printed row inside its section (several parts can share one printed row) */
  docIdx: number;
  /** major equipment rows split in two (user 2026-10-26): overview + quiz · find it / tag it */
  part?: 'overview' | 'tagit';
  /** a second printed row this item also fills (the merged "Building round — each area" row) */
  docIdx2?: number;
};
export type BoardSection = { num: number; key: string; title: string; total: number; items: BoardItem[] };
export type BoardTally = { label: string; hours: boolean; section: string | null };
export type TrainingBoardDef = {
  title: string;
  sections: BoardSection[];
  items: BoardItem[];
  total: number;                       // "____ / 35"
  logColumns: string[];                // page 2–3 table headers
  tallies: BoardTally[];               // per-week category lines (COVE h · PlantLog · …)
  firstMeeting: string[];              // page 4 checklist
  inviteFields: string[];              // Title · When · Focus · To do · Review with Jie · Done
  reportLines: string[];               // Mid-term … / 8th wk final …
  signers: string[];                   // date lines on page 4
};

export type BoardStatus = 'done' | 'more_work' | 'next_week';
export const STATUS_META: Record<BoardStatus, { label: string; short: string; color: string; bg: string }> = {
  done:      { label: 'Done',      short: '✓', color: '#047857', bg: 'rgba(16,185,129,0.14)' },
  more_work: { label: 'More work', short: '⟳', color: '#b45309', bg: 'rgba(245,158,11,0.16)' },
  next_week: { label: 'Next week', short: '→', color: '#1d4ed8', bg: 'rgba(59,130,246,0.14)' },
};
/** The pill cycles none → done → next week (user 2026-10-26: no "more work"; old rows that carry it still display). */
export const STATUS_CYCLE: (BoardStatus | null)[] = [null, 'done', 'next_week'];

/** Each note carries its own mark (user 2026-10-26): missed · good ('checked' kept for old rows);
 *  on a round (items 7 + 9) the note's mark is the round state: learning · solo · next week. */
export type BoardMark = 'missed' | 'checked' | 'good' | 'learning' | 'solo' | 'next_week';
export const MARKS: BoardMark[] = ['missed', 'good'];
/** A note on an item for one week — several per week (value.notes). */
export type BoardNote = { text: string; mark: BoardMark | null };
const isMark = (v: unknown): v is BoardMark => typeof v === 'string' && v in MARK_META;
/** Notes of a row: value.notes, else the legacy single `note` column. */
export function notesOf(r: Pick<BoardRow, 'note' | 'value'> | null | undefined, keepEmpty = false): BoardNote[] {
  if (!r) return [];
  const raw = r.value?.notes;
  if (Array.isArray(raw)) return raw.map((n) => ({ text: keepEmpty ? String((n as BoardNote)?.text ?? '') : String((n as BoardNote)?.text ?? '').trim(), mark: isMark((n as BoardNote)?.mark) ? (n as BoardNote).mark : null })).filter((n) => keepEmpty || n.text);
  const t = (r.note ?? '').trim();
  return t ? [{ text: t, mark: isMark(r.value?.mark) ? (r.value.mark as BoardMark) : null }] : [];
}
export const noteLine = (n: BoardNote) => `${n.mark ? MARK_META[n.mark].short + ' ' : ''}${n.text}`;
/** The note for reading (log, invite): the mark as a word — "missed · open questions". */
export const noteText = (n: BoardNote) => `${n.mark ? MARK_META[n.mark].label.toLowerCase() + ' · ' : ''}${n.text}`;
/** A weekly-log Review line split for display: a note line → {head, label, word, text}; anything else → null.
 *  Item texts can contain " — " themselves, so key on the "note: " label (logged notes) or a leading mark word. */
export function splitReviewLine(line: string): { head: string; label: string; word: BoardMark | null; text: string } | null {
  const i = line.indexOf(' — note: ');
  const j = line.lastIndexOf(' — ');
  if (i < 0 && j < 0) return null;
  const head = i >= 0 ? line.slice(0, i) : line.slice(0, j);
  const rest = i >= 0 ? line.slice(i + ' — note: '.length) : line.slice(j + 3);
  const wm = /^(missed|good|checked|learning|solo|next week) · (.*)$/s.exec(rest);
  if (i < 0 && !wm) return null;
  const word = wm ? (Object.keys(MARK_META) as BoardMark[]).find((k) => MARK_META[k].label.toLowerCase() === wm[1]) ?? null : null;
  return { head, label: i >= 0 ? 'note: ' : '', word, text: wm ? wm[2] : rest };
}
/** "Oct 30" → "10/30" (compact prefix on log lines, user 2026-11-02). */
export function compactDate(d: string): string {
  const m = /^([A-Z][a-z]{2}) (\d{1,2})$/.exec(d);
  const i = m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(m[1]) : -1;
  return i >= 0 ? `${i + 1}/${m![2]}` : d;
}
/** A weekly-log line "Oct 30 · 32 Badges & keys — note: …" split for display: date · item number · item name · the rest. */
export function splitLogLine(def: TrainingBoardDef, line: string): { date: string; num: string; name: string; rest: string } | null {
  const m = /^([A-Z][a-z]{2} \d{1,2}) · (\S+) (.*)$/s.exec(line);
  if (!m) return null;
  const it = def.items.find((i) => itemNum(i) === m[2] && m[3].startsWith(i.text));
  return it ? { date: m[1], num: m[2], name: it.text, rest: m[3].slice(it.text.length) } : { date: m[1], num: m[2], name: m[3], rest: '' };
}
/** A stored log line ("✗ text", noteLine format) back to words ("missed · text"). */
export function noteWords(line: string | null): string | null {
  if (line == null) return null;
  const m = /^(\S)\s(.*)$/s.exec(line);
  if (!m) return line;
  // ✓ is shared by the unused legacy "checked" and the round state "solo": read it as solo
  const mark = (Object.keys(MARK_META) as BoardMark[]).filter((k) => k !== 'checked').find((k) => MARK_META[k].short === m[1]);
  return mark ? `${MARK_META[mark].label.toLowerCase()} · ${m[2]}` : line;
}
/** Every note on an item, newest week last, with its week. */
export const allNotes = (rows: BoardRow[], itemKey: string) => rows.filter((r) => r.item_key === itemKey).sort((a, b) => a.week - b.week).flatMap((r) => notesOf(r).map((n) => ({ ...n, week: r.week })));
export const MARK_META: Record<BoardMark, { label: string; short: string; color: string; bg: string }> = {
  missed:    { label: 'Missed',    short: '✗', color: '#b91c1c', bg: 'rgba(239,68,68,0.14)' },
  checked:   { label: 'Checked',   short: '✓', color: '#1d4ed8', bg: 'rgba(59,130,246,0.14)' },
  good:      { label: 'Good',      short: '★', color: '#047857', bg: 'rgba(16,185,129,0.14)' },
  learning:  { label: 'Learning',  short: '◐', color: '#b45309', bg: 'rgba(245,158,11,0.16)' },
  solo:      { label: 'Solo',      short: '✓', color: '#047857', bg: 'rgba(16,185,129,0.14)' },
  next_week: { label: 'Next week', short: '→', color: '#1d4ed8', bg: 'rgba(59,130,246,0.14)' },
};
/** The round state of a PlantLog / building round: the mark of that round's latest note
 *  (user 2026-10-26: "status defines notes, not hours"); the hours box is just hours. */
export type BoardRound = 'learning' | 'solo' | 'next_week';
export const ROUNDS: BoardRound[] = ['learning', 'solo', 'next_week'];
export const ROUND_META: Record<BoardRound, { label: string; short: string; color: string; bg: string }> = MARK_META;
const isRound = (v: unknown): v is BoardRound => (ROUNDS as string[]).includes(String(v));
export const roundOf = (rows: Pick<BoardRow, 'item_key' | 'week' | 'note' | 'value'>[], itemKey: string, week: number): BoardRound | null => {
  const r = rows.find((x) => x.item_key === itemKey && x.week === week);
  const fromNote = [...notesOf(r)].reverse().find((n) => isRound(n.mark))?.mark;
  if (isRound(fromNote)) return fromNote;
  return isRound(r?.value?.round) ? r.value.round : null;   // rows saved before notes carried the state
};
/** Items in the "Find It & Tag It" section that are a major piece of equipment get the two parts.
 *  BMS (Find It On Screen) has no overview part (user 2026-12-09): one item, keyed as its tag-it part so the
 *  records already saved against "20b" stay attached. */
const EQUIPMENT_RE = /^(boiler|cooling tower|ahu|chiller)\b/i;
const SCREEN_ONLY_RE = /^bms\b/i;
export const PART_LABEL = { overview: 'overview + quiz', tagit: 'find it / tag it' } as const;
export const itemNum = (it: BoardItem) => `${it.num}${it.part === 'overview' ? 'a' : it.part === 'tagit' ? 'b' : ''}`;
/** Grade per item (value.grade), one pill with the status (user 2026-11-03): R · review → next week,
 *  P · pass → done, P+ · pass plus → done, beyond the 8-week coverage. P+ on sections 1 · 3 · 4 · 5 and on
 *  the rounds item 7; the rest of section 2 and section 6 cycle R / P. Legacy score 1–3 = R, 4 = P. */
export type BoardGrade = 'R' | 'P' | 'P+';
export const GRADES: BoardGrade[] = ['R', 'P', 'P+'];
export const GRADE_META: Record<BoardGrade, { label: string; status: BoardStatus; color: string; bg: string }> = {
  'R':  { label: 'Review',    status: 'next_week', color: '#1d4ed8', bg: 'rgba(59,130,246,0.14)' },
  'P':  { label: 'Pass',      status: 'done',      color: '#047857', bg: 'rgba(16,185,129,0.14)' },
  'P+': { label: 'Pass plus', status: 'done',      color: '#047857', bg: 'rgba(16,185,129,0.22)' },
};
export const NO_PLUS_SECTIONS = [2, 6];
/** Whether an item's pill reaches P+ (kept under the old name): section 1, 3, 4, 5, or the rounds item. */
export const isScorable = (sectionNum: number, control?: BoardControl) => control?.kind === 'rounds8' || !NO_PLUS_SECTIONS.includes(sectionNum);
export const statusForGrade = (g: BoardGrade): BoardStatus => GRADE_META[g].status;
const isGrade = (v: unknown): v is BoardGrade => (GRADES as string[]).includes(String(v));
/** The grade stored on a value: value.grade, else the legacy score (1–3 → R, 4 → P). */
export function gradeOf(value: Record<string, unknown> | null | undefined): BoardGrade | null {
  if (!value) return null;
  if (isGrade(value.grade)) return value.grade;
  if (typeof value.score === 'number') return value.score >= 4 ? 'P' : 'R';
  return null;
}
/** A logged grade value (new "P+", or a legacy score "3") as the grade word. */
export const gradeLabel = (v: string | null): string => (v == null ? '—' : isGrade(v) ? v : /^\d$/.test(v) ? (Number(v) >= 4 ? 'P' : 'R') : v);
/** The pill cycle: none → R → P → P+ (skill sections) → none. */
export const gradeCycle = (plus: boolean): (BoardGrade | null)[] => (plus ? [null, 'R', 'P', 'P+'] : [null, 'R', 'P']);

/** One change-log line (training_board_log, migration 0153). */
export type BoardLogField = 'status' | 'score' | 'mark' | 'note' | 'hours' | 'value' | 'reset';
export type BoardLogRow = {
  id: string; user_id: string; program_key: string; item_key: string; week: number;
  field: BoardLogField; old: string | null; new: string | null; changed_on: string; changed_by: string | null; created_at: string;
};
export type BoardLogInput = Pick<BoardLogRow, 'item_key' | 'week' | 'field' | 'old' | 'new'>;

/** One stored row (training_board). `value` per control: hours8 {hours:number}
 *  (that week's hours) · count {n} · labels {ticks:string[]} · areas {areas:string[]}
 *  · date/check/note {on?:string} · meta.invite {when,title} · meta.first_meeting {covered:string[], dates:{[signer]:string}}. */
export type BoardRow = {
  user_id: string; program_key: string; item_key: string; week: number;
  status: BoardStatus | null; note: string | null; value: Record<string, unknown>;
  entered_on: string; updated_by: string | null; updated_at: string;
};
export const META_INVITE = 'meta.invite';
export const META_FIRST = 'meta.first_meeting';
/** What the first-meeting row holds: ticked items and the signer dates (section 0 of the board). */
export function firstMeetingOf(rows: Pick<BoardRow, 'item_key' | 'week' | 'value'>[]) {
  const first = rows.find((r) => r.item_key === META_FIRST && r.week === 0)?.value ?? {};
  return { first, covered: (first.covered as string[] | undefined) ?? [], dates: (first.dates as Record<string, string> | undefined) ?? {} };
}
export const FIRST_MEETING_ID = 'tracker-first-meeting';
/** Week chips are review sessions, not calendar weeks (user 2026-10-26): clicking W1 stamps today
 *  as that session's date. Stored once, week 0, value {dates: {'1': 'YYYY-MM-DD', …}}. */
export const META_WEEKS = 'meta.weeks';
export function weekDates(rows: Pick<BoardRow, 'item_key' | 'week' | 'value'>[]): Record<number, string> {
  const v = rows.find((r) => r.item_key === META_WEEKS && r.week === 0)?.value?.dates;
  const out: Record<number, string> = {};
  if (v && typeof v === 'object') for (const [k, d] of Object.entries(v as Record<string, unknown>)) if (typeof d === 'string' && d) out[Number(k)] = d;
  return out;
}
export const WEEKS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** Sessions can run past 8 (user 2026-11-02, "+ week"): the count lives on the meta.weeks row (value.count);
 *  any saved row on a later week also extends it. Never below 8. */
export function weekCount(rows: Pick<BoardRow, 'item_key' | 'week' | 'value'>[]): number {
  const meta = rows.find((r) => r.item_key === META_WEEKS && r.week === 0)?.value;
  const stored = typeof meta?.count === 'number' ? meta.count : 0;
  const used = Math.max(0, ...rows.map((r) => r.week));
  return Math.min(52, Math.max(8, stored, used));
}
export const weeksUpTo = (n: number): number[] => Array.from({ length: Math.max(0, n) }, (_, i) => i + 1);
/** The meta.weeks value to write back: the dates plus the week count (so neither is lost by the other's save). */
export const weeksMeta = (rows: Pick<BoardRow, 'item_key' | 'week' | 'value'>[], patch: { dates?: Record<number, string>; count?: number }) =>
  ({ dates: patch.dates ?? weekDates(rows), count: patch.count ?? weekCount(rows) });
/** The planning board (user 2026-10-30): which items the new hire should do in which week, reviewed the
 *  week after. One meta row, week 0, value {weeks: {'5': [item keys…]}, count: n} — weeks can run past 8. */
export const META_PLAN = 'meta.plan';
/** notes[week][itemKey] = "this week: … · next week review: …"; notes[week][PLAN_WEEK_NOTE] = the week's own note */
export const PLAN_WEEK_NOTE = '_week';
export type BoardPlan = { weeks: Record<number, string[]>; notes: Record<number, Record<string, string>>; count: number };
export function planOf(rows: Pick<BoardRow, 'item_key' | 'week' | 'value'>[]): BoardPlan {
  const v = rows.find((r) => r.item_key === META_PLAN && r.week === 0)?.value ?? {};
  const weeks: Record<number, string[]> = {};
  const raw = v.weeks;
  if (raw && typeof raw === 'object') for (const [k, keys] of Object.entries(raw as Record<string, unknown>)) if (Array.isArray(keys)) weeks[Number(k)] = keys.map(String);
  const notes: Record<number, Record<string, string>> = {};
  const rn = v.notes;
  if (rn && typeof rn === 'object') for (const [k, m] of Object.entries(rn as Record<string, unknown>)) if (m && typeof m === 'object') {
    const clean = Object.fromEntries(Object.entries(m as Record<string, unknown>).filter(([, t]) => typeof t === 'string' && t.trim()).map(([ik, t]) => [ik, String(t)]));
    if (Object.keys(clean).length) notes[Number(k)] = clean;
  }
  const maxWeek = Math.max(0, ...Object.keys(weeks).map(Number), ...Object.keys(notes).map(Number));
  const count = Math.max(8, maxWeek, typeof v.count === 'number' ? v.count : 0);
  return { weeks, notes, count };
}
/** Set (or clear with '') the note on a planned item, or on the week itself (itemKey = PLAN_WEEK_NOTE). */
export function setPlanNote(plan: BoardPlan, week: number, itemKey: string, text: string): BoardPlan {
  const notes: Record<number, Record<string, string>> = { ...plan.notes };
  const m = { ...(notes[week] ?? {}) };
  if (text.trim()) m[itemKey] = text; else delete m[itemKey];
  if (Object.keys(m).length) notes[week] = m; else delete notes[week];
  return { ...plan, notes, count: Math.max(plan.count, week) };
}
export const planNote = (plan: BoardPlan, week: number, itemKey: string): string => plan.notes[week]?.[itemKey] ?? '';
/** The week an item is planned for, or null. */
export const planWeekOf = (plan: BoardPlan, itemKey: string): number | null => {
  for (const [w, keys] of Object.entries(plan.weeks)) if (keys.includes(itemKey)) return Number(w);
  return null;
};
/** Toggle an item in a plan week (an item lives in one week at a time). */
export function togglePlanItem(plan: BoardPlan, week: number, itemKey: string): BoardPlan {
  const from = planWeekOf(plan, itemKey);
  const weeks: Record<number, string[]> = {};
  for (const [w, keys] of Object.entries(plan.weeks)) { const rest = keys.filter((k) => k !== itemKey); if (rest.length) weeks[Number(w)] = rest; }
  const adding = !plan.weeks[week]?.includes(itemKey);
  if (adding) weeks[week] = [...(weeks[week] ?? []), itemKey];
  // the item's note moves with it; taking the item off drops its note
  let next: BoardPlan = { ...plan, weeks, count: Math.max(plan.count, week) };
  const note = from != null ? planNote(plan, from, itemKey) : '';
  if (from != null) next = setPlanNote(next, from, itemKey, '');
  if (adding && note) next = setPlanNote(next, week, itemKey, note);
  return next;
}

// ── parsing ────────────────────────────────────────────────────────────────
const txt = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** Own text nodes of an element (not its child elements). */
const ownText = (el: Element) => Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('').replace(/\s+/g, ' ').trim();

function controlFor(fi: Element): BoardControl {
  const t = fi.querySelector(':scope > .t');
  const bx = fi.querySelector(':scope > .bx');
  if (t?.querySelector('.under .hw')) return { kind: 'hours8' };
  const labs = t ? Array.from(t.querySelectorAll('.under .wkb.lab em')).map(txt).filter(Boolean) : [];
  if (labs.length) return { kind: 'labels', labels: labs };
  if (t?.querySelector('.under .wkb')) return { kind: 'weeks8' };
  const areas = t ? t.querySelectorAll('.lines .ln').length : 0;
  if (areas) return { kind: 'areas', n: areas };
  if (t?.querySelector(':scope > .note')) return { kind: 'note', box: !!bx?.querySelector('.box') };
  const boxes = bx ? bx.querySelectorAll('.box').length : 0;
  if (boxes >= 2) return { kind: 'count', n: boxes };
  if (boxes === 1) return { kind: 'check' };
  if (bx?.querySelector('.wk')) return { kind: 'date' };
  return { kind: 'none' };
}

export function parseTrainingBoard(html: string): TrainingBoardDef {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const title = txt(doc.querySelector('h1')) || 'New-Hire 8-Week Board';
  const sections: BoardSection[] = [];
  for (const fg of Array.from(doc.querySelectorAll('.board .fg'))) {
    const fgh = fg.querySelector('.fgh');
    const cnt = txt(fgh?.querySelector('.cnt'));
    const head = txt(fgh).replace(cnt, '').trim();                      // "1 · COVE"
    const m = /^(\d+)\s*·\s*(.+)$/.exec(head);
    const num = m ? Number(m[1]) : sections.length + 1;
    const stitle = (m ? m[2] : head).trim();
    const total = Number(/\/\s*(\d+)/.exec(cnt)?.[1] ?? 0);
    const sec: BoardSection = { num, key: slug(stitle, 30), title: stitle, total, items: [] };
    const fis = Array.from(fg.querySelectorAll(':scope > .fi'));
    let split = false;
    fis.forEach((fi, docIdx) => {
      const t = fi.querySelector(':scope > .t');
      if (!t) return;
      const text = ownText(t);
      const hint = txt(t.querySelector(':scope > small')) || null;
      const base: BoardItem = { num: Number(txt(fi.querySelector('.num'))) || sec.items.length + 1, key: slug(text, 40), text, hint, section: sec.key, control: controlFor(fi), docIdx };
      if (/find it/i.test(stitle) && EQUIPMENT_RE.test(text)) {
        split = true;
        // the overview part keeps the row's own key (earlier records stay attached to it)
        sec.items.push({ ...base, part: 'overview', text: `${text} · ${PART_LABEL.overview}` });
        sec.items.push({ ...base, key: `${base.key}.tagit`, part: 'tagit', text: `${text} · ${PART_LABEL.tagit}` });
      } else if (/find it/i.test(stitle) && SCREEN_ONLY_RE.test(text)) {
        sec.items.push({ ...base, key: `${base.key}.tagit` });
      } else {
        sec.items.push(base);
      }
    });
    // "PlantLog round" (hours per week) + "Building round — each area" are one item (user 2026-10-26):
    // per round the hours and whether it was learning / solo / next week. Keeps row 7's key (hours already saved).
    const hoursIt = sec.items.find((it) => it.control.kind === 'hours8' && /plantlog round/i.test(it.text));
    const areasIt = sec.items.find((it) => it.control.kind === 'areas' && /building round/i.test(it.text));
    let merged = false;
    if (hoursIt && areasIt) {
      merged = true;
      hoursIt.control = { kind: 'rounds8' };
      hoursIt.text = `${hoursIt.text} · ${areasIt.text.replace(/\s*—.*$/, '').toLowerCase()}`;
      hoursIt.hint = hoursIt.hint ?? 'per round: hours · learning / solo / next week';
      hoursIt.docIdx2 = areasIt.docIdx;
      sec.items.splice(sec.items.indexOf(areasIt), 1);
    }
    if (!sec.total || split || merged) sec.total = sec.items.length;
    sections.push(sec);
  }
  const items = sections.flatMap((s) => s.items);
  const printed = Number(/\/\s*(\d+)/.exec(txt(doc.querySelector('.idrow .v.prog')))?.[1] ?? 0);
  const total = items.length > printed ? items.length : (printed || items.length);
  const logColumns = Array.from(doc.querySelectorAll('table thead th')).slice(0, 4).map(txt);
  const tallies: BoardTally[] = Array.from(doc.querySelectorAll('td.c .hab div')).slice(0, 12).map((d, i) => {
    const label = ownText(d).replace(/\bh$/, '').trim();
    return { label, hours: /\bh$/.test(ownText(d)), section: sections[i]?.key ?? null };
  }).filter((t, i, arr) => arr.findIndex((x) => x.label === t.label) === i);
  const firstMeeting = Array.from(doc.querySelectorAll('ul.c li')).map(txt);
  const mails = Array.from(doc.querySelectorAll('.mail'));
  const inviteFields = mails[0] ? Array.from(mails[0].querySelectorAll('b')).map((b) => txt(b).replace(/:$/, '')) : [];
  const reportLines = mails[1] ? txt(mails[1]).split(/(?=Mid-term|8th wk)/).map((s) => s.trim()).filter(Boolean) : [];
  const signers = Array.from(doc.querySelectorAll('.sigk')).map(txt);
  return { title, sections, items, total, logColumns, tallies, firstMeeting, inviteFields, reportLines, signers };
}

// ── state helpers ──────────────────────────────────────────────────────────
export const rowKey = (itemKey: string, week: number) => `${itemKey}:${week}`;

/** The board's current view of an item: last non-null status / note by week,
 *  and the latest row's value (cumulative controls). */
export function currentOf(rows: BoardRow[], itemKey: string): { status: BoardStatus | null; statusWeek: number; note: string | null; value: Record<string, unknown>; week: number; grade: BoardGrade | null; mark: BoardMark | null } {
  const mine = rows.filter((r) => r.item_key === itemKey).sort((a, b) => a.week - b.week);
  let status: BoardStatus | null = null, statusWeek = 0, note: string | null = null, value: Record<string, unknown> = {}, week = 0;
  for (const r of mine) {
    if (r.status) { status = r.status; statusWeek = r.week; }
    const ns = notesOf(r); if (ns.length) note = ns.map(noteLine).join(' · ');
    if (r.value && Object.keys(r.value).length) value = r.value;
    week = r.week;
  }
  // a status set before grades existed reads as its grade: done → P, next week → R
  const grade = gradeOf(value) ?? (status === 'done' ? 'P' : status === 'next_week' ? 'R' : null);
  const mark = (MARKS as string[]).includes(String(value.mark)) ? (value.mark as BoardMark) : null;
  return { status, statusWeek, note, value, week, grade, mark };
}

// ── change log ─────────────────────────────────────────────────────────────
const num = (v: unknown) => (typeof v === 'number' ? v : null);
/** "n: 2 · ticks: COVE, UKG" for the control part of a value (score / mark / hours aside). */
export function summarizeValue(v: Record<string, unknown> | null | undefined): string | null {
  if (!v) return null;
  const parts: string[] = [];
  for (const [k, x] of Object.entries(v)) {
    if (k === 'score' || k === 'grade' || k === 'mark' || k === 'hours' || k === 'notes' || x == null || x === '') continue;
    if (Array.isArray(x)) { const arr = x.filter(Boolean); if (arr.length) parts.push(`${k}: ${arr.join(', ')}`); }
    else if (typeof x === 'object') parts.push(`${k}: ${JSON.stringify(x)}`);
    else parts.push(`${k}: ${String(x)}`);
  }
  return parts.length ? parts.join(' · ') : null;
}
/** What a Save changed, per field — the lines written to training_board_log. */
export function diffRows(base: BoardRow[], saved: Pick<BoardRow, 'item_key' | 'week' | 'status' | 'note' | 'value'>[]): BoardLogInput[] {
  const out: BoardLogInput[] = [];
  for (const r of saved) {
    if (r.item_key.startsWith('meta.')) continue;   // invite / first-meeting / week dates: not a change on an item
    const b = base.find((x) => x.item_key === r.item_key && x.week === r.week) ?? null;
    const bv = b?.value ?? {}; const nv = r.value ?? {};
    const notes = notesOf(r); const bnotes = notesOf(b);
    const empty = !r.status && !notes.length && !Object.keys(nv).filter((k) => k !== 'notes').length;
    const line = (field: BoardLogField, o: string | null, n: string | null) => { if (o !== n) out.push({ item_key: r.item_key, week: r.week, field, old: o, new: n }); };
    if (empty) { if (b) line('reset', [b.status, bnotes.map(noteLine).join(' | ') || null, summarizeValue(bv)].filter(Boolean).join(' · ') || null, null); continue; }
    // one pill = one line: a grade change implies the status, so the status line is only written on its own
    const g0 = gradeOf(bv), g1 = gradeOf(nv);
    if (g0 === g1) line('status', b?.status ?? null, r.status ?? null);
    for (let i = 0; i < Math.max(notes.length, bnotes.length); i++) line('note', bnotes[i] ? noteLine(bnotes[i]) : null, notes[i] ? noteLine(notes[i]) : null);
    line('score', g0, g1);
    line('mark', typeof bv.mark === 'string' ? bv.mark : null, typeof nv.mark === 'string' ? nv.mark : null);
    line('hours', num(bv.hours)?.toString() ?? null, num(nv.hours)?.toString() ?? null);
    line('value', summarizeValue(bv), summarizeValue(nv));
  }
  return out;
}
/** "grade R → P+", "mark: good", "status: done", "note: …", "hours 38", "reset". */
export function describeChange(l: Pick<BoardLogRow, 'field' | 'old' | 'new'>): string {
  const label = (v: string | null) => (v == null ? '—' : v === 'more_work' ? 'more work' : v === 'next_week' ? 'next week' : v);
  switch (l.field) {
    // status lines are read as grades (done = P, next week = R) so old and new log entries use one wording
    case 'status': { const g = (v: string | null) => (v === 'done' ? 'P' : v === 'next_week' ? 'R' : v == null ? '—' : label(v)); return l.old ? `grade ${g(l.old)} → ${g(l.new)}` : `grade ${g(l.new)}`; }
    case 'score': return l.old ? `grade ${gradeLabel(l.old)} → ${gradeLabel(l.new)}` : `grade ${gradeLabel(l.new)}`;
    case 'mark': return l.old ? `mark: ${l.old} → ${l.new ?? '—'}` : `mark: ${l.new ?? '—'}`;
    case 'note': return l.new ? `note: ${noteWords(l.new)}` : `note cleared${l.old ? ` (was "${noteWords(l.old)}")` : ''}`;
    case 'hours': return l.new ? `hours ${l.new}${l.old ? ` (was ${l.old})` : ''}` : `hours cleared`;
    case 'value': return l.new ?? `cleared${l.old ? ` (was ${l.old})` : ''}`;
    case 'reset': return `reset${l.old ? ` (was ${l.old})` : ''}`;
  }
}

export const hoursOf = (rows: BoardRow[], itemKey: string, week: number): number | null => {
  const r = rows.find((x) => x.item_key === itemKey && x.week === week);
  const h = r?.value?.hours;
  return typeof h === 'number' ? h : null;
};
export const weekTicked = (rows: BoardRow[], itemKey: string, week: number) => rows.some((r) => r.item_key === itemKey && r.week === week && r.status === 'done');

/** 0..1 for the item's own control (how much of it is filled) — the bar under each item. */
export function itemProgress(item: BoardItem, rows: BoardRow[]): number {
  const cur = currentOf(rows, item.key);
  const c = item.control;
  switch (c.kind) {
    case 'hours8': return weeksUpTo(weekCount(rows)).filter((w) => (hoursOf(rows, item.key, w) ?? 0) > 0).length / weekCount(rows);
    case 'rounds8': return weeksUpTo(weekCount(rows)).filter((w) => (hoursOf(rows, item.key, w) ?? 0) > 0 || roundOf(rows, item.key, w)).length / weekCount(rows);
    case 'weeks8': return weeksUpTo(weekCount(rows)).filter((w) => weekTicked(rows, item.key, w)).length / weekCount(rows);
    case 'count': return Math.min(1, (Number(cur.value.n) || 0) / c.n);
    case 'labels': return Math.min(1, ((cur.value.ticks as string[] | undefined)?.length ?? 0) / c.labels.length);
    case 'areas': return Math.min(1, ((cur.value.areas as string[] | undefined)?.filter(Boolean).length ?? 0) / c.n);
    default: return cur.status === 'done' ? 1 : cur.status === 'more_work' ? 0.5 : 0;
  }
}
/** Done on the board: the mentor's ✓ — except the per-week controls, which
 *  are done when all 8 weeks are filled (a week tick is that week's status). */
export const itemDone = (item: BoardItem, rows: BoardRow[]) => {
  const k = item.control.kind;
  if (k === 'weeks8') return itemProgress(item, rows) >= 1;
  if (k === 'hours8') return currentOf(rows, item.key).status === 'done' || itemProgress(item, rows) >= 1;
  // rounds: done once every round was solo (or the mentor ticks it)
  if (k === 'rounds8') return currentOf(rows, item.key).status === 'done' || weeksUpTo(weekCount(rows)).every((w) => roundOf(rows, item.key, w) === 'solo');
  return currentOf(rows, item.key).status === 'done';
};

export type BoardProgress = { done: number; total: number; pct: number; moreWork: number; nextWeek: number; plus: number; sections: Map<string, { done: number; total: number }> };
export function boardProgress(def: TrainingBoardDef, rows: BoardRow[]): BoardProgress {
  const sections = new Map<string, { done: number; total: number }>();
  let done = 0, moreWork = 0, nextWeek = 0, plus = 0;
  for (const s of def.sections) {
    const d = s.items.filter((it) => itemDone(it, rows)).length;
    sections.set(s.key, { done: d, total: s.total || s.items.length });
    done += d;
  }
  for (const it of def.items) {
    const c = currentOf(rows, it.key);
    if (c.status === 'more_work') moreWork++;
    if (c.status === 'next_week') nextWeek++;
    if (c.grade === 'P+') plus++;
  }
  const total = def.total || def.items.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0, moreWork, nextWeek, plus, sections };
}

/** "Oct 24" for a YYYY-MM-DD (empty when missing). */
export const fmtDay = (ymd: string | null | undefined) => (ymd ? new Date(ymd.slice(0, 10) + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');

/** The latest session reached: the highest week with a saved row or a stamped date (0 when none). */
export const latestWeek = (rows: Pick<BoardRow, 'item_key' | 'week' | 'value'>[]): number =>
  Math.max(0, ...rows.filter((r) => !r.item_key.startsWith('meta.')).map((r) => r.week), ...Object.keys(weekDates(rows)).map(Number));
/** Items still under review at the end of week W (user 2026-11-04): the latest status row of each item up to
 *  W whose status is next week — set this week or carried from an earlier one — plus a next-week round of W.
 *  Returns the row that set it (its week says when). */
export function reviewRowsAsOf(def: TrainingBoardDef, rows: BoardRow[], week: number): BoardRow[] {
  // only up to the latest session reached (a saved row or a stamped date): later weeks stay empty (user 2026-11-04)
  if (week > latestWeek(rows)) return [];
  const byKey = new Map(def.items.map((it) => [it.key, it]));
  const out: BoardRow[] = [];
  for (const it of def.items) {
    const mine = rows.filter((r) => r.item_key === it.key && r.week <= week && r.week > 0).sort((a, b) => a.week - b.week);
    if (it.control.kind === 'rounds8') {
      const thisWeek = mine.find((r) => r.week === week);
      if (thisWeek && roundOf([thisWeek], it.key, week) === 'next_week') { out.push(thisWeek); continue; }
    }
    const last = [...mine].reverse().find((r) => r.status);
    if (last?.status === 'next_week') out.push(last);
  }
  return out.sort((a, b) => byKey.get(a.item_key)!.num - byKey.get(b.item_key)!.num);
}

// ── weekly log (pages 2–3) ─────────────────────────────────────────────────
export type QuizPass = { week: number; title: string; score: number; total: number };
export type WeekLog = {
  week: number;
  /** value: "38 h" (hours) · "10 h · solo" (rounds) · "2" with total 6 (items done that week / section total) */
  tallies: { label: string; value: string; total?: number; delta?: number }[];   // delta: done this week vs last week ("+2")
  review: string[];     // "18 AHU (17) — X missed low static switch", "quiz passed: HVAC 15/16"
  done: string[];       // "10 HVAC"
  focus: string[];      // next-week items
};
export function weekLog(def: TrainingBoardDef, rows: BoardRow[], week: number, quizzes: QuizPass[] = [], log: BoardLogRow[] = []): WeekLog {
  const wk = rows.filter((r) => r.week === week);
  const byKey = new Map(def.items.map((it) => [it.key, it]));
  const itemName = (key: string) => { const it = byKey.get(key); return it ? `${itemNum(it)} ${it.text}` : key; };
  // every change logged this week (user 2026-10-26) — "Oct 26 · 10 HVAC — score 2 → 3"; resets live on the Reset log tab;
  // anything set to next week is Focus only (user 2026-10-29), not Review
  const isNextLine = (l: BoardLogRow) => (l.field === 'status' && l.new === 'next_week') || (l.field === 'score' && gradeLabel(l.new) === 'R') || (l.field === 'note' && (l.new ?? '').startsWith(MARK_META.next_week.short + ' ')) || (l.field === 'value' && /\bnext_week\b/.test(l.new ?? ''));
  // entries written before the one-pill change carry a status line and a score line for the same click: show the grade line only
  const paired = (l: BoardLogRow) => l.field === 'status' && log.some((o) => o.field === 'score' && o.item_key === l.item_key && o.week === l.week && o.changed_on === l.changed_on);
  const changes = log.filter((l) => l.week === week && l.field !== 'reset' && byKey.has(l.item_key) && !isNextLine(l) && !paired(l)).sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((l) => `${fmtDay(l.changed_on)} · ${itemName(l.item_key)} — ${describeChange(l)}`);
  const noteLogged = new Set(log.filter((l) => l.week === week && l.field === 'note').map((l) => l.item_key));
  // every line carries the date it was saved ("Oct 24 · 10 HVAC — solo")
  const name = (r: BoardRow) => { const it = byKey.get(r.item_key); return `${fmtDay(r.entered_on)} · ${it ? `${itemNum(it)} ${it.text}` : r.item_key}`; };
  const tallies = def.tallies.map((t) => {
    const sec = def.sections.find((s) => s.key === t.section);
    if (t.hours) {
      const h = sec?.items.find((it) => it.control.kind === 'hours8');
      const v = h ? hoursOf(rows, h.key, week) : null;
      return { label: t.label, value: v == null ? '' : `${v} h` };
    }
    // the rounds item (PlantLog · building round) reports that week's "38 h · solo" instead of a count
    const rd = sec?.items.find((it) => it.control.kind === 'rounds8');
    if (rd) {
      const h = hoursOf(rows, rd.key, week); const ro = roundOf(rows, rd.key, week);
      return { label: t.label, value: [h == null ? '' : `${h} h`, ro ? ROUND_META[ro].label.toLowerCase() : ''].filter(Boolean).join(' · ') };
    }
    // accrued (user 2026-11-02): items of the section done by the end of this week / section total
    const upTo = rows.filter((r) => r.week <= week);
    const before = rows.filter((r) => r.week < week);
    const n = sec ? sec.items.filter((it) => itemDone(it, upTo)).length : 0;
    const prev = sec ? sec.items.filter((it) => itemDone(it, before)).length : 0;
    return { label: t.label, value: n ? String(n) : '', total: sec ? (sec.total || sec.items.length) : undefined, delta: n - prev };
  });
  const review = [
    // notes saved before the change log existed (no logged note line for them)
    ...wk.filter((r) => byKey.has(r.item_key) && !noteLogged.has(r.item_key)).sort((a, b) => (byKey.get(a.item_key)!.num - byKey.get(b.item_key)!.num)).flatMap((r) => notesOf(r).filter((n) => n.mark !== 'next_week').map((n) => `${name(r)} — ${noteText(n)}`)),
    ...changes,
    ...quizzes.filter((q) => q.week === week).map((q) => `quiz passed: ${q.title} ${q.score}/${q.total}`),
  ];
  // a solo round counts as done that week, a next-week round as focus
  const roundAs = (r: BoardRow): BoardStatus | null => { const it = byKey.get(r.item_key); if (it?.control.kind !== 'rounds8') return null; const ro = roundOf([r], r.item_key, r.week); return ro === 'solo' ? 'done' : ro === 'next_week' ? 'next_week' : null; };
  const list = (st: BoardStatus) => wk.filter((r) => byKey.has(r.item_key) && (r.status === st || roundAs(r) === st)).sort((a, b) => byKey.get(a.item_key)!.num - byKey.get(b.item_key)!.num)
    .map((r) => { const h = byKey.get(r.item_key)!.control.kind === 'rounds8' ? hoursOf(rows, r.item_key, r.week) : null; return h == null ? name(r) : `${name(r)} — ${h} h`; });
  // Focus carries forward (user 2026-11-04): everything still under review at the end of this week, "· since W5" when older
  const focus = reviewRowsAsOf(def, rows, week).map((r) => `${name(r)}${r.week < week ? ` · since W${r.week}` : ''}`);
  return { week, tallies, review, done: list('done'), focus };
}

// ── invite (page 4) ────────────────────────────────────────────────────────
export function inviteText(def: TrainingBoardDef, rows: BoardRow[], week: number, personName: string, changes: BoardLogRow[] = []): string {
  const log = weekLog(def, rows, week, [], changes);
  const wk = rows.filter((r) => r.week === week);
  const byKey = new Map(def.items.map((it) => [it.key, it]));
  const meta = rows.find((r) => r.item_key === META_INVITE && r.week === week)?.value ?? {};
  const when = typeof meta.when === 'string' ? meta.when : '';
  const title = typeof meta.title === 'string' && meta.title ? meta.title : `8-Week Review · W${week} · ${personName}`;
  // under review as of this week (set now or carried from an earlier week) — the same rows the log's Focus column lists
  const nextRows = reviewRowsAsOf(def, rows, week);
  const isNext = (r: BoardRow) => nextRows.some((n) => n.item_key === r.item_key);
  // Focus: the review items only, with their notes (user 2026-10-29: "set to next week → next week focus only")
  const noteStr = (r: BoardRow) => notesOf(r).map(noteText).join(' · ');
  const focus = nextRows.map((r) => { const it = byKey.get(r.item_key)!; const n = noteStr(r); return `${fmtDay(r.entered_on)} · ${itemNum(it)} ${it.text}${n ? ` — ${n}` : ''}${r.week < week ? ` · since W${r.week}` : ''}`; });
  // To do: the week's notes that still ask for something — unmarked or "missed" — on items not already on next week
  // (a note marked good / solo / learning is a review line, not a to-do)
  const isTodo = (n: BoardNote) => n.mark == null || n.mark === 'missed';
  const toDo = wk.filter((r) => !isNext(r) && byKey.has(r.item_key) && notesOf(r).some(isTodo))
    .sort((a, b) => byKey.get(a.item_key)!.num - byKey.get(b.item_key)!.num)
    .map((r) => { const it = byKey.get(r.item_key)!; return `${fmtDay(r.entered_on)} · ${itemNum(it)} ${it.text} — ${notesOf(r).filter(isTodo).map(noteText).join(' · ')}`; });
  const doneCum = boardProgress(def, rows.filter((r) => r.week <= week));
  const fields = def.inviteFields.length ? def.inviteFields : ['Title', 'When', 'Focus', 'To do', 'Review with Jie', 'Done'];
  const body: Record<string, string[]> = {
    [fields[0] ?? 'Title']: [title],
    [fields[1] ?? 'When']: [when],
    [fields[2] ?? 'Focus']: focus,
    [fields[3] ?? 'To do']: toDo,
    [fields[4] ?? 'Review with Jie']: [...log.done.map((d) => { const r = wk.find((x) => byKey.get(x.item_key) && `${fmtDay(x.entered_on)} · ${itemNum(byKey.get(x.item_key)!)} ${byKey.get(x.item_key)!.text}` === d); const n = r ? noteStr(r) : ''; return n ? `${d} — ${n}` : d; }), ...log.review.filter((r) => r.startsWith('quiz passed'))],
    [fields[5] ?? 'Done']: [`${doneCum.done} / ${doneCum.total} on the board`],
  };
  return fields.map((f) => {
    const lines = body[f] ?? [];
    if (lines.length <= 1) return `${f}: ${lines[0] ?? ''}`;
    return `${f}:\n${lines.map((l) => `  • ${l}`).join('\n')}`;
  }).join('\n\n');
}

/** Which program week a timestamp falls in (1..8, 0 before start, 9 after). */
export function weekOfDate(iso: string, startDate: string | null): number {
  if (!startDate) return 0;
  const start = new Date(startDate + 'T00:00:00').getTime();
  const d = new Date(iso).getTime();
  const days = Math.floor((d - start) / 86_400_000);
  if (days < 0) return 0;
  return Math.min(9, Math.floor(days / 7) + 1);
}
