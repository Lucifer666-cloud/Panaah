import { useExerciseStore } from '../services/ExerciseStore'

export function ExerciseConnection() {
  const { mode, status, revision, stale, message, dispatch } = useExerciseStore()
  return <section className="panel" aria-label="Exercise data source">
    <div className="panel-heading"><div><div className="eyebrow">EXERCISE ONLY</div><h2>Dashboard data source</h2></div></div>
    <div className="simulation-control-actions" role="group" aria-label="Select data source">
      <button type="button" className={mode === 'fixtures' ? 'button-primary' : 'button-secondary'} aria-pressed={mode === 'fixtures'} onClick={() => dispatch({ type: 'select-mode', mode: 'fixtures' })}>Fixture demo</button>
      <button type="button" className={mode === 'exercise' ? 'button-primary' : 'button-secondary'} aria-pressed={mode === 'exercise'} onClick={() => dispatch({ type: 'select-mode', mode: 'exercise' })}>Exercise state</button>
    </div>
    <p role="status" aria-live="polite">
      {mode === 'fixtures' ? 'Showing local fixtures.' : `Connection: ${status}.`}
      {mode === 'exercise' && revision !== null && ` Revision R${revision}${stale ? ' (stale)' : ''}.`}
    </p>
    {mode === 'exercise' && message && <p role="status">{message}</p>}
    {mode === 'exercise' && revision === null && <p>No confirmed exercise snapshot is available yet.</p>}
  </section>
}
