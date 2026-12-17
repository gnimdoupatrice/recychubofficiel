import { supabase } from '@/integrations/supabase/client';
export type SiteMessage = { id: string; body: string; created_at: string; read_at: string | null; recipient_id: string };
export function validateSiteMessage(body: string) {
  return body.trim().length < 1 || body.trim().length > 2000 ? 'Écrivez un message de 1 à 2 000 caractères.' : null;
}
export async function contactRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!navigator.onLine) throw new Error('Une connexion est nécessaire. Aucune action n’est envoyée hors connexion.');
  const call = supabase.rpc as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: T; error: { message: string; code?: string } | null }>;
  const { data, error } = await call.call(supabase, name, args);
  if (error) throw new Error(error.code === 'PGRST202' || error.code === '42883' ? 'Fonction non activée : exécutez le SQL admin-contact sur votre base externe.' : error.message);
  return data;
}