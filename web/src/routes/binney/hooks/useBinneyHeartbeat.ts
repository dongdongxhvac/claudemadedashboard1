// Binney St BMS heartbeat reports (bms_heartbeat_reports, 0173): the last few
// "Daily Heartbeat Report" emails, newest first. The rules that turn them
// into a board are in lib/bmsHeartbeatReport.ts.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabase';
import { HEARTBEAT_HISTORY, type HeartbeatReport } from '../../../lib/bmsHeartbeatReport';

const COLUMNS = 'gmail_msg_id, site_code, report_at_utc, received_at_utc, results';

export function useBinneyHeartbeatReports() {
  return useQuery({
    queryKey: ['binney_bms_heartbeat_reports'],
    queryFn: async (): Promise<HeartbeatReport[]> => {
      const { data, error } = await supabase
        .from('bms_heartbeat_reports')
        .select(COLUMNS)
        .eq('site_code', 'binney')
        .order('report_at_utc', { ascending: false })
        .limit(HEARTBEAT_HISTORY);
      if (error) throw error;
      return (data ?? []) as HeartbeatReport[];
    },
    staleTime: 60_000,
    // One report a day; the manager page should still pick it up unprompted.
    refetchInterval: 5 * 60_000,
  });
}

/** Every report of the last `days` days, for the look-back log. One report a
 *  day, so even a year stays under PostgREST's 1000-row page. Only fetched
 *  while the log is open. */
export function useBinneyHeartbeatLog(days: number, enabled: boolean) {
  return useQuery({
    queryKey: ['binney_bms_heartbeat_log', days],
    enabled,
    queryFn: async (): Promise<HeartbeatReport[]> => {
      const since = new Date(Date.now() - (days + 1) * 86_400_000).toISOString();
      const { data, error } = await supabase
        .from('bms_heartbeat_reports')
        .select(COLUMNS)
        .eq('site_code', 'binney')
        .gte('report_at_utc', since)
        .order('report_at_utc', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as HeartbeatReport[];
    },
    staleTime: 5 * 60_000,
  });
}
