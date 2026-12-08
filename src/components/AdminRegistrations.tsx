import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Users, House, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getRegistrationOverview, type RegistrationPeriod } from '@/lib/admin-registrations';
import { useOnline } from '@/lib/offline';

const dateLabel = (date: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

export function AdminRegistrations() {
  const [days, setDays] = useState<RegistrationPeriod>(30);
  const online = useOnline();
  const query = useQuery({ queryKey: ['admin', 'registrations', days], queryFn: () => getRegistrationOverview(days), enabled: online, retry: false, staleTime: 60_000 });
  const data = query.data;
  return <section role="tabpanel" id="panel-registrations" aria-labelledby="tab-registrations" className="mt-4 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-base font-semibold">Inscriptions</h2>
      <div className="flex items-center gap-1">
        <div role="group" aria-label="Période des inscriptions" className="flex gap-1">
          {([7, 30, 90] as const).map(period => <Button key={period} size="sm" variant={days === period ? 'default' : 'outline'} aria-pressed={days === period} onClick={() => setDays(period)} className="min-h-11 px-2">{period} j</Button>)}
        </div>
        <Button size="icon" variant="ghost" aria-label="Actualiser les inscriptions" title="Actualiser les inscriptions" disabled={!online || query.isFetching} onClick={() => void query.refetch()} className="h-11 w-11"><RefreshCw className={query.isFetching ? 'animate-spin motion-reduce:animate-none' : ''} /></Button>
      </div>
    </div>
    {!online && <p role="status" className="mt-3 text-sm text-muted-foreground">Hors connexion · les chiffres ne sont pas actualisés.</p>}
    {query.isPending && online && <p role="status" className="mt-4 text-sm text-muted-foreground">Chargement des inscriptions…</p>}
    {query.error && <p role="alert" className="mt-4 text-sm text-destructive">{query.error.message}</p>}
    {data && <>
      <p className="mt-2 text-xs text-muted-foreground">Du {dateLabel(data.from)} au {dateLabel(data.to)} · jours UTC · répartition selon le rôle actuel</p>
      <dl className="mt-3 grid grid-cols-3 gap-2 border-y border-border py-4">
        {[{ label: 'Comptes créés', value: data.total, Icon: Users }, { label: 'Ménages', value: data.households, Icon: House }, { label: 'Entreprises', value: data.companies, Icon: Building2 }].map(({ label, value, Icon }) => <div key={label} className="min-w-0 text-center"><Icon className="mx-auto mb-2 h-4 w-4 text-primary" /><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd></div>)}
      </dl>
      {data.others > 0 && <p className="mt-2 text-xs text-muted-foreground">Autres comptes ou sans rôle métier : {data.others}</p>}
      {data.total === 0 && <p className="mt-4 text-sm text-muted-foreground">Aucun compte créé sur cette période.</p>}
      <div className="mt-4 max-h-80 overflow-y-auto">
        <table className="w-full text-sm"><caption className="sr-only">Comptes créés par jour</caption><thead className="sticky top-0 bg-background"><tr className="border-b border-border text-xs text-muted-foreground"><th scope="col" className="py-2 text-left font-medium">Jour</th><th scope="col" className="py-2 text-right font-medium">Ménages</th><th scope="col" className="py-2 text-right font-medium">Entreprises</th><th scope="col" className="py-2 text-right font-medium">Total</th></tr></thead><tbody>
          {[...data.daily].reverse().map(day => <tr key={day.day} className="border-b border-border"><th scope="row" className="py-2 text-left font-normal">{dateLabel(day.day)}</th><td className="py-2 text-right tabular-nums">{day.households}</td><td className="py-2 text-right tabular-nums">{day.companies}</td><td className="py-2 text-right font-semibold tabular-nums">{day.total}</td></tr>)}
        </tbody></table>
      </div>
    </>}
  </section>;
}