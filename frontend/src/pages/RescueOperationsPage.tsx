import type { FixtureCase } from '../types'
import { fixtureCaseLabels } from '../services/fixtures'
import { Icon } from '../components/Icon'
import { ExerciseNotice } from '../components/ResourcePageLayout'

export function RescueOperationsPage({ cases, caseIndex, planIndex, onSelectionChange, onPlanSelect, onViewMap }: {
  cases: FixtureCase[]
  caseIndex: number
  planIndex: number
  onSelectionChange: (caseIndex: number, planIndex: number) => void
  onPlanSelect: (caseIndex: number, planIndex: number) => void
  onViewMap: (caseIndex: number, planIndex: number) => void
}) {
  const fixture = cases[caseIndex]
  const result = fixture.output
  const selectedPlan = result.plans[planIndex] ?? null

  return <div className="resource-page operations-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">EXERCISE PLANNING <span className="live-pip" /> LOCAL FIXTURE MODE</div><h2>Rescue Operations</h2><p>Compare supplied case results and inspect candidate plans. Selections are local to this page.</p></div><span className="resource-exercise-badge"><Icon name="shield" size={14} /> DEMO / EXERCISE ONLY</span></header>
    <div className="operations-page-grid">
      <section className="panel operations-cases" aria-labelledby="operations-cases-heading"><div className="panel-heading"><div><div className="eyebrow">SUPPLIED RESPONSES</div><h3 id="operations-cases-heading">Scenario cases</h3></div><span className="resource-count">{cases.length}</span></div><div className="operations-case-list">{cases.map((item, index) => <button type="button" key={index} className={`operations-case ${caseIndex === index ? 'selected' : ''}`} aria-pressed={caseIndex === index} onClick={() => onSelectionChange(index, 0)}><span className="case-number">0{index + 1}</span><span className="operations-case-copy"><b>{fixtureCaseLabels[index] ?? `Case ${index + 1}`}</b><small>{item.output.covered}/{item.output.people} covered · {item.output.plans.length ? `${item.output.plans.length} candidate plans` : 'No feasible plan'}</small></span><Icon name="chevron" size={14} /></button>)}</div></section>

      <section className="panel operations-result" aria-labelledby="operations-result-heading">
        <div className="panel-heading"><div><div className="eyebrow">CASE RESULT</div><h3 id="operations-result-heading">{fixtureCaseLabels[caseIndex] ?? `Case ${caseIndex + 1}`}</h3></div><span className={`route-availability ${selectedPlan ? 'is-available' : 'is-unavailable'}`}><i />{selectedPlan ? 'Candidate available' : 'No feasible route'}</span></div>
        <div className="operations-metrics"><div><small>PLANNING COVERAGE</small><b>{result.covered}<span> / {result.people}</span></b></div><div><small>AVAILABLE FIXTURE PLANS</small><b>{result.plans.length}</b></div><div><small>TRAVEL TIME</small><b>{selectedPlan ? `${selectedPlan.minutes}` : 'N/A'}<span>{selectedPlan ? ' simulated min' : ''}</span></b></div></div>
        {result.plans.length ? <div className="operations-plan-area"><div className="operations-section-heading"><div><div className="eyebrow">CANDIDATE PLANS</div><small>Select a plan to inspect its fixture route.</small></div><span>{result.plans.length} options</span></div><div className="operations-plan-list">{result.plans.map((plan, index) => <button type="button" key={`${plan.team}-${plan.refuge}-${index}`} className={`operations-plan ${planIndex === index ? 'selected' : ''}`} aria-pressed={planIndex === index} onClick={() => onPlanSelect(caseIndex, index)}><span className="plan-radio"/><span className="operations-plan-copy"><b>{plan.team} <i>to</i> {plan.refuge}</b><small>{plan.path.join(' → ')}</small></span><span className="operations-plan-time">{plan.minutes}<small>min</small></span></button>)}</div>
          {selectedPlan && <div className="operations-selected-detail"><div className="selected-detail-title"><span className="inspector-type type-route">Fixture proposal</span><span>Not an assignment</span></div><div className="operations-detail-grid"><div><small>TEAM IN PLAN</small><b>{selectedPlan.team}</b></div><div><small>DESTINATION IN PLAN</small><b>{selectedPlan.refuge}</b></div><div className="full-width"><small>ORDERED ROUTE</small><b>{selectedPlan.path.join(' → ')}</b></div><div><small>ESTIMATED DURATION</small><b>{selectedPlan.minutes} simulated min</b></div><div><small>CASE COVERAGE</small><b>{result.covered}/{result.people} people</b></div></div><button type="button" className="button-primary" onClick={() => onViewMap(caseIndex, planIndex)}><Icon name="map" size={15} /> View selected route on Network Map</button></div>}
        </div> : <div className="operations-no-plan"><span><Icon name="alert" size={18} /></span><div><b>No eligible plan in this case</b><p>Planning coverage is {result.covered}/{result.people}. Estimated travel time is N/A because no plan is supplied.</p></div><button type="button" className="button-secondary" onClick={() => onViewMap(caseIndex, 0)}><Icon name="map" size={14} /> View case on Network Map</button></div>}
        {result.rejected.length > 0 && <details className="rejected-details operations-rejected"><summary>Fixture rejection reasons <span>{result.rejected.length}</span></summary><div>{result.rejected.map(item => <p key={`${item.team}-${item.refuge}`}><b>{item.team} → {item.refuge}</b><span>{item.reason}</span></p>)}</div></details>}
        <ExerciseNotice>All plans are fixture proposals. Nothing is assigned, contacted, reserved or dispatched.</ExerciseNotice>
      </section>
    </div>
  </div>
}
