import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { welcomeLink, welcomeWebLink, welcomeMessage, type WelcomeAccount } from '@/lib/welcome-whatsapp';
const APP_URL = 'https://bright-idea-workshop-419.lovable.app';
export function WelcomeWhatsApp({ account }: { account: WelcomeAccount }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const href = welcomeLink(account.phone, text);
  return <>
    <Button size="sm" variant="outline" className="min-h-11" disabled={!welcomeLink(account.phone, 'Bienvenue')} onClick={() => { setText(welcomeMessage(account, APP_URL)); setOpen(true); }}><MessageCircle />Message de bienvenue</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Accueillir sur WhatsApp</DialogTitle><DialogDescription>Relisez le message pour {account.full_name || 'ce compte'}. WhatsApp s’ouvrira ; vous devrez ensuite appuyer sur Envoyer.</DialogDescription></DialogHeader>
        <label className="space-y-2 text-sm font-semibold">Message de bienvenue<textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-80 w-full rounded-xl border border-border bg-background p-3 text-sm font-normal" /></label>
        <p className="text-xs text-muted-foreground">Aucun message n’est envoyé automatiquement et aucun statut « envoyé » n’est enregistré.</p>
        {href ? <><Button asChild className="min-h-11"><a href={href}>Ouvrir la conversation WhatsApp</a></Button><p className="text-xs text-muted-foreground">WhatsApp doit être installé. Votre navigateur peut demander l’autorisation de l’ouvrir.</p><a className="text-sm text-primary underline" href={welcomeWebLink(account.phone, text) ?? undefined} target="_blank" rel="noopener noreferrer">L’application ne s’ouvre pas ? Utiliser WhatsApp Web</a></> : <p role="alert" className="text-sm text-destructive">Vérifiez le numéro togolais et le message.</p>}
      </DialogContent>
    </Dialog>
  </>;
}
