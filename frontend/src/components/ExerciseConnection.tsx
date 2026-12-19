
import { useState } from 'react'
import { useExerciseStore } from '../services/ExerciseStore'
import { clearOperatorToken, setOperatorToken } from '../services/apiV2Client'

export function ExerciseConnection() {
  const { mode, status, revision, stale, message, dispatch, connectExercise, disconnectExercise } =
    useExerciseStore()
  const [tokenInput, setTokenInput] = useState('')

  const handleConnect = async () => {
    setOperatorToken(tokenInput)
    dispatch({ type: 'select-mode', mode: 'exercise' })
    await connectExercise()
  }

  const handleDisconnect = () => {
    setTokenInput('')
    clearOperatorToken()
    disconnectExercise()
  }

  return (
    <section className="panel dashboard-source-card" aria-label="Exercise data source">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">EXERCISE ONLY</div>
          <h2>Dashboard data source</h2>
        </div>
      </div>

      <div className="simulation-control-actions" role="group" aria-label="Select data source">
        {import.meta.env.DEV && <button
          type="button"
          className={mode === 'fixtures' ? 'button-primary' : 'button-secondary'}
          aria-pressed={mode === 'fixtures'}
          onClick={() => dispatch({ type: 'select-mode', mode: 'fixtures' })}
        >
          Fixture demo
        </button>}
        <button
          type="button"
          className={mode === 'exercise' ? 'button-primary' : 'button-secondary'}
          aria-pressed={mode === 'exercise'}
          onClick={handleConnect}
        >
          Exercise state
        </button>
        {mode === 'exercise' && (
          <button type="button" className="button-secondary" onClick={handleDisconnect}>
            Clear token &amp; disconnect
          </button>
        )}
      </div>

      {mode === 'exercise' && (
        <div className="connection-token-row">
          <label htmlFor="v2-operator-token">Operator token (in-memory only)</label>
          <input
            id="v2-operator-token"
            type="password"
            autoComplete="off"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste local v2 operator token"
          />
          <button type="button" className="button-secondary" onClick={handleConnect}>
            Reconnect
          </button>
        </div>
      )}

      <p role="status" aria-live="polite">
        {mode === 'fixtures' && import.meta.env.DEV ? 'Showing local fixtures.' : `Connection: ${status}.`}
        {mode === 'exercise' && revision !== null && ` Revision R${revision}${stale ? ' (stale)' : ''}.`}
      </p>
      {mode === 'exercise' && message && <p role="status">{message}</p>}
      {mode === 'exercise' && revision === null && <p>No confirmed exercise snapshot is available yet.</p>}
    </section>
  )
}
