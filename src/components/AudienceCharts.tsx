import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { VisitorOverview } from '@/lib/visitor-audience';
import type { RegistrationOverview } from '@/lib/admin-registrations';
import { formatAudienceDuration } from '@/lib/analytics';

const dateLabel = (day: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
const tooltipStyle = { background: 'var(--card)', color: 'var(--foreground)', border: '1px solid var(--border)', borderRadius: 12 };
const axis = { tick: { fill: 'var(--muted-foreground)', fontSize: 11 }, axisLine: false, tickLine: false };
const pages: Record<string, string> = { '/': 'Accueil', '/auth': 'Connexion / inscription', '/declarer': 'Déclaration', '/prix': 'Prix', '/tableau-de-bord': 'Tableau de bord', '/tournees/:id': 'Tournée' };

export default function AudienceCharts({ visitors, registrations }: { visitors?: VisitorOverview; registrations?: RegistrationOverview }) {
  return <div className="grid min-w-0 gap-6">
    {visitors && <>
      <section aria-label="Graphique des visites et pages consultées" className="min-w-0">
        <h4 className="font-semibold">Évolution des visites</h4><p className="mt-1 text-xs text-muted-foreground">Visites et pages consultées chaque jour · UTC</p>
        <div className="mt-4 h-64 min-w-0" role="img" aria-label="Courbes quotidiennes des visites et des pages consultées. Valeurs détaillées dans le tableau ci-dessous.">
          <ResponsiveContainer width="100%" height="100%"><AreaChart data={visitors.daily} margin={{ top: 8, right: 12, left: -20, bottom: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="day" tickFormatter={dateLabel} minTickGap={32} {...axis} /><YAxis allowDecimals={false} {...axis} />
            <Tooltip labelFormatter={label => dateLabel(String(label))} contentStyle={tooltipStyle} /><Legend />
            <Area type="monotone" dataKey="views" name="Pages consultées" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.08} isAnimationActive={false} />
            <Area type="monotone" dataKey="visits" name="Visites" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.15} isAnimationActive={false} />
          </AreaChart></ResponsiveContainer>
        </div>
      </section>
      {visitors.pages.length > 0 && <section aria-label="Graphique du temps passé par page" className="min-w-0 border-t border-border pt-5">
        <h4 className="font-semibold">Où les visiteurs passent-ils du temps ?</h4><p className="mt-1 text-xs text-muted-foreground">Temps actif moyen par consultation · secondes</p>
        <div className="mt-4 h-72 min-w-0" role="img" aria-label="Barres du temps actif moyen par page. Valeurs détaillées dans le tableau des pages.">
          <ResponsiveContainer width="100%" height="100%"><BarChart layout="vertical" data={visitors.pages.map(page => ({ ...page, label: pages[page.path] ?? 'Autre page' }))} margin={{ top: 0, right: 20, left: 0, bottom: 0 }} accessibilityLayer>
            <CartesianGrid horizontal={false} stroke="var(--border)" /><XAxis type="number" {...axis} /><YAxis type="category" dataKey="label" width={105} {...axis} />
            <Tooltip formatter={value => [formatAudienceDuration(Number(value)), 'Temps actif moyen']} contentStyle={tooltipStyle} /><Bar dataKey="average_seconds" name="Temps actif moyen" fill="var(--primary)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
          </BarChart></ResponsiveContainer>
        </div>
      </section>}
    </>}
    {registrations && <section aria-label="Graphique des comptes créés" className="min-w-0">
      <h4 className="font-semibold">Inscriptions terminées</h4><p className="mt-1 text-xs text-muted-foreground">Comptes réellement créés chaque jour, indépendamment du consentement aux visites.</p>
      <div className="mt-4 h-64 min-w-0" role="img" aria-label="Barres quotidiennes des comptes ménages et entreprises créés.">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={registrations.daily} margin={{ top: 8, right: 12, left: -20, bottom: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="day" tickFormatter={dateLabel} minTickGap={32} {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip labelFormatter={label => dateLabel(String(label))} contentStyle={tooltipStyle} /><Legend />
          <Bar dataKey="households" name="Ménages" stackId="accounts" fill="var(--primary)" isAnimationActive={false} /><Bar dataKey="companies" name="Entreprises" stackId="accounts" fill="var(--chart-2)" isAnimationActive={false} /><Bar dataKey="others" name="Autres comptes" stackId="accounts" fill="var(--chart-3)" isAnimationActive={false} />
        </BarChart></ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Voir les inscriptions par jour</summary><div className="mt-2 max-h-64 overflow-auto"><table className="w-full text-sm"><thead><tr><th className="text-left">Jour UTC</th><th className="text-right">Comptes créés</th></tr></thead><tbody>{[...registrations.daily].reverse().map(day => <tr key={day.day} className="border-t border-border"><th className="py-2 text-left font-normal">{dateLabel(day.day)}</th><td className="text-right tabular-nums">{day.total}</td></tr>)}</tbody></table></div></details>
      <p className="mt-3 text-xs text-muted-foreground">Ces comptes ne sont pas nécessairement ceux des visites mesurées : aucun taux de conversion n’est déduit de ces deux totaux.</p>
    </section>}
  </div>;
}
