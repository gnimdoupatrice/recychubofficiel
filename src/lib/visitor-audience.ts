import { supabase } from '@/integrations/supabase/client';
export type VisitorOverview = {
  generated_at: string; visits: number; views: number; connected_accounts: number; active_accounts: number; active_visits: number; average_seconds: number;
  daily: { day: string; visits: number; views: number }[];
  pages: { path: string; views: number; average_seconds: number }[];
  sources: { source: string; visits: number }[];
  devices: { device: string; visits: number }[];
};
export type AudiencePulse = { _visit: string; _view: string; _path: string; _source: string; _device: string; _seconds: number };
export async function recordAudience(pulse: AudiencePulse) {
  const call = supabase.rpc as unknown as (name: string, args: AudiencePulse) => Promise<{ error: { message: string; code?: string } | null }>;
  const { error } = await call.call(supabase, 'record_site_visit', pulse);
  return !error;
}
export async function getVisitorOverview(days: number): Promise<VisitorOverview> {
  const call = supabase.rpc as unknown as (name: string, args: { _days: number }) => Promise<{ data: VisitorOverview | null; error: { code?: string } | null }>;
  const { data, error } = await call.call(supabase, 'admin_visitor_overview', { _days: days });
  if (error || !data) throw new Error(error?.code === 'PGRST202' ? 'Le suivi des visites attend l’activation du script SQL audience autonome.' : 'Fréquentation indisponible. Vérifiez votre connexion et vos droits administrateur.');
  return data;
}
