import { supabase } from '@/integrations/supabase/client';
export const PHOTO_BUCKET = 'declaration-photos';
export type PhotoDeclaration = { id: string; user_id: string; material_id: string; estimated_kg: number; quartier: string; city: string; address: string; note: string; target_company_id: string | null };
export type OpenDeclaration = { id: string; material_id: string; estimated_kg: number; quartier: string; city: string; created_at: string; photo_path: string | null; targeted: boolean };
type Api = {
  declaration_companies: { args: Record<string, never>; result: { id: string; name: string }[] };
  open_declarations_v2: { args: Record<string, never>; result: OpenDeclaration[] };
  declaration_photo_path: { args: { _id: string }; result: string | null };
  create_photo_declaration: { args: { _row: PhotoDeclaration; _photo: string }; result: string };
};
export async function declarationRpc<K extends keyof Api>(name: K, args: Api[K]['args']): Promise<Api[K]['result']> {
  const call = supabase.rpc as unknown as (fn: string, args: unknown) => Promise<{ data: Api[K]['result']; error: { message: string; code?: string } | null }>;
  const { data, error } = await call.call(supabase, name, args);
  if (error) {
    if (['PGRST202', '42P01', '42703'].includes(error.code ?? '')) throw new Error('Photos et choix du collecteur : activation nécessaire par l’administrateur. Votre formulaire reste disponible.');
    throw new Error(error.message);
  }
  return data;
}
export async function sendPhotoDeclaration(row: PhotoDeclaration, photo: Blob) {
  const { data } = await supabase.auth.getUser();
  if (data.user?.id !== row.user_id) throw new Error('Reconnectez-vous au compte ayant préparé cette déclaration.');
  const path = `${row.user_id}/${row.id}.jpg`;
  const existing = await declarationRpc('declaration_photo_path', { _id: row.id });
  if (existing === path) return declarationRpc('create_photo_declaration', { _row: row, _photo: path });
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, photo, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error(/bucket.*not found/i.test(error.message) ? 'Le stockage privé des photos attend son activation par l’administrateur.' : error.message);
  return declarationRpc('create_photo_declaration', { _row: row, _photo: path });
}
