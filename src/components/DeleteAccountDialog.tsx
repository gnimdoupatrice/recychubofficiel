import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { deleteAccount } from '@/lib/admin-delete.functions';
import { contactRpc } from '@/lib/site-messages';
import { useOnline } from '@/lib/offline';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
export function DeleteAccountDialog({ account, onClose }: { account: { id: string; full_name: string }; onClose: () => void }) {
 const online = useOnline();
 const qc = useQueryClient();
 const remove = useServerFn(deleteAccount);
 const [reason, setReason] = useState('');
 const [confirmation, setConfirmation] = useState('');
 const check = useQuery({ queryKey: ['admin', 'deletion-check', account.id], queryFn: () => contactRpc<{ allowed: boolean; history: boolean; administrator: boolean }>('admin_deletion_check', { _id: account.id }), enabled: online, retry: false, staleTime: 0 });
 const mutation = useMutation({ mutationFn: () => remove({ data: { id: account.id, reason: reason.trim(), confirmation: 'SUPPRIMER' } }), onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['admin'] }); await qc.invalidateQueries({ queryKey: ['site-messages'] }); toast.success('Compte supprimé définitivement'); onClose(); } });
 return <Dialog open onOpenChange={(o) => { if (!o && !mutation.isPending) onClose(); }}><DialogContent><DialogHeader><DialogTitle>Supprimer définitivement le compte</DialogTitle><DialogDescription>{account.full_name || 'Compte sans nom'} — cette action est irréversible.</DialogDescription></DialogHeader>
 {check.isPending && online && <p>Vérification de l’historique…</p>}{check.error && <p role="alert" className="text-sm text-destructive">{check.error.message}</p>}
 {check.data?.history && <p role="alert" className="text-sm">Ce compte possède des déclarations ou des tournées. Utilisez « Gérer l’accès → Anonymiser définitivement » pour préserver l’historique.</p>}
 {check.data?.administrator && <p role="alert">Un compte administrateur ne peut pas être supprimé.</p>}
 {check.data?.allowed && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (online && confirmation === 'SUPPRIMER' && reason.trim().length >= 3 && !mutation.isPending) mutation.mutate(); }}><p className="text-sm text-muted-foreground">Le compte de connexion, le profil, les tarifs et les messages reçus seront supprimés. Une trace administrative de la décision sera conservée. Si une étape échoue, le compte reste désactivé et la suppression peut être réessayée.</p><label className="block text-sm font-semibold">Motif<textarea required minLength={3} maxLength={300} className="mt-2 w-full rounded-xl border border-border bg-background p-3" value={reason} disabled={mutation.isPending} onChange={(e) => setReason(e.target.value)} /></label><label className="block text-sm font-semibold">Tapez SUPPRIMER pour confirmer<input className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3" value={confirmation} disabled={mutation.isPending} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" /></label>{mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}<Button variant="destructive" className="min-h-11 w-full" disabled={!online || check.isFetching || mutation.isPending || confirmation !== 'SUPPRIMER' || reason.trim().length < 3 || reason.trim().length > 300}>{mutation.isPending ? 'Suppression…' : 'Supprimer définitivement'}</Button></form>}
 {!online && <p role="alert" className="text-sm text-destructive">Une connexion est nécessaire.</p>}
 </DialogContent></Dialog>;
}