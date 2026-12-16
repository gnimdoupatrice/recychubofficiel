import { useQuery } from '@tanstack/react-query';
import { declarationRpc, PHOTO_BUCKET } from '@/lib/declaration-api';
import { supabase } from '@/integrations/supabase/client';
export function DeclarationPhoto({ id }: { id: string }) {
  const photo = useQuery({ queryKey: ['declaration-photo', id], queryFn: async () => {
    const path = await declarationRpc('declaration_photo_path', { _id: id });
    if (!path) return null;
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 300);
    if (error) throw error;
    return data.signedUrl;
  }, staleTime: 120000, gcTime: 240000, retry: false });
  if (photo.isPending) return <p className="mt-2 text-xs text-muted-foreground">Chargement de la photo…</p>;
  if (photo.error) return <button type="button" onClick={() => photo.refetch()} className="mt-2 min-h-11 text-xs text-muted-foreground">Photo indisponible · Réessayer</button>;
  if (!photo.data) return null;
  return <img src={photo.data} alt="Déchets déclarés par le ménage" width={600} height={450} loading="lazy" className="mt-3 aspect-[4/3] w-full rounded-xl bg-muted object-contain" />;
}
