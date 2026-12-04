import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { useOnline } from "@/lib/offline";
import { getAccountStatusHistory, setAccountStatus, statusLabels, validateStatusChange, type AccountStatus } from "@/lib/admin-account-status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Account = { id: string; full_name: string; status: AccountStatus };
export function AccountStatusDialog({ account, selfId, onClose }: { account: Account; selfId: string | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const online = useOnline();
  const [next, setNext] = useState<AccountStatus>(account.status === "suspended" ? "active" : "suspended");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const history = useQuery({ queryKey: ["admin", "status-history", account.id], queryFn: () => getAccountStatusHistory(account.id), retry: false, networkMode: "always" });
  const mutation = useMutation({
    mutationFn: () => setAccountStatus(account.id, account.status, next, reason), networkMode: "always",
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin"] });
      toast.success(next === "active" ? "Compte réactivé" : next === "suspended" ? "Compte suspendu" : "Compte anonymisé");
      onClose();
    },
  });
  const validation = validateStatusChange(selfId, account.id, account.status, next, reason);
  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg p-5">
      <DialogHeader><DialogTitle className="flex items-center gap-2"><ShieldAlert className="size-5 text-primary" />Gérer l’accès</DialogTitle><DialogDescription>{account.full_name || "Compte sans nom"} · {statusLabels[account.status]}</DialogDescription></DialogHeader>
      {account.id === selfId || account.status === "anonymized" ? <p className="text-sm text-muted-foreground">{validation}</p> : <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (validation || !online || mutation.isPending) return;
        if (!confirmed) { setConfirmed(true); return; }
        mutation.mutate();
      }}>
        <div className="space-y-2"><Label htmlFor="account-access">Décision</Label><Select value={next} disabled={confirmed || mutation.isPending} onValueChange={(value) => { if (value === "active" || value === "suspended" || value === "anonymized") { setNext(value); mutation.reset(); } }}>
          <SelectTrigger id="account-access" className="h-11"><SelectValue /></SelectTrigger><SelectContent>
            {account.status === "suspended" ? <SelectItem value="active">Réactiver</SelectItem> : <SelectItem value="suspended">Suspendre</SelectItem>}
            <SelectItem value="anonymized">Anonymiser définitivement</SelectItem>
          </SelectContent></Select></div>
        <p className="border-l-2 border-border pl-3 text-sm text-muted-foreground">{next === "anonymized" ? "Irréversible : les coordonnées et l’accès sont retirés. Les collectes et montants sont conservés. Les opérations actives doivent d’abord être clôturées." : next === "suspended" ? "Les connexions et actions en ligne seront bloquées. Les déclarations et tournées restent dans la supervision pour être traitées." : "Le compte pourra se reconnecter avec son mot de passe habituel."}</p>
        <div className="space-y-2"><Label htmlFor="access-reason">Motif</Label><Textarea id="access-reason" rows={3} maxLength={300} required disabled={confirmed || mutation.isPending} value={reason} onChange={(event) => { setReason(event.target.value); mutation.reset(); }} /><p className="text-right text-xs text-muted-foreground">{reason.length}/300</p></div>
        {confirmed && <p role="alert" className="text-sm font-semibold">Confirmer : {statusLabels[next].toLowerCase()} ? {next === "anonymized" && "Aucun retour en arrière possible."}</p>}
        {!online && <p role="alert" className="text-sm text-destructive">Connexion nécessaire. Aucune décision n’est envoyée hors connexion.</p>}
        {mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" className="min-h-11" disabled={mutation.isPending} onClick={() => confirmed ? setConfirmed(false) : onClose()}>{confirmed ? "Revenir" : "Fermer"}</Button><Button type="submit" variant={next === "active" ? "default" : "destructive"} className="min-h-11" disabled={Boolean(validation) || !online || mutation.isPending}>{mutation.isPending ? <Loader2 className="animate-spin" /> : <ShieldAlert />}{confirmed ? "Confirmer" : "Vérifier la décision"}</Button></div>
      </form>}
      <section className="border-t border-border pt-3"><h3 className="text-sm font-semibold">Historique des décisions</h3>
        {history.isPending && <p className="mt-2 text-sm text-muted-foreground">Chargement…</p>}
        {history.error && <p role="alert" className="mt-2 text-sm text-destructive">{history.error.message}</p>}
        {history.data?.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Aucune décision enregistrée.</p>}
        <ol className="mt-3 space-y-3">{history.data?.map((event) => <li key={event.id} className="border-l border-border pl-3 text-sm"><p className="font-medium">{statusLabels[event.previous_status]} → {statusLabels[event.next_status]}</p><p className="break-words">{event.reason}</p><p className="text-xs text-muted-foreground">{new Date(event.created_at).toLocaleString("fr-FR")}</p></li>)}</ol>
      </section>
    </DialogContent>
  </Dialog>;
}