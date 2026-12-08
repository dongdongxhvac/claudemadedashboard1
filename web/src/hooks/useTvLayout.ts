// Wall-screen layout switch (0138 / 0140 / 0142).
//
// A kiosk account's users.preferences.tv_layout decides which board the
// screen shows: 'tv' (the original board, "TV0"), 'tv2' ("Performance &
// Status" — performance · scheduling · status · compliance),
// 'tv3' (coverage in three sections 20/56/24, "Coverage" — display names
// per user 2026-10-11 / 10-13), 'tv4' ("OT Heat Map", 2026-10-14: TV3 with
// the OT coverage heat map in place of the PTO column) or 'rotate' (cycle the ENABLED boards every
// ROTATE_MINUTES on wall-clock slots). preferences.tv_layouts_off lists the
// boards the account may not show (0142) — rotate skips them and a fixed
// choice that is disabled falls back to the first enabled board. App.tsx's
// TvLayoutGate resolves it; the Admin page's Shop TV card sets both through
// the set_tv_layout / set_tv_layout_enabled RPCs; and the kiosk follows its
// own users row over realtime, so a flip on a phone reaches the wall within
// seconds without touching the Pi. The wall header shows the board's name
// and, when rotating, the countdown to the next flip (TvLayoutBadge).
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

export type TvLayout = 'tv' | 'tv2' | 'tv3' | 'tv4' | 'btv';
export type TvLayoutSetting = TvLayout | 'rotate';
/** A kiosk belongs to one site (its engineer_profiles.home_site_id) and can
 *  only show that site's boards (2026-12-08: Binney St got its own wall). */
export type TvSite = 'upark' | 'binney';

/** Default rotate interval; each kiosk may override it with
 *  preferences.tv_rotate_minutes (2..10, migration 0143). */
export const ROTATE_MINUTES = 5;
export const ROTATE_MINUTE_OPTIONS = [2, 3, 4, 5, 6, 7, 8, 9, 10];

/** preferences.tv_rotate_minutes → a valid interval (default when absent
 *  or out of range). */
export function parseRotateMinutes(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isInteger(n) && n >= 2 && n <= 10 ? n : ROTATE_MINUTES;
}

/** Display names (user 2026-10-11, renamed 2026-10-13; TV4 named 2026-10-14): the keys and
 *  URLs are unchanged. The wall header reads "UPark <name>"; the short
 *  form goes where space is tight — the rotate chip and the Shop TV card. */
export const TV_LAYOUT_LABELS: Record<TvLayout, string> = {
  tv:  'TV0',
  tv2: 'Performance & Status',
  tv3: 'Coverage',
  tv4: 'OT Heat Map',
  btv: 'Performance & Status',
};
export const TV_LAYOUT_SHORT: Record<TvLayout, string> = {
  tv:  'TV0',
  tv2: 'Perf & Status',
  tv3: 'Coverage',
  tv4: 'OT Heat Map',
  btv: 'Perf & Status',
};

/** The order rotate cycles through (disabled boards are skipped) — UPark's
 *  boards; kept under this name because every UPark call site uses it. */
export const TV_ROTATION_ORDER: TvLayout[] = ['tv', 'tv2', 'tv3', 'tv4'];

/** Each site's boards, in rotation order. The first is the site's default. */
export const TV_SITE_LAYOUTS: Record<TvSite, TvLayout[]> = {
  upark:  TV_ROTATION_ORDER,
  binney: ['btv'],
};
const ALL_TV_LAYOUTS: TvLayout[] = [...TV_SITE_LAYOUTS.upark, ...TV_SITE_LAYOUTS.binney];

export function isTvLayout(v: unknown): v is TvLayout {
  return typeof v === 'string' && (ALL_TV_LAYOUTS as string[]).includes(v);
}

/** The site whose wall a board belongs to. */
export function tvLayoutSite(l: TvLayout): TvSite {
  return TV_SITE_LAYOUTS.binney.includes(l) ? 'binney' : 'upark';
}

