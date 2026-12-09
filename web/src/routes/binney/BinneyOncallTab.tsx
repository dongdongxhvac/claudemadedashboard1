// Binney St admin › On-call — the managers' "ON CALL thru …" sheet.
// One row per week (Wednesday to Wednesday), two people per week, stored as
// one jsonb document in site_reference ('binney', 'oncall', migration 0172);
// the wall (/binney/tv) reads it for the header and the PTO · on-call tile.
//
// Changes (user 2026-12-09, modelled on UPark's Temp Coverage tab): swap two
// weeks, cover someone's whole week, or cover some days. They are laid OVER
// the list (`changes` in the same document) — the list is not rewritten, so
// the original name stays in its row, crossed out, with who has it now.
// "Edit list" is still there for retyping the sheet itself. ★ = lead.
import { useMemo, useState, type ReactNode } from 'react';
import { localISODate, addDays } from '../../lib/dashboard';
import {
  type BinneyOncall, type BinneyOncallChange, type BinneyOncallWeek,
  inputStyle, isoAddDays, oncallOn, oncallOrphanChanges, oncallWeekView,
} from '../../lib/binneyRounds';
import { useMe } from '../../hooks/useMe';
import { useSiteReference, useUpsertSiteReference } from './hooks/useBinneyOps';
import { useBinneyClusterIndex, type ClusterIndex } from './hooks/useBinneyClusterIndex';
import { EngineerSelect, SmallBtn, Stamp } from './BinneyUi';
import { ClusterBadge } from './ClusterBadge';

type Mode = null | 'swap' | 'week' | 'days' | 'list';

