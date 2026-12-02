import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Role } from "@/lib/auth";
import { accountRoleLabel, accountRoleOptions, getAccountRoleHistory, parseAccountRoles, setAccountRole } from "@/lib/admin-account-roles";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

type Account = { id: string; full_name: string; phone: string; role: string };

export function AccountRoleDialog({ account, selfId, onClose }: { account: Account; selfId: string | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const previousRoles = parseAccountRoles(account.role);
  const currentRole: Role = previousRoles.includes("admin") ? "admin" : previousRoles.includes("company") ? "company" : "household";
  const [role, setRole] = useState<Role>(currentRole);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const history = useQuery({
    queryKey: ["admin", "role-history", account.id],
    queryFn: () => getAccountRoleHistory(account.id),
    retry: false,
    networkMode: "always",
  });
  const change = useMutation({
    mutationFn: () => setAccountRole(account.id, role, previousRoles, reason),
    networkMode: "always",
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin"] }),
        qc.invalidateQueries({ queryKey: ["me"] }),
      ]);
      toast.success("Rôle mis à jour");
      onClose();
    },
  });
  const isSelf = account.id === selfId;
  const valid = role !== currentRole && reason.trim().length >= 3 && reason.trim().length <= 300 && !isSelf;
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !change.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" />Gérer le rôle</DialogTitle>
          <DialogDescription className="break-words">{account.full_name || "Compte sans nom"} · {account.phone}</DialogDescription>
        </DialogHeader>
        <div className="border-y border-border py-3 text-sm">
          <p className="text-muted-foreground">Rôles actuels</p>
          <p className="mt-1 font-semibold">{accountRoleLabel(previousRoles)}</p>
        </div>
        {isSelf ? <p role="status" className="text-sm text-muted-foreground">Un autre administrateur doit modifier votre rôle.</p> : (
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            if (!valid || change.isPending) return;
            if (!confirmed) { setConfirmed(true); return; }
            change.mutate();
          }}>
            <div className="space-y-2">
              <Label htmlFor="account-role">Nouveau rôle</Label>
              <Select value={role} disabled={change.isPending || confirmed} onValueChange={(value) => {
                const selected = accountRoleOptions.find((item) => item.value === value);
                if (selected) { setRole(selected.value); change.reset(); }
              }}>
                <SelectTrigger id="account-role" className="h-11"><SelectValue /></SelectTrigger>
                <SelectContent>{accountRoleOptions.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <p className="text-sm text-muted-foreground">
              {role === "admin" ? "L’administrateur peut consulter les comptes, leurs coordonnées et gérer les déclarations et tournées. Le rôle métier existant est conservé." : "Ce choix remplace les rôles actuels, y compris les droits d’administration. Les historiques sont conservés ; un changement de métier est refusé si des opérations sont encore actives."}
            </p>
            <div className="space-y-2">
              <Label htmlFor="role-reason">Motif du changement</Label>
              <Textarea id="role-reason" value={reason} disabled={change.isPending || confirmed} maxLength={300} rows={3} required onChange={(event) => { setReason(event.target.value); change.reset(); }} />
              <p className="text-right text-xs text-muted-foreground">{reason.length}/300</p>
            </div>
            {confirmed && <p role="alert" className="border-l-2 border-primary pl-3 text-sm">Confirmer le rôle <strong>{accountRoleOptions.find((item) => item.value === role)?.label}</strong> pour <strong>{account.full_name || account.phone}</strong> ?</p>}
            {change.error && <p role="alert" className="text-sm text-destructive">{change.error.message}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" className="h-11" disabled={change.isPending} onClick={() => confirmed ? setConfirmed(false) : onClose()}>{confirmed ? "Revenir" : "Fermer"}</Button>
              <Button type="submit" className="h-11" disabled={!valid || change.isPending}>
                {change.isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />}{confirmed ? "Confirmer le changement" : "Vérifier le changement"}
              </Button>
            </div>
          </form>
        )}
        <section className="border-t border-border pt-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><History className="size-4" />Historique des rôles</h3>
          {history.isPending && <p className="mt-2 text-sm text-muted-foreground">Chargement…</p>}
          {history.error && <p role="alert" className="mt-2 text-sm text-destructive">{history.error.message}</p>}
          {history.data?.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Aucun changement enregistré.</p>}
          <ol className="mt-3 space-y-3">{history.data?.map((event) => <li key={event.id} className="border-l border-border pl-3 text-sm">
            <p className="font-medium">{accountRoleLabel(event.previous_roles)} → {accountRoleLabel(event.next_roles)}</p>
            <p className="break-words">{event.reason}</p>
            <p className="text-xs text-muted-foreground">{event.actor_name} · {new Date(event.created_at).toLocaleString("fr-FR")}</p>
          </li>)}</ol>
        </section>
      </DialogContent>
    </Dialog>
  );
}