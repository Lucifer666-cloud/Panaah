import { useState } from 'react'
import { useExerciseStore } from '../services/ExerciseStore'
import {
  clearOperatorToken,
  setOperatorToken,
  setV2BackendMode,
} from '../services/apiV2Client'
import {
  clearCloudSession,
  getCloudConfig,
  getCloudSession,
  isCloudSessionExpired,
  signInWithCognito,
} from '../services/cognitoAuth'

export function ExerciseConnection() {
  const {
    mode,
    status,
    revision,
    stale,
    message,
    dispatch,
    connectExercise,
    disconnectExercise,
  } = useExerciseStore()

  const [sourceKind, setSourceKind] = useState<'fixtures' | 'local' | 'cloud'>(
    mode === 'fixtures' ? 'fixtures' : 'local'
  )
  const [tokenInput, setTokenInput] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [signingIn, setSigningIn] = useState(false)

  const cloudConfig = getCloudConfig()
  const cloudSession = getCloudSession()
  const cloudExpired = isCloudSessionExpired()

  const handleSelectFixtures = () => {
    setAuthError(null)
    setSourceKind('fixtures')
    setV2BackendMode('local')
    dispatch({ type: 'select-mode', mode: 'fixtures' })
  }

  const handleSelectLocal = () => {
    setAuthError(null)
    setSourceKind('local')
    setV2BackendMode('local')
    dispatch({ type: 'select-mode', mode: 'exercise' })
  }

  const handleSelectCloud = () => {
    setAuthError(null)
    setSourceKind('cloud')
    setV2BackendMode('cloud')
    dispatch({ type: 'select-mode', mode: 'exercise' })
  }

  const handleLocalConnect = async () => {
    setAuthError(null)
    setV2BackendMode('local')
    setOperatorToken(tokenInput)
    dispatch({ type: 'select-mode', mode: 'exercise' })
    await connectExercise()
  }

  const handleCloudSignIn = async () => {
    setAuthError(null)
    setSigningIn(true)
    try {
      setV2BackendMode('cloud')
      await signInWithCognito(username, password)
      setPassword('')
      dispatch({ type: 'select-mode', mode: 'exercise' })
      await connectExercise()
    } catch (err) {
      setPassword('')
      const msg =
        err instanceof Error ? err.message : 'Cognito sign-in failed.'
      setAuthError(msg)
    } finally {
      setSigningIn(false)
    }
  }

  const handleDisconnect = () => {
    setTokenInput('')
    setPassword('')
    setAuthError(null)
    clearOperatorToken()
    clearCloudSession()
    setV2BackendMode('local')
    disconnectExercise()
  }

  return (
    <section
      className="panel dashboard-source-card"
      aria-label="Exercise data source"
    >
      <div className="panel-heading">
        <div>
          <div className="eyebrow">EXERCISE ONLY</div>
          <h2>Dashboard data source</h2>
        </div>
      </div>

      <div
        className="simulation-control-actions"
        role="group"
        aria-label="Select data source"
      >
        {import.meta.env.DEV && (
          <button
            type="button"
            className={
              sourceKind === 'fixtures' ? 'button-primary' : 'button-secondary'
            }
            aria-pressed={sourceKind === 'fixtures'}
            onClick={handleSelectFixtures}
          >
            Fixture demo
          </button>
        )}
        <button
          type="button"
          className={
            sourceKind === 'local' && mode === 'exercise'
              ? 'button-primary'
              : 'button-secondary'
          }
          aria-pressed={sourceKind === 'local' && mode === 'exercise'}
          onClick={handleSelectLocal}
        >
          Local exercise (127.0.0.1)
        </button>
        <button
          type="button"
          className={
            sourceKind === 'cloud' && mode === 'exercise'
              ? 'button-primary'
              : 'button-secondary'
          }
          aria-pressed={sourceKind === 'cloud' && mode === 'exercise'}
          onClick={handleSelectCloud}
        >
          AWS Cloud Exercise
        </button>
        {mode === 'exercise' && (
          <button
            type="button"
            className="button-secondary"
            onClick={handleDisconnect}
          >
            Sign out &amp; disconnect
          </button>
        )}
      </div>

      {mode === 'exercise' && sourceKind === 'local' && (
        <div className="connection-token-row">
          <label htmlFor="v2-operator-token">
            Operator token (in-memory only)
          </label>
          <input
            id="v2-operator-token"
            type="password"
            autoComplete="off"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste local v2 operator token"
          />
          <button
            type="button"
            className="button-secondary"
            onClick={handleLocalConnect}
          >
            Connect local
          </button>
        </div>
      )}

      {mode === 'exercise' && sourceKind === 'cloud' && (
        <div className="connection-token-row">
          <p className="muted">
            EXERCISE ONLY · Cognito USER_PASSWORD_AUTH (AccessToken in memory
            only) · {cloudConfig.region} · {cloudConfig.apiBaseUrl} · Client{' '}
            {cloudConfig.appClientId}
          </p>
          <label htmlFor="cognito-username">Cognito username</label>
          <input
            id="cognito-username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Enter exercise operator username"
          />
          <label htmlFor="cognito-password">
            Password (in-memory only, not persisted)
          </label>
          <input
            id="cognito-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
          />
          <button
            type="button"
            className="button-primary"
            disabled={signingIn}
            onClick={handleCloudSignIn}
          >
            {signingIn ? 'Signing in…' : 'Sign in & fetch state'}
          </button>
          {cloudSession && (
            <p role="status">
              Signed in as {cloudSession.username} (in-memory AccessToken
              active).
            </p>
          )}
          {cloudExpired && (
            <p role="alert">
              Cognito session expired. Sign in again to reauthenticate.
            </p>
          )}
          {authError && <p role="alert">{authError}</p>}
        </div>
      )}

      <p role="status" aria-live="polite">
        {mode === 'fixtures' && import.meta.env.DEV
          ? 'Showing local fixtures.'
          : `Connection: ${status}.`}
        {mode === 'exercise' &&
          revision !== null &&
          ` Revision R${revision}${stale ? ' (stale)' : ''}.`}
      </p>
      {mode === 'exercise' && message && <p role="status">{message}</p>}
      {mode === 'exercise' && revision === null && (
        <p>No confirmed exercise snapshot is available yet.</p>
      )}
    </section>
  )
}