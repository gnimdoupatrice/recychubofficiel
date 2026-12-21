import { lazy, Suspense, useState } from 'react';
import { ClientOnly } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getActivityOverview } from '@/lib/admin-activity';
import { getRegistrationOverview, type RegistrationPeriod } from '@/lib/admin-registrations';
import { useOnline } from '@/lib/offline';
import { formatFcfa } from '@/lib/auth';
import { VisitorAudience } from '@/components/VisitorAudience';

const AudienceCharts = lazy(() => import('@/components/AudienceCharts'));

export function AdminAudience() {
  const [days, setDays] = useState<RegistrationPeriod>(30);
  const online = useOnline();
  const activity = useQuery({ queryKey: ['admin', 'activity', days], queryFn: () => getActivityOverview(days), enabled: online, retry: false, staleTime: 60_000, meta: { private: true } });
  const registrations = useQuery({ queryKey: ['admin', 'registrations', days], queryFn: () => getRegistrationOverview(days), enabled: online, retry: false, staleTime: 60_000, meta: { private: true } });
  const data = activity.data;
  const busy = activity.isFetching || registrations.isFetching;
  return <section id="panel-audience" role="tabpanel" aria-labelledby="tab-audience" className="mt-4 min-w-0">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div><h2 className="flex items-center gap-2 text-lg font-semibold"><BarChart3 className="size-5 text-primary" />Audience et activité</h2><p className="mt-1 text-sm text-muted-foreground">Fréquentation du site et bilan des collectes : deux suivis distincts.</p></div>
      <Button variant="outline" size="icon" aria-label="Actualiser le bilan" disabled={!online || busy} onClick={() => { void activity.refetch(); void registrations.refetch(); }}><RefreshCw /></Button>
    </div>
    <div role="group" aria-label="Période du bilan" className="mt-4 flex gap-2">{([7,30,90] as const).map(period => <Button key={period} variant={days===period ? 'default' : 'outline'} aria-pressed={days===period} onClick={() => setDays(period)}>{period} jours</Button>)}</div>
    <VisitorAudience days={days} online={online} />
    <h3 className="mt-8 text-lg font-bold">Inscriptions et activité de collecte</h3>
    {!online && <p role="status" className="mt-4 text-sm text-muted-foreground">Hors connexion · le bilan n’est pas actualisé.</p>}
    {(activity.isPending || registrations.isPending) && online && <p role="status" className="mt-4">Chargement du bilan…</p>}
    {[activity.error,registrations.error].map((error,index) => error && <p key={index} role="alert" className="mt-4 text-sm text-destructive">{error.message}</p>)}
    {registrations.data && <section className="mt-6"><h3 className="font-semibold">Nouveaux comptes</h3><dl className="mt-3 grid grid-cols-3 gap-3 border-y border-border py-5">{[['Comptes créés',registrations.data.total],['Ménages',registrations.data.households],['Entreprises',registrations.data.companies]].map(([label,value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd></div>)}</dl></section>}
    {registrations.data && <div className="mt-6"><ClientOnly fallback={<p>Chargement du graphique…</p>}><Suspense fallback={<p>Chargement du graphique…</p>}><AudienceCharts registrations={registrations.data} /></Suspense></ClientOnly></div>}
    {data && <>
      <section className="mt-6"><h3 className="font-semibold">Déclarations créées sur la période</h3><p className="mt-1 text-xs text-muted-foreground">État actuel de ces déclarations, même si leur collecte a eu lieu plus tard. Période en jours UTC.</p>
        <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-4 border-y border-border py-5 sm:grid-cols-3">{[
          ['Déclarations',data.declarations],['Collectées',data.collected],['En attente',data.pending],['Annulées',data.cancelled],['Dons déclarés',data.donations],['Poids réellement collecté',`${data.kilograms.toLocaleString('fr-FR')} kg`],['Montant des pesées',formatFcfa(data.paid)],['Part collectée',data.declarations ? `${Math.round(data.collected/data.declarations*100)} %` : '—']
        ].map(([label,value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-xl font-semibold tabular-nums">{value}</dd></div>)}</dl>
        <p className="mt-2 text-xs text-muted-foreground">Les dons ne génèrent aucun paiement. Montants calculés d’après les pesées, sans attester un versement effectif.</p>
      </section>
      {data.declarations===0 && <p className="mt-4 text-sm text-muted-foreground">Aucune déclaration créée sur cette période.</p>}
      <div className="mt-5 max-h-80 overflow-y-auto"><table className="w-full text-sm"><caption className="mb-2 text-left font-semibold">Déclarations par jour de création</caption><thead className="sticky top-0 bg-background"><tr><th className="py-2 text-left">Jour UTC</th><th className="py-2 text-right">Créées</th><th className="py-2 text-right">Collectées</th></tr></thead><tbody>{[...data.daily].reverse().map(day => <tr key={day.day} className="border-t border-border"><th className="py-2 text-left font-normal">{new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(`${day.day}T00:00:00Z`))}</th><td className="text-right tabular-nums">{day.declarations}</td><td className="text-right tabular-nums">{day.collected}</td></tr>)}</tbody></table></div>
      <p className="mt-3 text-xs text-muted-foreground">Dernier calcul : {new Date(data.generated_at).toLocaleString('fr-FR')}</p>
    </>}
  </section>;
}
