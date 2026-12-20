import { useEffect, useState } from 'react'
import { canCloseRoad, canonicalRoads, useExerciseStore } from '../services/ExerciseStore'

export function ExerciseClosures() {
  const exercise = useExerciseStore()
  const { snapshot, operationDraft, dispatch, submitClosure } = exercise
  const [edge, setEdge] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  useEffect(() => { setConfirming(false); setSubmitting(false) }, [snapshot?.revision, exercise.status, exercise.stale])
  const roads = snapshot ? canonicalRoads(snapshot).filter(id => !snapshot.closed.includes(id)) : []
  const allowed = !!edge && canCloseRoad(exercise, edge)
  const plan = snapshot?.plan
  const affected = !!plan && plan.status !== 'COMPLETED' && plan.path.slice(1).some((node, index) => {
    const previous = plan.path[index]
    return `${previous}-${node}` === edge || `${node}-${previous}` === edge
  })

  async function confirmClosure() {
    if (!allowed || !snapshot || submitting) return
    setSubmitting(true)
    try {
      await submitClosure({
        eventId: crypto.randomUUID(),
        edgeId: edge,
        status: 'CLOSED',
        revision: snapshot.revision,
      })
      setConfirming(false)
      setEdge('')
    } finally {
      setSubmitting(false)
    }
  }

  return <section className="panel exercise-closure-card" aria-label="Exercise road closures">
    <div className="panel-heading"><div><div className="eyebrow">EXERCISE ONLY</div><h2>Road closure</h2></div></div>
    <div className="exercise-panel-body">
    {!snapshot || exercise.status !== 'connected' || exercise.stale ? <p>A current confirmed snapshot is required to prepare a closure.</p> : <>
      {roads.length ? <div className="closure-road-body">
        <div className="closure-road-field">
        <label htmlFor="exercise-closure-road">Open road</label>
        <select id="exercise-closure-road" value={edge} disabled={!!operationDraft || submitting} onChange={event => { setEdge(event.target.value); setConfirming(false) }}>
          <option value="">Select a road</option>{roads.map(id => <option key={id} value={id}>{id}</option>)}
        </select></div>
        {allowed && (confirming ? <div className="operations-selected-detail" role="group" aria-label="Confirm road closure">
          <p>Confirm closure of {edge} at R{snapshot.revision}?</p>
          <p>{affected ? snapshot.incident.status === 'CONTACTED' ? 'This road crosses the contacted plan. Human intervention is required if it becomes invalid.' : 'This road crosses the current plan. The existing reservation remains until a replacement is approved.' : 'This road does not cross the current active plan.'}</p>
          <button type="button" className="button-primary" disabled={submitting} onClick={() => void confirmClosure()}>
            {submitting ? 'Submitting...' : 'Confirm closure'}
          </button>{' '}
          <button type="button" className="button-secondary" disabled={submitting} onClick={() => setConfirming(false)}>Cancel</button>
        </div> : <button type="button" className="button-primary" onClick={() => setConfirming(true)}>Review closure</button>)}
      </div> : <p>No open roads are available to close.</p>}
    </>}
    {operationDraft && <div className="operations-selected-detail" role="status">
      <p>{operationDraft.kind === 'approval' ? `Approval prepared for ${operationDraft.request.team} to ${operationDraft.request.refuge}` : `Closure prepared for ${operationDraft.request.edgeId}`} at R{operationDraft.request.revision}.</p>
      <button type="button" className="button-secondary" onClick={() => dispatch({ type: 'clear-operation' })}>Discard prepared request</button>
    </div>}
    </div>
  </section>
}
