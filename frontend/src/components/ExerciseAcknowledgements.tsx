import { useEffect, useState } from 'react'
import { useExerciseStore } from '../services/ExerciseStore'
import type { StatusRequest } from '../types/v2'

export function ExerciseAcknowledgements() {
  const { snapshot, status, stale, operationDraft, submitStatus } = useExerciseStore()
  const [draft, setDraft] = useState<StatusRequest | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const plan = snapshot?.plan
  const next = snapshot?.incident.status === 'ASSIGNED' ? 'CONTACTED'
    : snapshot?.incident.status === 'CONTACTED' ? 'ARRIVED' : null
  const available = status === 'connected' && !stale && !operationDraft && plan?.status === 'APPROVED' && next !== null

  useEffect(() => { setDraft(null); setSubmitting(false) }, [snapshot?.revision, status, stale, operationDraft])

  async function handleConfirm() {
    if (!draft || submitting) return
    setSubmitting(true)
    try {
      await submitStatus(draft)
      setDraft(null)
    } finally {
      setSubmitting(false)
    }
  }

  return <section className="panel" aria-label="Exercise acknowledgements">
    <div className="panel-heading"><div><div className="eyebrow">EXERCISE ONLY</div><h2>Plan acknowledgements</h2></div></div>
    <div className="exercise-panel-body">
    {!snapshot || status !== 'connected' || stale ? <p>A current confirmed snapshot is required.</p>
      : !available ? <p>{operationDraft ? 'Discard the prepared operation first.' : 'No acknowledgement is available for this plan.'}</p>
      : <>
        <p>{next === 'CONTACTED' ? 'Acknowledge exercise contact before arrival.' : 'Acknowledge exercise arrival after contact.'}</p>
        {draft ? <div className="operations-selected-detail" role="status">
          <p>{draft.status} prepared for {draft.planId} at R{draft.revision}.</p>
          <button type="button" className="button-primary" disabled={submitting} onClick={() => void handleConfirm()}>
            {submitting ? 'Submitting...' : `Confirm ${draft.status}`}
          </button>
          <button type="button" className="button-secondary" disabled={submitting} onClick={() => setDraft(null)}>Discard draft</button>
        </div> : <button type="button" className="button-primary" onClick={() => {
          if (available && plan && next) setDraft({ planId: plan.id, status: next, revision: snapshot.revision })
        }}>Prepare {next === 'CONTACTED' ? 'contact' : 'arrival'} acknowledgement</button>}
      </>}
    </div>
  </section>
}
