import { supabase } from '@/integrations/supabase/client';
export type ActivityOverview = { generated_at: string; declarations: number; collected: number; pending: number; cancelled: number; donations: number; kilograms: number; paid: number; daily: { day: string; declarations: number; collected: number }[] };
export async function getActivityOverview(days: number): Promise<ActivityOverview> {
  const call = supabase.rpc as unknown as (name: string, args: { _days: number }) => Promise<{ data: ActivityOverview | null; error: { message: string; code?: string } | null }>;
  const { data, error } = await call.call(supabase, 'admin_activity_overview', { _days: days });
  if (error || !data) throw new Error(error?.code === 'PGRST202' ? 'Le bilan attend l’activation du script SQL de statistiques internes.' : 'Statistiques d’activité indisponibles. Réessayez après vérification de votre connexion.');
  return data;
}
