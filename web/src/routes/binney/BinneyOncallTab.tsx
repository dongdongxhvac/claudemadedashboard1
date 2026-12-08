// Binney St admin › On-call — the managers' "ON CALL thru …" sheet, editable.
// One row per week (Wednesday to Wednesday), two people per week. Stored as
// one jsonb document in site_reference ('binney', 'oncall', migration 0172);
// the wall (/binney/tv) reads it for the header and the PTO · on-call tile.
import { useState } from 'react';
import { localISODate, addDays } from '../../lib/dashboard';
import { type BinneyOncall, type BinneyOncallWeek, oncallAround, resolveName } from '../../lib/binneyRounds';
import { useSiteReference, useUpsertSiteReference } from './hooks/useBinneyOps';
import { useBinneyClusterIndex } from './hooks/useBinneyClusterIndex';
import { EngineerSelect, SmallBtn, Stamp } from './BinneyUi';
import { ClusterBadge } from './ClusterBadge';

const fmt = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

export function BinneyOncallTab({ canEdit }: { canEdit: boolean }) {
  const q = useSiteReference<BinneyOncall>('oncall');
  const upsert = useUpsertSiteReference();
  const idx = useBinneyClusterIndex();
  const [draft, setDraft] = useState<BinneyOncallWeek[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const saved = q.data?.value?.weeks ?? [];
  const weeks = draft ?? saved;
  const todayIso = localISODate(new Date());
  const { current } = oncallAround({ weeks: saved }, todayIso);
  const personOf = (name: string) => resolveName(name, idx.people) ?? null;
  const byId = new Map(idx.people.map((p) => [p.user_id, p]));

  const setName = (i: number, slot: number, userId: string) =>
    setDraft((prev) => {
      const next = (prev ?? saved).map((w) => ({ ...w, names: [...w.names] }));
      next[i].names[slot] = byId.get(userId)?.full_name ?? '';
      return next;
    });
  const addWeek = () =>
    setDraft((prev) => {
      const list = (prev ?? saved).map((w) => ({ ...w, names: [...w.names] }));
      const last = list[list.length - 1];
      // The next Wednesday-to-Wednesday week after the last one (or from this week's Wednesday).
      const today = new Date();
      const wed = addDays(today, (3 - today.getDay() + 7) % 7);
      const start = last ? last.end : localISODate(wed);
      const end = localISODate(addDays(new Date(start + 'T00:00:00'), 7));
      return [...list, { start, end, names: ['', ''] }];
    });
  const removeWeek = (i: number) => setDraft((prev) => (prev ?? saved).filter((_, j) => j !== i));

  const save = async () => {
    if (!draft) return;
    setErr(null);
    try {
      const clean = draft
        .map((w) => ({ ...w, names: w.names.map((n) => n.trim()).filter(Boolean) }))
        .sort((a, b) => a.start.localeCompare(b.start));
      await upsert.mutateAsync({ key: 'oncall', value: { weeks: clean } });
      setDraft(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <section className="t-card">
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-2">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2 className="t-section-title">On-call</h2>
          {!draft && <Stamp iso={q.data?.updated_at} />}
          <span className="t-small t-muted">two people per week · changes on Wednesday · shown on the Binney wall screen</span>
        </div>
        {canEdit && (
          <div className="flex items-center gap-1">
            {draft ? (
              <>
                <SmallBtn onClick={addWeek} disabled={upsert.isPending}>+ week</SmallBtn>
                <SmallBtn onClick={() => { setDraft(null); setErr(null); }} disabled={upsert.isPending}>Cancel</SmallBtn>
                <SmallBtn onClick={() => void save()} disabled={upsert.isPending} primary>{upsert.isPending ? 'Saving…' : 'Save on-call'}</SmallBtn>
              </>
            ) : (
              <SmallBtn onClick={() => setDraft(saved.map((w) => ({ ...w, names: [...w.names] })))}>Edit</SmallBtn>
            )}
          </div>
        )}
      </div>
      {err && <p className="t-small t-danger mb-2">{err}</p>}
      {q.isLoading ? (
        <p className="t-small t-muted">Loading…</p>
      ) : weeks.length === 0 ? (
        <p className="t-small t-muted">No on-call weeks yet.{canEdit ? ' Use Edit, then + week.' : ''}</p>
      ) : (
        <table className="t-text border-collapse" style={{ minWidth: 560 }}>
          <thead>
            <tr className="text-left t-small t-muted uppercase tracking-wider border-b" style={{ borderColor: 'var(--color-border)' }}>
              <th className="py-1 pr-4">From (Wed)</th>
              <th className="py-1 pr-4">To (Wed)</th>
              <th className="py-1 pr-4">On call</th>
              <th className="py-1 pr-4">On call</th>
              <th className="py-1" />
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => {
              const now = !draft && current?.start === w.start;
              const past = w.end <= todayIso;
              return (
                <tr key={`${w.start}-${i}`} className="border-b" style={{ borderColor: 'var(--color-border-soft)', opacity: past ? 0.5 : 1, background: now ? 'rgba(220,38,38,0.07)' : undefined }}>
                  <td className="py-1 pr-4 t-small whitespace-nowrap">{fmt(w.start)}</td>
                  <td className="py-1 pr-4 t-small whitespace-nowrap">{fmt(w.end)}</td>
                  {[0, 1].map((slot) => {
                    const name = w.names[slot] ?? '';
                    const p = name ? personOf(name) : null;
                    return (
                      <td key={slot} className="py-1 pr-4" style={{ minWidth: 190 }}>
                        {draft ? (
                          <EngineerSelect
                            value={p?.user_id ?? ''} people={idx.people} showCrew={false}
                            heading={`On call ${fmt(w.start)} · person ${slot + 1}`}
                            onChange={(id) => setName(i, slot, id)}
                          />
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <span style={p?.cluster_role === 'floater' ? { background: 'rgba(250, 204, 21, 0.45)', padding: '0 3px', borderRadius: 2 } : undefined}>
                              {p?.full_name ?? (name || '—')}
                            </span>
                            <ClusterBadge cluster={p?.cluster} role={p?.cluster_role} size={12} />
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-1 t-small whitespace-nowrap">
                    {now && <span className="t-danger" style={{ fontWeight: 700 }}>on call now</span>}
                    {draft && <SmallBtn onClick={() => removeWeek(i)} danger>remove</SmallBtn>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="t-small t-muted mt-2">Highlighted names are floaters, as on the managers' sheet.</p>
    </section>
  );
}
