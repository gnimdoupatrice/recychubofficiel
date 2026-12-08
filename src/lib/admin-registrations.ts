import { supabase } from '@/integrations/supabase/client';

export type RegistrationPeriod = 7 | 30 | 90;
export type RegistrationDay = { day: string; total: number; households: number; companies: number; others: number };
export type RegistrationOverview = {
  generated_at: string; from: string; to: string;
  total: number; households: number; companies: number; others: number;
  daily: RegistrationDay[];
};

export async function getRegistrationOverview(days: RegistrationPeriod): Promise<RegistrationOverview> {
  const call = supabase.rpc as unknown as (name: string, args: { _days: number }) => Promise<{ data: RegistrationOverview | null; error: { message: string } | null }>;
  const { data, error } = await call.call(supabase, 'admin_registration_overview', { _days: days });
  if (error || !data) throw new Error('Statistiques d’inscription indisponibles.');
  return data;
}