const day = (iso: string) => new Date(iso + 'T00:00:00');
const fmtLong = (iso: string) => day(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const fmtMd = (iso: string) => day(iso).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
const fmtDay = (iso: string) => day(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' });
const fmtWeek = (w: { start: string; end: string }) => `${fmtMd(w.start)}–${fmtMd(w.end)}`;
const fmtDays = (a: string, b: string) => (a === b ? fmtDay(a) : `${fmtDay(a)} – ${fmtDay(b)}`);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A name with its ★ (lead) and cluster badge; `strike` = the original name a change replaced. */
function Who({ name, idx, strike }: { name: string; idx: ClusterIndex; strike?: boolean }) {
  const p = name ? idx.resolve(name) : null;
  return (
    <span className="inline-flex items-center gap-1" style={strike ? { opacity: 0.55 } : undefined}>
      {p?.is_lead && <span title="Lead" style={{ color: '#d97706' }}>★</span>}
      <span style={strike ? { textDecoration: 'line-through' } : undefined}>{p?.full_name ?? (name || '—')}</span>
      {!strike && <ClusterBadge cluster={p?.cluster} role={p?.cluster_role} size={12} />}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="t-small t-muted uppercase tracking-wider block mb-1">{label}</span>
      {children}
    </label>
  );
}

export function BinneyOncallTab({ canEdit }: { canEdit: boolean }) {
  const q = useSiteReference<BinneyOncall>('oncall');
  const upsert = useUpsertSiteReference();
  const idx = useBinneyClusterIndex();
  const me = useMe().data;
  const [mode, setMode] = useState<Mode>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  // Change forms
  const [slotA, setSlotA] = useState('');
  const [slotB, setSlotB] = useState('');
  const [coverId, setCoverId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [forName, setForName] = useState('');
  const [reason, setReason] = useState('');
  // List editor
  const [draft, setDraft] = useState<BinneyOncallWeek[] | null>(null);

  const doc: BinneyOncall = useMemo(
    () => ({ weeks: q.data?.value?.weeks ?? [], changes: q.data?.value?.changes ?? [] }),
    [q.data],
  );
  const todayIso = localISODate(new Date());
  const weeks = useMemo(() => [...doc.weeks].sort((a, b) => a.start.localeCompare(b.start)), [doc.weeks]);
  const views = useMemo(() => weeks.map((w) => ({ week: w, slots: oncallWeekView(doc, w) })), [doc, weeks]);
  const now = oncallOn(doc, todayIso);
  const orphans = useMemo(() => new Set(oncallOrphanChanges(doc).map((c) => c.id)), [doc]);
  const byId = useMemo(() => new Map(idx.people.map((p) => [p.user_id, p])), [idx.people]);
  const full = (name: string) => idx.resolve(name)?.full_name ?? name;

  // Slots a week change can be laid on: this week onward, not already changed.
  const openSlots = views
    .filter((v) => v.week.end > todayIso)
    .flatMap((v) => v.slots.map((s, i) => ({ key: `${v.week.start}|${i}`, week: v.week, slot: s })))
    .filter((o) => !o.slot.weekChange && o.slot.original);
  const slotOf = (key: string) => openSlots.find((o) => o.key === key) ?? null;

  // Day cover: who holds on-call somewhere in the chosen range.
  const rangeHolders = useMemo(() => {
    if (!from || !to || to < from) return [];
    const names: string[] = [];
    for (const v of views) {
      if (!(from < v.week.end && to >= v.week.start)) continue;
      for (const s of v.slots) if (s.holder && !names.some((n) => same(n, s.holder))) names.push(s.holder);
    }
    return names;
  }, [views, from, to]);

  const reset = () => {
    setMode(null); setErr(null); setSlotA(''); setSlotB(''); setCoverId(''); setFrom(''); setTo(''); setForName(''); setReason(''); setDraft(null);
  };
  const open = (m: Mode) => {
    reset();
    setMode(m);
    if (m === 'list') setDraft(weeks.map((w) => ({ ...w, names: [...w.names] })));
    if (m === 'days') { setFrom(todayIso); setTo(todayIso); }
  };

  const write = async (next: BinneyOncall) => {
    setErr(null);
    try {
      await upsert.mutateAsync({ key: 'oncall', value: next });
      reset();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const stamp = (c: Omit<BinneyOncallChange, 'id' | 'created_at' | 'created_by' | 'reason'>): BinneyOncallChange => ({
    ...c, id: crypto.randomUUID(), reason: reason.trim() || null,
    created_at: new Date().toISOString(), created_by: me?.full_name ?? null,
  });
  const addChanges = (list: BinneyOncallChange[]) => write({ weeks: doc.weeks, changes: [...(doc.changes ?? []), ...list] });

  const saveSwap = () => {
    const a = slotOf(slotA); const b = slotOf(slotB);
    if (!a || !b) return setErr('Pick both weeks.');
    if (a.week.start === b.week.start) return setErr('Pick two different weeks.');
    if (same(a.slot.original, b.slot.original)) return setErr('Pick two different people.');
    const clash = (w: BinneyOncallWeek, name: string, skip: string) =>
      oncallWeekView(doc, w).some((s) => !same(s.original, skip) && same(s.holder, name));
    if (clash(b.week, a.slot.original, b.slot.original)) return setErr(`${full(a.slot.original)} is already on call ${fmtWeek(b.week)}.`);
    if (clash(a.week, b.slot.original, a.slot.original)) return setErr(`${full(b.slot.original)} is already on call ${fmtWeek(a.week)}.`);
    const swap_id = crypto.randomUUID();
    return void addChanges([
      stamp({ kind: 'week', original: a.slot.original, cover: full(b.slot.original), starts_on: a.week.start, ends_on: isoAddDays(a.week.end, -1), swap_id }),
      stamp({ kind: 'week', original: b.slot.original, cover: full(a.slot.original), starts_on: b.week.start, ends_on: isoAddDays(b.week.end, -1), swap_id }),
    ]);
  };
  const saveWeek = () => {
    const a = slotOf(slotA); const cover = byId.get(coverId);
    if (!a) return setErr('Pick the week to cover.');
    if (!cover) return setErr('Pick who covers it.');
    if (same(cover.full_name, full(a.slot.original))) return setErr('That is the same person.');
    if (oncallWeekView(doc, a.week).some((s) => same(full(s.holder), cover.full_name))) return setErr(`${cover.full_name} is already on call ${fmtWeek(a.week)}.`);
    return void addChanges([stamp({ kind: 'week', original: a.slot.original, cover: cover.full_name, starts_on: a.week.start, ends_on: isoAddDays(a.week.end, -1), swap_id: null })]);
  };
  const saveDays = () => {
    const cover = byId.get(coverId);
    if (!from || !to) return setErr('Pick the days.');
    if (to < from) return setErr('The last day is before the first.');
    if (!forName) return setErr('Pick who is being covered.');
    if (!cover) return setErr('Pick who covers.');
    if (same(cover.full_name, full(forName))) return setErr('That is the same person.');
    return void addChanges([stamp({ kind: 'days', original: forName, cover: cover.full_name, starts_on: from, ends_on: to, swap_id: null })]);
  };
  const removeChange = (c: BinneyOncallChange) => {
    if (!window.confirm(c.swap_id ? 'Undo this swap? Both weeks go back to the list.' : 'Remove this cover?')) return;
    void write({ weeks: doc.weeks, changes: (doc.changes ?? []).filter((x) => (c.swap_id ? x.swap_id !== c.swap_id : x.id !== c.id)) });
  };

  // ── list editor (the sheet itself) ──
  const setName = (i: number, slot: number, userId: string) =>
    setDraft((prev) => {
      const next = (prev ?? []).map((w) => ({ ...w, names: [...w.names] }));
      next[i].names[slot] = byId.get(userId)?.full_name ?? '';
      return next;
    });
  const addWeek = () =>
    setDraft((prev) => {
      const list = (prev ?? []).map((w) => ({ ...w, names: [...w.names] }));
      const last = list[list.length - 1];
      const today = new Date();
      const start = last ? last.end : localISODate(addDays(today, (3 - today.getDay() + 7) % 7));
      return [...list, { start, end: isoAddDays(start, 7), names: ['', ''] }];
    });
  const saveList = () => {
    if (!draft) return;
    const clean = draft
      .map((w) => ({ ...w, names: w.names.map((n) => n.trim()).filter(Boolean) }))
      .sort((a, b) => a.start.localeCompare(b.start));
    void write({ weeks: clean, changes: doc.changes ?? [] });
  };

  // ── changes log: one line per swap / cover ──
  const log = useMemo(() => {
    const seen = new Set<string>();
    const lines: { key: string; first: BinneyOncallChange; pair: BinneyOncallChange | null; ends: string }[] = [];
    for (const c of [...(doc.changes ?? [])].sort((a, b) => a.starts_on.localeCompare(b.starts_on))) {
      if (seen.has(c.id)) continue;
      const pair = c.swap_id ? (doc.changes ?? []).find((x) => x.swap_id === c.swap_id && x.id !== c.id) ?? null : null;
      seen.add(c.id); if (pair) seen.add(pair.id);
      lines.push({ key: c.id, first: c, pair, ends: pair && pair.ends_on > c.ends_on ? pair.ends_on : c.ends_on });
    }
    return lines;
  }, [doc.changes]);

  const pastCount = views.filter((v) => v.week.end <= todayIso).length;
  const shown = showPast ? views : views.filter((v) => v.week.end > todayIso);
  const busy = upsert.isPending;
  const sel = 't-text border rounded px-2 py-1 w-full';

  return (
    <section className="t-card">
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-2">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2 className="t-section-title">On-call</h2>
          {!mode && <Stamp iso={q.data?.updated_at} />}
          <span className="t-small t-muted">two people per week · changes on Wednesday · shown on the Binney wall screen · <span style={{ color: '#d97706' }}>★</span> lead</span>
        </div>
        {canEdit && !mode && (
          <div className="flex items-center gap-1 flex-wrap">
            <SmallBtn onClick={() => open('swap')} title="Two people trade their weeks">⇄ Swap weeks</SmallBtn>
            <SmallBtn onClick={() => open('week')} title="Someone takes a whole week, nothing traded back">Cover a week</SmallBtn>
            <SmallBtn onClick={() => open('days')} title="Someone stands in for a day or a few days">Cover days</SmallBtn>
            <SmallBtn onClick={() => open('list')} title="Retype the sheet itself">Edit list</SmallBtn>
          </div>
        )}
      </div>

      {!mode && now.week && (
        <p className="t-text mb-2">
          <span className="t-small t-muted uppercase tracking-wider mr-2">On call now</span>
          {now.people.map((p, i) => (
            <span key={i} className="mr-3 inline-flex items-baseline gap-1">
              <b><Who name={p.name} idx={idx} /></b>
              {p.changed && <span className="t-small t-muted">for <Who name={p.original} idx={idx} strike /></span>}
            </span>
          ))}
        </p>
      )}
      {err && <p className="t-small t-danger mb-2">{err}</p>}

      {(mode === 'swap' || mode === 'week' || mode === 'days') && (
        <div className="border rounded p-3 mb-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
          <h3 className="t-section-title mb-1">
            {mode === 'swap' ? 'Swap weeks' : mode === 'week' ? 'Cover a week' : 'Cover days'}
          </h3>
          <p className="t-small t-muted mb-2">
            {mode === 'swap' && 'Two people trade weeks: each takes the other’s. The list keeps both original names, crossed out.'}
            {mode === 'week' && 'One person takes someone’s whole week. Nothing is traded back.'}
            {mode === 'days' && 'One person stands in for a day or a few days. The week stays with whoever has it.'}
          </p>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
            {mode !== 'days' && (
              <Field label={mode === 'swap' ? 'Week A' : 'Week to cover'}>
                <select className={sel} style={inputStyle} value={slotA} onChange={(e) => setSlotA(e.target.value)}>
                  <option value="">—</option>
                  {openSlots.map((o) => <option key={o.key} value={o.key}>{fmtWeek(o.week)} · {full(o.slot.original)}</option>)}
                </select>
              </Field>
            )}
            {mode === 'swap' && (
              <Field label="Week B">
                <select className={sel} style={inputStyle} value={slotB} onChange={(e) => setSlotB(e.target.value)}>
                  <option value="">—</option>
                  {openSlots.filter((o) => o.key !== slotA).map((o) => <option key={o.key} value={o.key}>{fmtWeek(o.week)} · {full(o.slot.original)}</option>)}
                </select>
              </Field>
            )}
            {mode === 'days' && (
              <>
                <Field label="First day">
                  <input type="date" className={sel} style={inputStyle} value={from}
                    onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); setForName(''); }} />
                </Field>
                <Field label="Last day">
                  <input type="date" className={sel} style={inputStyle} value={to} min={from || undefined}
                    onChange={(e) => { setTo(e.target.value); setForName(''); }} />
                </Field>
                <Field label="Covering for">
                  <select className={sel} style={inputStyle} value={forName} onChange={(e) => setForName(e.target.value)}>
                    <option value="">{rangeHolders.length ? '—' : 'nobody on the list those days'}</option>
                    {rangeHolders.map((n) => <option key={n} value={n}>{full(n)}</option>)}
                  </select>
                </Field>
              </>
            )}
            {mode !== 'swap' && (
              <Field label="Covered by">
                <EngineerSelect value={coverId} people={idx.people} showCrew heading="Who covers" onChange={setCoverId} />
              </Field>
            )}
            <Field label="Reason (optional)">
              <input className={sel} style={inputStyle} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. vacation, doctor appt" />
            </Field>
          </div>
          <div className="flex items-center gap-1 mt-3">
            <SmallBtn primary disabled={busy} onClick={mode === 'swap' ? saveSwap : mode === 'week' ? saveWeek : saveDays}>
              {busy ? 'Saving…' : mode === 'swap' ? 'Swap' : 'Save cover'}
            </SmallBtn>
            <SmallBtn disabled={busy} onClick={reset}>Cancel</SmallBtn>
          </div>
        </div>
      )}

      {mode === 'list' && draft ? (
        <>
          <div className="flex items-center gap-1 mb-2 flex-wrap">
            <SmallBtn onClick={addWeek} disabled={busy}>+ week</SmallBtn>
            <SmallBtn onClick={reset} disabled={busy}>Cancel</SmallBtn>
            <SmallBtn onClick={saveList} disabled={busy} primary>{busy ? 'Saving…' : 'Save list'}</SmallBtn>
            <span className="t-small t-muted ml-2">This retypes the sheet. For a swap or a cover use the buttons instead — they keep the original name on the list.</span>
          </div>
          <table className="t-text border-collapse" style={{ minWidth: 560 }}>
            <tbody>
              {draft.map((w, i) => (
                <tr key={`${w.start}-${i}`} className="border-b" style={{ borderColor: 'var(--color-border-soft)' }}>
                  <td className="py-1 pr-4 t-small whitespace-nowrap">{fmtLong(w.start)}</td>
                  <td className="py-1 pr-4 t-small whitespace-nowrap">{fmtLong(w.end)}</td>
                  {[0, 1].map((slot) => (
                    <td key={slot} className="py-1 pr-4" style={{ minWidth: 190 }}>
                      <EngineerSelect
                        value={idx.resolve(w.names[slot] ?? '')?.user_id ?? ''} people={idx.people} showCrew={false}
                        heading={`On call ${fmtLong(w.start)} · person ${slot + 1}`}
                        onChange={(id) => setName(i, slot, id)}
                      />
                    </td>
                  ))}
                  <td className="py-1"><SmallBtn danger onClick={() => setDraft((p) => (p ?? []).filter((_, j) => j !== i))}>remove</SmallBtn></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : q.isLoading ? (
        <p className="t-small t-muted">Loading…</p>
      ) : weeks.length === 0 ? (
        <p className="t-small t-muted">No on-call weeks yet.{canEdit ? ' Use Edit list, then + week.' : ''}</p>
      ) : (
        <>
          <table className="t-text border-collapse" style={{ minWidth: 620 }}>
            <thead>
              <tr className="text-left t-small t-muted uppercase tracking-wider border-b" style={{ borderColor: 'var(--color-border)' }}>
                <th className="py-1 pr-4">Week (Wed – Wed)</th>
                <th className="py-1 pr-6">On call</th>
                <th className="py-1 pr-4">On call</th>
                <th className="py-1" />
              </tr>
            </thead>
            <tbody>
              {shown.map(({ week: w, slots }) => {
                const isNow = now.week?.start === w.start;
                const past = w.end <= todayIso;
                return (
                  <tr key={w.start} className="border-b align-top" style={{ borderColor: 'var(--color-border-soft)', opacity: past ? 0.5 : 1, background: isNow ? 'rgba(220,38,38,0.07)' : undefined }}>
                    <td className="py-1 pr-4 t-small whitespace-nowrap">{fmtLong(w.start)} – {fmtMd(w.end)}</td>
                    {[0, 1].map((i) => {
                      const s = slots[i];
                      if (!s) return <td key={i} className="py-1 pr-6">—</td>;
                      return (
                        <td key={i} className="py-1 pr-6" style={{ minWidth: 220 }}>
                          {s.weekChange ? (
                            <span className="inline-flex items-baseline gap-1 flex-wrap">
                              <Who name={s.original} idx={idx} strike />
                              <span className="t-muted">{s.weekChange.swap_id ? '⇄' : '→'}</span>
                              <b><Who name={s.holder} idx={idx} /></b>
                              <span className="t-small t-muted">{s.weekChange.swap_id ? 'swap' : 'cover'}</span>
                            </span>
                          ) : (
                            <Who name={s.original} idx={idx} />
                          )}
                          {s.dayChanges.map((c) => (
                            <div key={c.id} className="t-small" style={{ color: 'var(--color-text-muted)' }}>
                              {fmtDays(c.starts_on < w.start ? w.start : c.starts_on, c.ends_on >= w.end ? isoAddDays(w.end, -1) : c.ends_on)}:{' '}
                              <b style={{ color: 'var(--color-text)' }}><Who name={c.cover} idx={idx} /></b> covers
                            </div>
                          ))}
                        </td>
                      );
                    })}
                    <td className="py-1 t-small whitespace-nowrap">{isNow && <span className="t-danger" style={{ fontWeight: 700 }}>on call now</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {pastCount > 0 && (
            <button type="button" className="t-small t-accent hover:underline mt-1" onClick={() => setShowPast((v) => !v)}>
              {showPast ? 'hide past weeks' : `show ${pastCount} past week${pastCount === 1 ? '' : 's'}`}
            </button>
          )}

          <h3 className="t-section-title mt-4 mb-1">Swaps and covers</h3>
          {log.length === 0 ? (
            <p className="t-small t-muted">None. The list above is as the sheet has it.</p>
          ) : (
            <table className="t-text border-collapse" style={{ minWidth: 620 }}>
              <thead>
                <tr className="text-left t-small t-muted uppercase tracking-wider border-b" style={{ borderColor: 'var(--color-border)' }}>
                  <th className="py-1 pr-4">Kind</th>
                  <th className="py-1 pr-4">When</th>
                  <th className="py-1 pr-4">Change</th>
                  <th className="py-1 pr-4">Reason</th>
                  <th className="py-1 pr-4">Entered</th>
                  <th className="py-1" />
                </tr>
              </thead>
              <tbody>
                {log.map(({ key, first: c, pair, ends }) => {
                  const dead = orphans.has(c.id) && (!pair || orphans.has(pair.id));
                  const wk = (x: BinneyOncallChange) => `${fmtMd(x.starts_on)}–${fmtMd(isoAddDays(x.ends_on, 1))}`;
                  return (
                    <tr key={key} className="border-b align-top" style={{ borderColor: 'var(--color-border-soft)', opacity: ends < todayIso || dead ? 0.5 : 1 }}>
                      <td className="py-1 pr-4 t-small whitespace-nowrap">{pair ? '⇄ swap' : c.kind === 'week' ? 'week cover' : 'day cover'}</td>
                      <td className="py-1 pr-4 t-small whitespace-nowrap">
                        {pair ? `${wk(c)} ⇄ ${wk(pair)}` : c.kind === 'week' ? wk(c) : fmtDays(c.starts_on, c.ends_on)}
                      </td>
                      <td className="py-1 pr-4">
                        {pair ? (
                          <span><Who name={c.original} idx={idx} /> ⇄ <Who name={pair.original} idx={idx} /></span>
                        ) : (
                          <span><Who name={c.cover} idx={idx} /> covers <Who name={c.original} idx={idx} /></span>
                        )}
                        {dead && <span className="t-small t-danger ml-2">not in effect — the list changed</span>}
                      </td>
                      <td className="py-1 pr-4 t-small">{c.reason ?? ''}</td>
                      <td className="py-1 pr-4 t-small t-muted whitespace-nowrap">
                        {new Date(c.created_at).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })}{c.created_by ? ` · ${c.created_by}` : ''}
                      </td>
                      <td className="py-1">{canEdit && !mode && <SmallBtn danger disabled={busy} onClick={() => removeChange(c)}>undo</SmallBtn>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
