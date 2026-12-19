import { useState } from 'react'
import { useExerciseStore } from '../services/ExerciseStore'

export function ExerciseProposals() {
  const { snapshot, status, stale, proposals, proposalsMessage } = useExerciseStore()
  const [selection, setSelection] = useState(0)
  const current = !!snapshot && status === 'connected' && !stale
  const available = snapshot && ['REVIEWED', 'ASSIGNED'].includes(snapshot.incident.status)
  const result = current && available && proposals?.revision === snapshot.revision ? proposals : null
  const selected = result?.plans[selection] ?? result?.plans[0] ?? null

  return <section className="panel" aria-label="Exercise proposals">
    <div className="panel-heading"><div><div className="eyebrow">EXERCISE ONLY</div><h2>Plan proposals</h2></div></div>
    {!current ? <p>A current confirmed snapshot is required to view proposals.</p>
      : !available ? <p>Proposals are available while the incident is REVIEWED or ASSIGNED.</p>
      : !result ? <p role="status">{proposalsMessage ?? 'Proposals have not been loaded for this revision.'}</p>
      : <>
        <p>R{result.revision} · Coverage {result.covered}/{result.people}</p>
        {result.plans.length ? <>
          <div className="operations-plan-list" role="group" aria-label="Candidate plans">{result.plans.map((plan, index) => <button type="button" key={`${plan.team}-${plan.refuge}-${index}`}
            className={`operations-plan ${selected === plan ? 'selected' : ''}`} aria-pressed={selected === plan} onClick={() => setSelection(index)}>
            <span className="operations-plan-copy"><b>{plan.team} to {plan.refuge}</b><small>{plan.path.join(' → ')}</small></span>
            <span className="operations-plan-time">{plan.minutes}<small>min</small></span>
          </button>)}</div>
          {selected && <p>Selected proposal · {selected.team} to {selected.refuge} · {selected.minutes} simulated min</p>}
          <p>Selection is for inspection only.</p>
        </> : <p>No eligible plan · Time N/A</p>}
        {result.rejected.length > 0 && <details className="rejected-details"><summary>Ineligible options ({result.rejected.length})</summary>
          {result.rejected.map(item => <p key={`${item.team}-${item.refuge}`}>{item.team} to {item.refuge} · {item.reason}</p>)}
        </details>}
      </>}
  </section>
}
