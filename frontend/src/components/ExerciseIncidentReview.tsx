import { useState, type FormEvent } from 'react'
import { useExerciseStore } from '../services/ExerciseStore'

export function ExerciseIncidentReview() {
  const { snapshot, status, stale, reviewDraft, dispatch } = useExerciseStore()
  const [people, setPeople] = useState(String(snapshot?.incident.people ?? ''))
  const [error, setError] = useState<string | null>(null)
  const canPrepare = !!snapshot && status === 'connected' && !stale && snapshot.incident.status === 'REPORTED'

  function prepareReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const count = Number(people)
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      setError('Enter a whole number from 1 to 100.')
      return
    }
    if (!canPrepare || !snapshot) return
    setError(null)
    dispatch({ type: 'prepare-review', request: { incidentId: snapshot.incident.id, people: count, revision: snapshot.revision } })
  }

  return <section className="panel" aria-label="Exercise incident review">
    <div className="panel-heading"><div><div className="eyebrow">EXERCISE ONLY</div><h2>Incident review</h2></div></div>
    {!snapshot ? <p>No confirmed exercise snapshot is available.</p> : <>
      <div className="resource-fields">
        <div><b>{snapshot.incident.id}</b> &middot; Node {snapshot.incident.node}</div>
        <div>Status {snapshot.incident.status} &middot; R{snapshot.revision}{stale ? ' (stale)' : ''}</div>
        <div>Reported group · {snapshot.incident.people} people</div>
      </div>
      {canPrepare ? <form onSubmit={prepareReview} noValidate>
        <label htmlFor="review-people">People in group</label>{' '}
        <input id="review-people" type="number" min="1" max="100" step="1" value={people} onChange={event => {
          setPeople(event.target.value); setError(null); if (reviewDraft) dispatch({ type: 'clear-review' })
        }} />{' '}
        <button type="submit" className="button-primary">Prepare review</button>
        {error && <p role="alert">{error}</p>}
        {reviewDraft && <div role="status"><p>Review prepared for {reviewDraft.people} people at R{reviewDraft.revision}. Awaiting backend confirmation.</p>
          <button type="button" className="button-secondary" onClick={() => dispatch({ type: 'clear-review' })}>Discard draft</button></div>}
      </form> : <p>{stale || status !== 'connected' ? 'A current confirmed snapshot is required to prepare a review.' : 'This incident has already moved beyond the reported state.'}</p>}
    </>}
  </section>
}
