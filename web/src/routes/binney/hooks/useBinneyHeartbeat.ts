// Binney St BMS heartbeat reports (bms_heartbeat_reports, 0173): the last few
// "Daily Heartbeat Report" emails, newest first. The rules that turn them
// into a board are in lib/bmsHeartbeatReport.ts.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabase';
import { HEARTBEAT_HISTORY, type HeartbeatReport } from '../../../lib/bmsHeartbeatReport';

export function useBinneyHeartbeatReports() {
  return useQuery({
    queryKey: ['binney_bms_heartbeat_reports'],
    queryFn: async (): Promise<HeartbeatReport[]> => {
      const { data, error } = await supabase
        .from('bms_heartbeat_reports')
        .select('gmail_msg_id, site_code, report_at_utc, received_at_utc, results')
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
