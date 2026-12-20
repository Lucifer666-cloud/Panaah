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
  const [showConfigDetails, setShowConfigDetails] = useState(false)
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
        <div
          style={{
            marginTop: '16px',
            padding: '16px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label
              htmlFor="v2-operator-token"
              style={{ fontSize: '12px', color: '#cbd5e1' }}
            >
              Operator token (in-memory only)
            </label>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '10px',
                alignItems: 'center',
              }}
            >
              <input
                id="v2-operator-token"
                type="password"
                autoComplete="off"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste local v2 operator token"
                style={{
                  flex: '1 1 260px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  background: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <button
                type="button"
                className="button-secondary"
                onClick={handleLocalConnect}
              >
                Connect local
              </button>
            </div>
          </div>
        </div>
      )}

      {mode === 'exercise' && sourceKind === 'cloud' && (
        <div
          style={{
            marginTop: '16px',
            padding: '16px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {/* Line 1: badges + config toggle */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px',
                alignItems: 'center',
              }}
            >
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  background: 'rgba(16, 185, 129, 0.14)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  color: '#6ee7b7',
                }}
              >
                Cognito Auth
              </span>
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  background: 'rgba(30, 41, 59, 0.9)',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  color: '#cbd5e1',
                }}
              >
                {cloudConfig.region}
              </span>
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  background: 'rgba(30, 41, 59, 0.9)',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  color: '#cbd5e1',
                }}
              >
                In-memory session
              </span>
            </div>

            <button
              type="button"
              className="button-secondary"
              onClick={() => setShowConfigDetails((prev) => !prev)}
            >
              {showConfigDetails ? 'Hide config' : 'Config details'}
            </button>
          </div>

          {/* Optional config details on separate lines */}
          {showConfigDetails && (
            <div
              style={{
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                background: 'rgba(2, 6, 23, 0.65)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                fontSize: '12px',
              }}
            >
              <div>
                <div style={{ color: '#94a3b8' }}>API Endpoint</div>
                <div style={{ fontFamily: 'monospace', color: '#e2e8f0' }}>
                  {cloudConfig.apiBaseUrl}
                </div>
              </div>
              <div>
                <div style={{ color: '#94a3b8' }}>App Client ID</div>
                <div style={{ fontFamily: 'monospace', color: '#e2e8f0' }}>
                  {cloudConfig.appClientId}
                </div>
              </div>
            </div>
          )}

          {/* Line 2: username field */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label
              htmlFor="cognito-username"
              style={{ fontSize: '12px', color: '#cbd5e1' }}
            >
              Cognito username
            </label>
            <input
              id="cognito-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter exercise operator username"
              style={{
                width: '100%',
                maxWidth: '460px',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#0f172a',
                color: '#f8fafc',
              }}
            />
          </div>

          {/* Line 3: password field */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label
              htmlFor="cognito-password"
              style={{ fontSize: '12px', color: '#cbd5e1' }}
            >
              Password (in-memory only, not persisted)
            </label>
            <input
              id="cognito-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              style={{
                width: '100%',
                maxWidth: '460px',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#0f172a',
                color: '#f8fafc',
              }}
            />
          </div>

          {/* Line 4: submit button */}
          <div>
            <button
              type="button"
              className="button-primary"
              disabled={signingIn}
              onClick={handleCloudSignIn}
            >
              {signingIn ? 'Signing in…' : 'Sign in & fetch state'}
            </button>
          </div>

          {cloudSession && (
            <p role="status" style={{ margin: 0, color: '#6ee7b7' }}>
              Signed in as {cloudSession.username} (in-memory AccessToken
              active).
            </p>
          )}
          {cloudExpired && (
            <p role="alert" style={{ margin: 0, color: '#fcd34d' }}>
              Cognito session expired. Sign in again to reauthenticate.
            </p>
          )}
          {authError && (
            <p role="alert" style={{ margin: 0, color: '#fda4af' }}>
              {authError}
            </p>
          )}
        </div>
      )}

      <div
        style={{
          marginTop: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
        }}
      >
        <p role="status" aria-live="polite" style={{ margin: 0 }}>
          {mode === 'fixtures' && import.meta.env.DEV
            ? 'Showing local fixtures.'
            : `Connection: ${status}.`}
          {mode === 'exercise' &&
            revision !== null &&
            ` Revision R${revision}${stale ? ' (stale)' : ''}.`}
        </p>
        {mode === 'exercise' && message && (
          <p role="status" style={{ margin: 0 }}>
            {message}
          </p>
        )}
        {mode === 'exercise' && revision === null && (
          <p style={{ margin: 0, color: '#94a3b8' }}>
            No confirmed exercise snapshot is available yet.
          </p>
        )}
      </div>
    </section>
  )
}