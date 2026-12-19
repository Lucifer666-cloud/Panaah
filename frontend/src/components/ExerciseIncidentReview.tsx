import { useEffect, useState, type FormEvent } from 'react'
import { useExerciseStore } from '../services/ExerciseStore'

export function ExerciseIncidentReview() {
  const { snapshot, status, stale, reviewDraft, dispatch, submitReview } = useExerciseStore()
  const [people, setPeople] = useState(String(snapshot?.incident.people ?? ''))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const canPrepare = !!snapshot && status === 'connected' && !stale && snapshot.incident.status === 'REPORTED'

  useEffect(() => { setSubmitting(false) }, [snapshot?.revision, status, stale, reviewDraft])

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

  async function confirmReview() {
    if (!reviewDraft || submitting) return
    setSubmitting(true)
    try {
      await submitReview(reviewDraft)
    } finally {
      setSubmitting(false)
    }
  }

  return <section className="panel" aria-label="Exercise incident review">
    <div className="panel-heading"><div><div className="eyebrow">EXERCISE ONLY</div><h2>Incident review</h2></div></div>
    <div className="exercise-panel-body">
    {!snapshot ? <p>No confirmed exercise snapshot is available.</p> : <>
      <div className="incident-review-summary">
        <div className="incident-review-identity"><b>{snapshot.incident.id}</b><span>Node {snapshot.incident.node}</span></div>
        <div className="incident-review-status"><span className="incident-status-pill">{snapshot.incident.status}</span>
          <span className="incident-revision">R{snapshot.revision}{stale ? ' · stale' : ''}</span></div>
      </div>
      <p className="incident-review-group">Reported group &middot; <b>{snapshot.incident.people} people</b></p>
      {canPrepare ? <form onSubmit={prepareReview} noValidate>
        <label htmlFor="review-people">People in group</label>{' '}
        <input id="review-people" type="number" min="1" max="100" step="1" value={people} onChange={event => {
          setPeople(event.target.value); setError(null); if (reviewDraft) dispatch({ type: 'clear-review' })
        }} />{' '}
        <button type="submit" className="button-primary" disabled={submitting}>Prepare review</button>
        {error && <p role="alert">{error}</p>}
        {reviewDraft && <div role="status"><p>Review prepared for {reviewDraft.people} people at R{reviewDraft.revision}.</p>
          <button type="button" className="button-primary" disabled={submitting} onClick={() => void confirmReview()}>
            {submitting ? 'Submitting...' : 'Confirm review'}
          </button>{' '}
          <button type="button" className="button-secondary" disabled={submitting} onClick={() => dispatch({ type: 'clear-review' })}>Discard draft</button></div>}
      </form> : <p className="incident-review-notice">{stale || status !== 'connected' ? 'A current confirmed snapshot is required to prepare a review.' : 'This incident has already moved beyond the reported state.'}</p>}
    </>}
    </div>
  </section>
}
