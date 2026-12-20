import type { Plan, Scenario, SimulationResult } from '../types'
import { Icon } from './Icon'

export function RescuePlanPanel({ scenario, baseline, selectedPlan, onSelect }: { scenario: Scenario; baseline: SimulationResult; selectedPlan: number; onSelect: (plan: Plan, index: number) => void }) {
  const chosen = baseline.plans[selectedPlan] ?? null
  const team = chosen && scenario.teams.find(item => item.id === chosen.team)
  const refuge = chosen && scenario.refuges.find(item => item.id === chosen.refuge)
  return <section className="panel plan-panel" aria-labelledby="plan-heading">
    <div className="panel-heading"><div><div className="eyebrow">BASELINE RECOMMENDATION</div><h2 id="plan-heading">Rescue plan</h2></div><span className="status-chip green"><i /> Feasible</span></div>
    <div className="plan-coverage"><div className="coverage-copy"><span>Planning coverage</span><b>{baseline.covered}<small> / {baseline.people}</small></b></div><div className="coverage-track"><span style={{ width: `${baseline.people ? (baseline.covered / baseline.people) * 100 : 0}%` }} /></div><small>People included in feasible proposals · not people rescued</small></div>
    {chosen ? <>
      <div className="route-overview"><div className="route-endpoints"><div><span className="route-icon team"><Icon name="team" size={16} /></span><span><small>TEAM</small><b>{chosen.team}</b></span></div><span className="route-arrow"><Icon name="arrow" size={17} /></span><div><span className="route-icon refuge"><Icon name="home" size={16} /></span><span><small>SAFE HAVEN</small><b>{chosen.refuge}</b></span></div></div><div className="route-time"><Icon name="clock" size={16} /><b>{chosen.minutes}</b><span>simulated min</span></div></div>
      <div className="route-path-label">ORDERED ROUTE</div><div className="route-path" aria-label={`Route ${chosen.path.join(' to ')}`}>{chosen.path.map((node, index) => <span key={`${node}-${index}`} className="path-step"><b>{node}</b>{index < chosen.path.length - 1 && <i />}</span>)}</div>
      <div className="plan-facts"><span><Icon name="team" size={14} /> {team?.seats ?? 'N/A'} team seats</span><span><Icon name="bed" size={14} /> {refuge?.free ?? 'N/A'} refuge places</span></div>
    </> : <div className="empty-plan"><b>No eligible route</b><span>Estimated time: N/A</span></div>}
    {baseline.plans.length > 1 && <div className="alternatives"><div className="alternative-heading"><span>OTHER FEASIBLE OPTIONS</span><span>{baseline.plans.length - 1}</span></div>{baseline.plans.map((plan, index) => index === selectedPlan ? null : <button type="button" className="alternative-row" key={`${plan.team}-${plan.refuge}`} onClick={() => onSelect(plan, index)}><span><b>{plan.team}</b><Icon name="arrow" size={13} /><b>{plan.refuge}</b></span><small>{plan.minutes} min</small></button>)}</div>}
    {baseline.rejected.length > 0 && <details className="rejected-details"><summary>Ineligible options <span>{baseline.rejected.length}</span></summary><div>{baseline.rejected.map(item => <p key={`${item.team}-${item.refuge}`}><b>{item.team} → {item.refuge}</b><span>{item.reason}</span></p>)}</div></details>}
    <div className="proposal-disclaimer"><Icon name="shield" size={14} /> Proposal only · Requires human review · Not dispatched</div>
  </section>
}
