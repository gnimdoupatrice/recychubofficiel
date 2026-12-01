import { useQuery } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cancellationRpc } from "@/lib/cancellation-api";

export function CollectorContact({ declarationId }: { declarationId: string }) {
  const contact = useQuery({ queryKey: ["collector-contact", declarationId], queryFn: () => cancellationRpc("household_collector_contact", { _id: declarationId }) });
  const digits = contact.data?.phone?.replace(/\D/g, "");
  const phone = digits?.length === 8 ? `228${digits}` : digits;
  return <div className="mt-3 space-y-2">
    <p className="text-sm text-muted-foreground">Le passage est prévu sous 24 h. Contactez le collecteur pour convenir d’une annulation.</p>
    {contact.isPending ? <p className="text-sm">Recherche du contact…</p> : contact.error ? <p role="alert" className="text-sm text-destructive">{contact.error.message}</p> : phone ?
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="min-h-11"><a href={`tel:+${phone}`}><Phone />Appeler le collecteur</a></Button>
        <Button asChild variant="secondary" className="min-h-11"><a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">WhatsApp</a></Button>
      </div> : <p className="text-sm text-destructive">Le collecteur n’a pas de numéro disponible. Demandez une intervention à l’administrateur.</p>}
  </div>;
}