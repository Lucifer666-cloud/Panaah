import type { Scenario } from '../types'
import { Icon } from './Icon'

export function SummaryCards({ scenario }: { scenario: Scenario }) {
  const refugeCapacity = scenario.refuges.reduce((total, refuge) => total + refuge.free, 0)
  const cards = [
    { label: 'Active incidents', value: '1', detail: '1 exercise scenario', icon: 'alert' as const, tone: 'cyan' },
    { label: 'Travellers needing help', value: String(scenario.incident.people), detail: `Incident ${scenario.incident.id}`, icon: 'users' as const, tone: 'amber' },
    { label: 'Rescue teams listed', value: String(scenario.teams.length), detail: 'Availability not specified', icon: 'team' as const, tone: 'green' },
    { label: 'Refuge capacity listed', value: String(refugeCapacity), detail: `${scenario.refuges.length} havens · available places`, icon: 'bed' as const, tone: 'violet' },
  ]
  return <section className="summary-grid mission-kpis" aria-label="Scenario summary">
    {cards.map(card => <article className="summary-card" key={card.label}><span className={`summary-icon ${card.tone}`}><Icon name={card.icon} size={19} /></span><div className="summary-copy"><span>{card.label}</span><div className="summary-value">{card.value}</div><small>{card.detail}</small></div><span className={`summary-accent ${card.tone}`} /></article>)}
  </section>
}
