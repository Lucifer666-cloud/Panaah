
import { useState } from 'react'
import type { FixtureCase, SimulationResult } from '../types'
import { runSimulation } from '../services/simulation'
import { Icon } from './Icon'
import { fixtureCaseLabels } from '../services/fixtures'

export function FixtureCheck({ cases }: { cases: FixtureCase[] }) {
  const [caseIndex, setCaseIndex] = useState(0)
  const [result, setResult] = useState<SimulationResult | null>(null)
  const [resultCaseIndex, setResultCaseIndex] = useState<number | null>(null)
  const [stale, setStale] = useState(false)
  const [message, setMessage] = useState('Choose a fixture check')
  const [busy, setBusy] = useState(false)

  const isStale = stale || resultCaseIndex !== caseIndex

  async function run() {
    const fixture = cases[caseIndex]
    if (!fixture) return

    setBusy(true)
    setStale(true)
    setMessage('Checking...')

    try {
      const output = await runSimulation(fixture.input, fixture)

      setResult(output)
      setResultCaseIndex(caseIndex)
      setStale(false)

      const actualTop = output.plans[0]
      const expectedTop = fixture.output.plans[0]

      const sameTopPlan =
        actualTop === undefined
          ? expectedTop === undefined
          : expectedTop !== undefined &&
            actualTop.team === expectedTop.team &&
            actualTop.refuge === expectedTop.refuge &&
            actualTop.minutes === expectedTop.minutes &&
            actualTop.path.join('|') === expectedTop.path.join('|')

      const matches =
        output.covered === fixture.output.covered &&
        output.people === fixture.output.people &&
        sameTopPlan

      setMessage(
        `${fixtureCaseLabels[caseIndex]} - ${
          matches
            ? 'matches fixture coverage and first-plan time'
            : 'result differs from fixture'
        }`
      )
    } catch (error) {
      setStale(true)

      setMessage(
        `Request failed - ${
          error instanceof Error ? error.message : 'unknown error'
        }${result ? '. Previous result is shown as stale.' : ''}`
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="fixture-check">
      <summary>
        <span>
          <Icon name="activity" size={16} /> Fixture integration check
        </span>
        <small>Six supplied cases</small>
      </summary>

      <div className="fixture-check-body">
        <label htmlFor="fixture-case">Select fixture</label>

        <div className="fixture-controls">
          <select
            id="fixture-case"
            value={caseIndex}
            onChange={event => {
              setCaseIndex(Number(event.target.value))
              setMessage('Choose a fixture check')
            }}
          >
            {cases.map((_, index) => (
              <option key={index} value={index}>
                {fixtureCaseLabels[index] ?? `Case ${index + 1}`}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="button-primary"
            onClick={run}
            disabled={busy}
          >
            {busy ? 'Checking...' : 'Run check'}
          </button>
        </div>

        <p aria-live="polite">{message}</p>

        {result && (
          <div className="fixture-result">
            {isStale && (
              <p className="status-warning">
                Previous result - STALE
                {resultCaseIndex !== null &&
                  ` (${fixtureCaseLabels[resultCaseIndex] ?? 'Previous case'})`}
              </p>
            )}

            Coverage <b>{result.covered}/{result.people}</b>

            <span>
              {result.plans[0]
                ? `${result.plans[0].path.join(' -> ')} - ${result.plans[0].minutes} min`
                : 'No eligible plan - time N/A'}
            </span>
          </div>
        )}
      </div>
    </details>
  )
}
