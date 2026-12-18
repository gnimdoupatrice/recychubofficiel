import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { WifiOff, RefreshCw } from "lucide-react";
import { flushOutbox, useOnline, useOutbox } from "@/lib/offline";

/** Small bar shown only when offline or when actions wait to be sent. */
export function NetworkStatus() {
  const online = useOnline();
  const outbox = useOutbox();
  const qc = useQueryClient();
  const [blocked, setBlocked] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!online || outbox.length === 0) return;
    setBlocked(false);
    flushOutbox().then((n) => {
      if (n === 0) setBlocked(true);
      if (n > 0) { toast.success(`${n} action(s) synchronisée(s)`); qc.invalidateQueries(); }
    });
  }, [online, outbox.length, qc, retry]);

  if (online && outbox.length === 0) return null;
  return (
    <div role="status" className={`flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-semibold ${online ? "bg-secondary text-secondary-foreground" : "bg-warning text-warning-foreground"}`}>
      {online ? <RefreshCw className={`h-3.5 w-3.5 ${blocked ? "" : "animate-spin"}`} /> : <WifiOff className="h-3.5 w-3.5" />}
      {online
        ? blocked ? `${outbox.length} action(s) en attente — envoi non confirmé.` : `Synchronisation de ${outbox.length} action(s)…`
        : outbox.length
          ? `Hors connexion · ${outbox.length} action(s) gardée(s) sur le téléphone`
          : "Hors connexion · vos données restent consultables"}
      {online && blocked && <button className="min-h-11 shrink-0 underline" onClick={() => setRetry(value => value+1)}>Réessayer</button>}
    </div>
  );
}
