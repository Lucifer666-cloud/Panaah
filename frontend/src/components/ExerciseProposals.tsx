import { useEffect, useState } from 'react'
import { canApprove, useExerciseStore } from '../services/ExerciseStore'

export function ExerciseProposals() {
  const exercise = useExerciseStore()
  const { snapshot, status, stale, proposals, proposalsMessage, fetchProposals, submitApproval } = exercise
  const [selection, setSelection] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loadingProposals, setLoadingProposals] = useState(false)
  useEffect(() => { setConfirming(false); setSubmitting(false) }, [snapshot?.revision, status, stale, proposals])
  const current = !!snapshot && status === 'connected' && !stale
  const available = snapshot && ['REVIEWED', 'ASSIGNED'].includes(snapshot.incident.status)
  const result = current && available && proposals?.revision === snapshot.revision ? proposals : null
  const selected = result?.plans[selection] ?? result?.plans[0] ?? null
  const allowed = !!selected && canApprove(exercise, selected.team, selected.refuge)

  async function handleFetchProposals() {
    if (!current || !available || !snapshot || loadingProposals) return
    setLoadingProposals(true)
    try {
      await fetchProposals()
    } finally {
      setLoadingProposals(false)
    }
  }

 async function confirmApproval() {
    if (!allowed || !selected || !snapshot || submitting) return
    setSubmitting(true)
    try {
      await submitApproval({
        incidentId: snapshot.incident.id,
        team: selected.team,
        refuge: selected.refuge,
        revision: snapshot.revision,
        requestId: crypto.randomUUID(),
      })
      setConfirming(false)
    } finally {
      setSubmitting(false)
    }
  }

  return <section className="panel" aria-label="Exercise proposals">
    <div className="panel-heading"><div><div className="eyebrow">EXERCISE ONLY</div><h2>Plan proposals</h2></div></div>
    <div className="exercise-panel-body">
    {!current ? <p>{stale ? 'The last snapshot is stale. Refresh state and proposals before approval.' : 'A current confirmed snapshot is required to view proposals.'}</p>
      : !available ? <p>Proposals are available while the incident is REVIEWED or ASSIGNED.</p>
      : !result ? <>
        <p role="status">{proposalsMessage ?? 'Proposals have not been loaded for this revision.'}</p>
        <button type="button" className="button-secondary" disabled={loadingProposals} onClick={() => void handleFetchProposals()}>
          {loadingProposals ? 'Loading proposals...' : 'Load proposals'}
        </button>
      </>
      : <>
        <p>R{result.revision} · Coverage {result.covered}/{result.people}</p>
        {result.plans.length ? <>
          <div className="operations-plan-list" role="group" aria-label="Candidate plans">{result.plans.map((plan, index) => <button type="button" key={`${plan.team}-${plan.refuge}-${index}`}
            className={`operations-plan ${selected === plan ? 'selected' : ''}`} aria-pressed={selected === plan} onClick={() => { setSelection(index); setConfirming(false) }}>
            <span className="operations-plan-copy"><b>{plan.team} to {plan.refuge}</b><small>{plan.path.join(' → ')}</small></span>
            <span className="operations-plan-time">{plan.minutes}<small>min</small></span>
          </button>)}</div>
          {selected && <p>Selected proposal · {selected.team} to {selected.refuge} · {selected.minutes} simulated min</p>}
          {allowed && (confirming ? <div className="operations-selected-detail" role="group" aria-label="Confirm plan approval">
            <p>Confirm approval of {selected?.team} to {selected?.refuge} at R{snapshot?.revision}?</p>
            <button type="button" className="button-primary" disabled={submitting} onClick={() => void confirmApproval()}>
              {submitting ? 'Submitting...' : 'Confirm approval'}
            </button>{' '}
            <button type="button" className="button-secondary" disabled={submitting} onClick={() => setConfirming(false)}>Cancel</button>
          </div> : <button type="button" className="button-primary" onClick={() => setConfirming(true)}>Review approval</button>)}
          {!allowed && <p>{exercise.operationDraft ? 'Discard the prepared request before preparing another.' : 'Approval requires a current eligible proposal and an unassigned or invalidated plan.'}</p>}
        </> : <p>No eligible plan · Time N/A</p>}
        {result.rejected.length > 0 && <details className="rejected-details"><summary>Ineligible options ({result.rejected.length})</summary>
          {result.rejected.map(item => <p key={`${item.team}-${item.refuge}`}>{item.team} to {item.refuge} · {item.reason}</p>)}
        </details>}
      </>}
    </div>
  </section>
}
