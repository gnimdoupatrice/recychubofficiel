import { supabase } from '@/integrations/supabase/client';

export type WeightCorrection = { _request: string; _id: string; _kg: number; _price: number; _old_kg: number; _old_price: number; _reason: string };
export function validWeighing(kg: string, price: string) {
  return kg.trim() !== '' && price.trim() !== '' && Number.isFinite(Number(kg)) && Number(kg) > 0 && Number.isFinite(Number(price)) && Number(price) >= 0;
}
export function validCorrection(kg: string, price: string, reason: string) {
  return validWeighing(kg, price) && reason.trim().length >= 3 && reason.trim().length <= 300;
}
export async function correctWeight(args: WeightCorrection) {
  const call = supabase.rpc as unknown as (name: string, args: WeightCorrection) => Promise<{ error: { message: string; code?: string } | null }>;
  const { error } = await call.call(supabase, 'correct_stop_weight', args);
  if (error) throw new Error(error.code === 'PGRST202' ? 'La rectification attend l’activation du script SQL de pesée.' : error.message);
}
