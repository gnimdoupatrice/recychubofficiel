import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const deleteAccount = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(300), confirmation: z.literal('SUPPRIMER') }))
  .handler(async ({ data, context }) => {
    const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (error || !admin || data.id === context.userId) throw new Error('Suppression non autorisée.');
    if (!process.env['SUPABASE_SERVICE_ROLE_KEY']) throw new Error('Suppression non activée : configurez le secret serveur SUPABASE_SERVICE_ROLE_KEY de votre service existant.');
    const call = context.supabase.rpc as unknown as (name: string, args: Record<string, unknown>) => Promise<{ error: { message: string; code?: string } | null }>;
    const prepared = await call.call(context.supabase, 'admin_prepare_account_deletion', { _id: data.id, _reason: data.reason });
    if (prepared.error) throw new Error(prepared.error.code === 'PGRST202' ? 'Exécutez le SQL admin-account-delete sur votre base externe.' : prepared.error.message);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    // Purge only orphan photos: preparation guarantees there is no declaration history.
    const photos = await supabaseAdmin.storage.from('declaration-photos').list(data.id, { limit: 1000 });
    if (photos.error && !/not found/i.test(photos.error.message)) throw new Error('Compte désactivé, mais les photos n’ont pas pu être nettoyées. Réessayez la suppression.');
    if ((photos.data?.length ?? 0) >= 1000) throw new Error('Compte désactivé. Trop de photos à nettoyer : une purge complète est nécessaire avant la suppression.');
    const paths = (photos.data ?? []).filter((p) => p.id).map((p) => `${data.id}/${p.name}`);
    if (paths.length) {
      const removed = await supabaseAdmin.storage.from('declaration-photos').remove(paths);
      if (removed.error) throw new Error('Compte désactivé, mais nettoyage des photos incomplet. Réessayez.');
    }
    const deleted = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (deleted.error) throw new Error('Compte désactivé, mais suppression définitive non confirmée. Vérifiez les dépendances sur votre service, puis réessayez.');
    return { deleted: true };
  });