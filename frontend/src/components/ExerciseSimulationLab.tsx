import { useEffect, useReducer, useState, type FormEvent } from 'react'
import type { V2Request, V2Response } from '../services/apiV2'
import { initialSimulationLab, simulationLabReducer } from '../services/simulationLabState'
import type { ExerciseSnapshot, SimulationEdits } from '../types/v2'

type SimulationDelivery = { runId: number; result: V2Response<'simulate'> } | { runId: number; error: string }

export function ExerciseSimulationLab({ snapshot, current, delivery, onPrepared }: {
  snapshot: ExerciseSnapshot | null
  current: boolean
  delivery?: SimulationDelivery
  onPrepared?: (runId: number, request: V2Request<'simulate'>) => void
}) {
  const available = current && !!snapshot && ['REVIEWED', 'ASSIGNED'].includes(snapshot.incident.status)
  const revision = snapshot?.revision ?? null
  const [lab, dispatch] = useReducer(simulationLabReducer, undefined, () => initialSimulationLab(revision, available))
  const [people, setPeople] = useState('')
  const [inputError, setInputError] = useState<string | null>(null)

  useEffect(() => { dispatch({ type: 'context', revision, available }) }, [revision, available])
  useEffect(() => {
    if (!delivery) return
    if ('result' in delivery) dispatch({ type: 'received', runId: delivery.runId, result: delivery.result })
    else dispatch({ type: 'failed', runId: delivery.runId, message: delivery.error })
  }, [delivery])

  function edit(edits: SimulationEdits) {
    setInputError(null)
    dispatch({ type: 'edit', edits })
  }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!available || revision === null || lab.revision !== revision || !lab.available) return
    if (people !== '' && (!Number.isInteger(Number(people)) || Number(people) < 1 || Number(people) > 100)) {
      setInputError('Enter a whole number from 1 to 100, or leave the current group size unchanged.')
      return
    }
    setInputError(null)
    dispatch({ type: 'prepare' })
    onPrepared?.(lab.runId + 1, { revision, edits: { ...lab.edits, ...(lab.edits.close ? { close: [...lab.edits.close] } : {}) } })
  }

  function reset() {
    setPeople('')
    setInputError(null)
    dispatch({ type: 'reset' })
  }

  const result = lab.result
  const stale = lab.stale || (!!result && (!available || result.revision !== revision))
  return <div className="simulation-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">WHAT-IF WORKSPACE</div><h2>Simulation Lab</h2><p>Hypothetical changes to the confirmed exercise snapshot.</p></div><span className="resource-exercise-badge">EXERCISE ONLY</span></header>
    <div className="simulation-scope-note">Simulation results never change the exercise, reservations or prepared operations.</div>
    <div className="simulation-workspace">
      <section className="panel simulation-config" aria-label="Hypothetical configuration">
        <div className="panel-heading"><div><div className="eyebrow">CONFIGURATION</div><h3>What-if edits</h3></div></div>
        {!available ? <p className="simulation-lock-note" role="status">{snapshot && !current ? 'The exercise snapshot is stale. Refresh it before preparing a simulation.' : 'A current REVIEWED or ASSIGNED exercise is required.'}</p> : null}
        <form onSubmit={prepare} noValidate>
          <fieldset className="simulation-exercise-fields" disabled={!available}>
            <div className="simulation-control-group"><label htmlFor="hypothetical-people">People (optional)</label>{' '}
              <input id="hypothetical-people" type="number" min="1" max="100" step="1" value={people} placeholder={String(snapshot?.incident.people ?? '')} onChange={event => {
                const value = event.target.value; setPeople(value)
                const { people: _previous, ...rest } = lab.edits
                edit(value === '' ? rest : { ...rest, people: Number(value) })
              }} />
            </div>
            <div className="simulation-control-group"><label htmlFor="hypothetical-team">Remove team (optional)</label>{' '}
              <select id="hypothetical-team" value={lab.edits.removeTeam ?? ''} onChange={event => edit({ ...lab.edits, removeTeam: event.target.value === 'Alpha' ? 'Alpha' : event.target.value === 'Bravo' ? 'Bravo' : null })}>
                <option value="">None</option><option value="Alpha">Alpha</option><option value="Bravo">Bravo</option>
              </select>
            </div>
            <div className="simulation-control-group"><b>Additional road closures</b>
              {snapshot?.edges.map(([from, to]) => `${from}-${to}`).filter(id => !snapshot.closed.includes(id)).map(id => <label className="simulation-toggle-row" key={id}>
                <input type="checkbox" checked={lab.edits.close?.includes(id) ?? false} onChange={event => {
                  const closed = lab.edits.close ?? []
                  edit({ ...lab.edits, close: event.target.checked ? [...closed, id] : closed.filter(value => value !== id) })
                }} /> {id}
              </label>)}
            </div>
            <label className="simulation-toggle-row"><input type="checkbox" checked={lab.edits.openJ ?? false} onChange={event => edit({ ...lab.edits, openJ: event.target.checked })} /> Include hypothetical Temporary J</label>
            <div className="simulation-control-actions"><button type="submit" className="button-primary" disabled={!!lab.pending}>Prepare simulation</button>{' '}
              <button type="button" className="button-secondary" onClick={reset}>Reset</button></div>
          </fieldset>
        </form>
        {inputError && <p role="alert">{inputError}</p>}
        {lab.pending && <p role="status">Waiting for a simulation response at R{lab.pending.revision}.</p>}
        {lab.pending && !onPrepared && <p>No simulation provider is connected in this checkpoint.</p>}
      </section>
      <section className="panel simulation-result-panel" aria-label="Hypothetical simulation result">
        <div className="panel-heading"><div><div className="eyebrow">SIMULATION ONLY</div><h3>Hypothetical result</h3></div></div>
        {lab.error && <p role="alert">{lab.error}</p>}
        {stale && <p role="status">Previous result is stale.</p>}
        {!result ? <p>{lab.pending ? 'Waiting for a result.' : 'No simulation result yet.'}</p> : <>
          <p>R{result.revision} · Coverage {result.covered}/{result.people}</p>
          {result.plans.length ? <ul>{result.plans.map((plan, index) => <li key={`${plan.team}-${plan.refuge}-${index}`}>
            {plan.team} to {plan.refuge} · {plan.minutes} simulated min · {plan.path.join(' → ')}
          </li>)}</ul> : <p>No eligible plan · Time N/A</p>}
          {result.rejected.length > 0 && <details><summary>Ineligible options ({result.rejected.length})</summary>
            {result.rejected.map(item => <p key={`${item.team}-${item.refuge}`}>{item.team} to {item.refuge} · {item.reason}</p>)}
          </details>}
        </>}
      </section>
    </div>
  </div>
}
