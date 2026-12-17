import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useMe } from '@/lib/auth';
import { useOnline } from '@/lib/offline';
import { contactRpc, validateSiteMessage, type SiteMessage } from '@/lib/site-messages';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

export function SiteMessages({ recipient }: { recipient?: { id: string; full_name: string } }) {
  const { data: me } = useMe();
  const online = useOnline();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const id = recipient?.id ?? me?.id;
  const messages = useQuery({ queryKey: ['site-messages', me?.id, id], queryFn: () => contactRpc<SiteMessage[]>('site_messages', { _recipient: id }), enabled: Boolean(id) && online, retry: false, staleTime: 0, gcTime: 0, meta: { private: true } });
  const send = useMutation({ mutationFn: () => contactRpc<string>('admin_send_message', { _recipient: id, _body: body.trim() }), onSuccess: () => { setBody(''); qc.invalidateQueries({ queryKey: ['site-messages'] }); toast.success('Message envoyé sur le site'); } });
  const read = useMutation({ mutationFn: (messageId: string) => contactRpc<null>('read_site_message', { _id: messageId }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['site-messages'] }); } });
  const unread = (messages.data ?? []).filter((m) => !m.read_at).length;
  return <>
    <Button variant={recipient ? 'outline' : 'ghost'} size={recipient ? 'sm' : 'icon'} className="min-h-11 shrink-0" aria-label={recipient ? 'Écrire sur le site' : `Messages${unread ? ` (${unread} non lus)` : ''}`} onClick={() => { setOpen(true); if (online) void messages.refetch(); }}><MessageCircle className="size-5" />{recipient ? 'Écrire sur le site' : unread > 0 && <span className="text-xs font-bold">{unread}</span>}</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>{recipient ? `Messages à ${recipient.full_name || 'ce compte'}` : 'Messages de l’administration'}</DialogTitle><DialogDescription>Messages privés visibles sur le site. Pas de notification lorsque le site est fermé.</DialogDescription></DialogHeader>
      {!online && <p role="alert" className="text-sm text-destructive">Connectez-vous à Internet pour consulter les messages.</p>}
      {online && messages.isPending && <p>Chargement…</p>}
      {messages.error && <p role="alert" className="text-sm text-destructive">{messages.error.message}</p>}
      {online && <ul className="space-y-3">{messages.data?.map((m) => <li key={m.id} className="rounded-xl border border-border p-3"><p className="whitespace-pre-wrap break-words text-sm">{m.body}</p><p className="mt-2 text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString('fr-FR')} · {m.read_at ? 'Lu' : 'Non lu'}</p>{!recipient && !m.read_at && <Button variant="outline" className="mt-2 min-h-11" disabled={!online || read.isPending} onClick={() => read.mutate(m.id)}>Marquer comme lu</Button>}</li>)}</ul>}
      {online && messages.data?.length === 0 && <p className="text-sm text-muted-foreground">Aucun message pour le moment.</p>}
      {read.error && <p role="alert" className="text-sm text-destructive">{read.error.message}</p>}
      {recipient && <form className="space-y-3 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); if (online && !validateSiteMessage(body) && !send.isPending) send.mutate(); }}><label className="block text-sm font-semibold">Votre message<textarea className="mt-2 min-h-32 w-full rounded-xl border border-border bg-background p-3 font-normal" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} required /></label><p className="text-right text-xs text-muted-foreground">{body.length}/2 000</p>{send.error && <p role="alert" className="text-sm text-destructive">{send.error.message}</p>}<Button className="min-h-11" disabled={!online || send.isPending || Boolean(validateSiteMessage(body))}><Send />{send.isPending ? 'Envoi…' : 'Envoyer sur le site'}</Button></form>}
    </DialogContent></Dialog>
  </>;
}