export const TV_LAYOUT_OPTIONS: { value: TvLayoutSetting; label: string; hint: string }[] = [
  { value: 'tv',     label: `${TV_LAYOUT_SHORT.tv} · original board`, hint: 'workload, BMS, equipment, projects, PTO, on-call, overtime' },
  { value: 'tv2',    label: `${TV_LAYOUT_SHORT.tv2} · 3×3 grid`, hint: 'performance · scheduling · status · compliance: workload, PMs/labor, buildings | heartbeats, winterization, chillers | weekly water-treatment + generator tests' },
  { value: 'tv3',    label: `${TV_LAYOUT_SHORT.tv3} · 20/56/24`, hint: 'PTO heat map + 7-day coverage 20%, every overtime post incl. yesterday 56%, on-call + LOTO 24%' },
  { value: 'tv4',    label: `${TV_LAYOUT_SHORT.tv4} · 20/56/24`, hint: 'OT coverage heat map 20%, every overtime post incl. yesterday 56%, on-call + LOTO 24%' },
  { value: 'rotate', label: 'Rotate', hint: 'cycle the enabled boards on the clock, at the interval chosen beside it' },
];
/** Binney St's choices on the Shop TV card (one board so far; Rotate is
 *  there for when a second one exists). */
export const BINNEY_TV_LAYOUT_OPTIONS: { value: TvLayoutSetting; label: string; hint: string }[] = [
  { value: 'btv',    label: `${TV_LAYOUT_SHORT.btv} · 3 columns`, hint: 'workload + PMs closed/labor | heartbeats & Plantlog, LOTO | cluster rounds, PTO + on-call' },
  { value: 'rotate', label: 'Rotate', hint: 'cycle the enabled boards on the clock, at the interval chosen beside it' },
];
export function tvLayoutOptions(site: TvSite) {
  return site === 'binney' ? BINNEY_TV_LAYOUT_OPTIONS : TV_LAYOUT_OPTIONS;
}

/** preferences.tv_layouts_off → the boards this account may not show. */
export function parseTvLayoutsOff(raw: unknown): TvLayout[] {
  if (!Array.isArray(raw)) return [];
  return ALL_TV_LAYOUTS.filter((l) => raw.includes(l));
}

/** Boards the account may show, in rotation order. Never empty: with
 *  everything disabled the site's first board still shows (a wall must
 *  show something). */
export function enabledTvLayouts(off: TvLayout[], site: TvSite = 'upark'): TvLayout[] {
  const all = TV_SITE_LAYOUTS[site];
  const on = all.filter((l) => !off.includes(l));
  return on.length > 0 ? on : [all[0]];
}

/** Milliseconds until the next rotate slot boundary. */
export function msToNextRotateFlip(now: Date = new Date(), minutes: number = ROTATE_MINUTES): number {
  const slotMs = minutes * 60_000;
  return slotMs - (now.getTime() % slotMs);
}

export const TV_LAYOUT_PATHS: Record<TvLayout, string> = {
  tv:  '/upark/tv',
  tv2: '/upark/tv2',
  tv3: '/upark/tv3',
  tv4: '/upark/tv4',
  btv: '/binney/tv',
};

/** The board a setting means right now. 'rotate' cycles the enabled boards
 *  on fixed wall-clock slots so every screen on 'rotate' shows the same
 *  board at the same time; a fixed choice that is disabled falls back to
 *  the first enabled board; anything unknown is the operations board. */
export function resolveTvLayout(
  setting: unknown,
  now: Date = new Date(),
  off: TvLayout[] = [],
  minutes: number = ROTATE_MINUTES,
  site: TvSite = 'upark',
): TvLayout {
  const enabled = enabledTvLayouts(off, site);
  if (setting === 'rotate') {
    const slot = Math.floor(now.getTime() / (minutes * 60_000));
    return enabled[slot % enabled.length];
  }
  // A fixed choice from another site's set (or none) is the site's default.
  const fixed: TvLayout = isTvLayout(setting) && tvLayoutSite(setting) === site ? setting : TV_SITE_LAYOUTS[site][0];
  return enabled.includes(fixed) ? fixed : enabled[0];
}

/** The board rotate shows after `current` (for the header's "next … in
 *  m:ss"): the next enabled board in rotation order, wrapping. Relative to
 *  the board on screen rather than the clock, so it can never name the
 *  board already showing while two or more are on. */
export function nextRotateLayout(current: TvLayout, off: TvLayout[] = []): TvLayout {
  const enabled = enabledTvLayouts(off, tvLayoutSite(current));
  const idx = enabled.indexOf(current);
  return enabled[(idx + 1) % enabled.length];
}

export type TvKiosk = {
  id: string;
  full_name: string;
  email: string | null;
  active: boolean;
  layout: TvLayoutSetting;
  /** Boards this account may not show (0142). */
  off: TvLayout[];
  /** Rotate interval in minutes, 2..10 (0143). */
  rotateMinutes: number;
  /** The site the kiosk is homed at (NULL home site = UPark). */
  site: TvSite;
};

const KIOSKS_KEY = ['tv_kiosks'];

/** Every tv-role account and its current layout setting. */
export function useTvKiosks() {
  return useQuery({
    queryKey: KIOSKS_KEY,
    queryFn: async (): Promise<TvKiosk[]> => {
      const [usersRes, sitesRes] = await Promise.all([
        supabase
          .from('users')
          .select('id, full_name, email, active, preferences, engineer_profiles(home_site_id)')
          .eq('role', 'tv')
          .order('full_name'),
        supabase.from('sites').select('id, code'),
      ]);
      if (usersRes.error) throw usersRes.error;
      if (sitesRes.error) throw sitesRes.error;
      const binneyId = (sitesRes.data ?? []).find((s) => s.code === 'binney')?.id ?? null;
      type Ep = { home_site_id: string | null };
      return (usersRes.data ?? []).map((r) => {
        const prefs = r.preferences as Record<string, unknown> | null;
        const epRaw = (r as unknown as { engineer_profiles: Ep | Ep[] | null }).engineer_profiles;
        const ep = Array.isArray(epRaw) ? epRaw[0] : epRaw;
        const site: TvSite = binneyId !== null && ep?.home_site_id === binneyId ? 'binney' : 'upark';
        const raw = prefs?.tv_layout;
        const layout: TvLayoutSetting = raw === 'rotate'
          ? 'rotate'
          : isTvLayout(raw) && tvLayoutSite(raw) === site ? raw : TV_SITE_LAYOUTS[site][0];
        return {
          id: r.id, full_name: r.full_name, email: r.email, active: r.active, layout,
          off: parseTvLayoutsOff(prefs?.tv_layouts_off),
          rotateMinutes: parseRotateMinutes(prefs?.tv_rotate_minutes),
          site,
        };
      });
    },
    staleTime: 30_000,
  });
}

export function useSetTvLayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { user_id: string; layout: TvLayoutSetting }) => {
      const { error } = await supabase.rpc('set_tv_layout', {
        p_user_id: input.user_id,
        p_layout:  input.layout,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KIOSKS_KEY }),
  });
}

/** Enable / disable one board for a kiosk account (0142). */
export function useSetTvLayoutEnabled() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { user_id: string; layout: TvLayout; enabled: boolean }) => {
      const { error } = await supabase.rpc('set_tv_layout_enabled', {
        p_user_id: input.user_id,
        p_layout:  input.layout,
        p_enabled: input.enabled,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KIOSKS_KEY }),
  });
}

/** Set a kiosk account's rotate interval, 2..10 minutes (0143). */
export function useSetTvRotateMinutes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { user_id: string; minutes: number }) => {
      const { error } = await supabase.rpc('set_tv_rotate_minutes', {
        p_user_id: input.user_id,
        p_minutes: input.minutes,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KIOSKS_KEY }),
  });
}

/** Kiosk side: re-read `me` when this account's users row changes, so a
 *  layout flip from the admin page lands on the wall without a reload. */
export function useTvLayoutLive(userId: string | null | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`tv-layout-${userId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'users', filter: `id=eq.${userId}` },
        () => { qc.invalidateQueries({ queryKey: ['me'] }); },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [qc, userId]);
}

/** Ticks once a minute — enough for the rotate slots to flip on time (every
 *  interval is a whole number of minutes, so slot boundaries fall on minute
 *  boundaries). */
export function useMinuteTick(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}
