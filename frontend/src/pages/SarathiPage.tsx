import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { useExerciseStore } from '../services/ExerciseStore'
import { apiV2Client } from '../services/apiV2Client'
import { caseUnavailable, loadReference, questions, runSarathi, type Answer, type CaseId } from '../services/sarathi'
import type { PlanningResult } from '../types/v2'
import './sarathi.css'

function PlanningEvidence({ result }: { result: PlanningResult<'EXERCISE' | 'SIMULATION'> }) {
  const plan = result.plans[0]
  return <>
    <div className="sarathi-metrics">
      <div><span>Modeled coverage</span><strong className={result.covered === result.people ? 'sarathi-good' : 'sarathi-warn'}>{result.covered}/{result.people}</strong></div>
      <div><span>Top eligible plan</span><strong>{plan ? `${plan.minutes} min` : 'N/A'}</strong></div>
      <div><span>Eligible options</span><strong>{result.plans.length}</strong></div>
    </div>
    {plan ? <div className="sarathi-route">
      <div><span>Top proposal</span><b>{plan.team} → {plan.refuge}</b></div>
      <div className="sarathi-path" aria-label={`Route: ${plan.path.join(' to ')}`}>{plan.path.map((node, i) => <span key={`${node}-${i}`}>{i > 0 && <Icon name="arrow" size={14}/>}<b>{node}</b></span>)}</div>
    </div> : <div className="sarathi-no-plan"><Icon name="alert" size={19}/> No eligible plan</div>}
    <p className="sarathi-caption">Road closures in this analysis: {result.closed.join(', ') || 'None'}</p>
    {result.plans.length > 1 && <details><summary>Ranked alternatives ({result.plans.length - 1})</summary>
      {result.plans.slice(1).map(p => <p key={`${p.team}-${p.refuge}`}>{p.team} → {p.refuge} · {p.minutes} min · {p.path.join(' → ')}</p>)}
    </details>}
    {!!result.rejected.length && <details><summary>Ineligible options ({result.rejected.length})</summary>
      {result.rejected.map(p => <p key={`${p.team}-${p.refuge}`}>{p.team} → {p.refuge}: {p.reason}</p>)}
    </details>}
  </>
}

function Evidence({ answer }: { answer: Answer }) {
  switch (answer.tool) {
    case 'get_proposals':
    case 'simulate':
      return <PlanningEvidence result={answer.evidence}/>
    case 'get_incident':
      return <div className="sarathi-metrics"><div><span>Incident</span><strong>{answer.evidence.id}</strong></div><div><span>Travellers</span><strong>{answer.evidence.people}</strong></div><div><span>State</span><strong>{answer.evidence.status}</strong></div></div>
    case 'get_resources':
      return <div className="sarathi-resource-list">
        <h4>Rescue teams</h4>
        {answer.evidence.teams.map(t => <div key={t.id}><b>{t.id}</b><span>{t.seats} seats · {t.assignment ? 'Assigned' : 'Unassigned'}</span></div>)}
        <h4>Refuges</h4>
        {answer.evidence.refuges.map(r => <div key={r.id}><b>{r.id}</b><span>{r.free} free · {r.held} held · {r.occupied_since_start} arrivals</span></div>)}
      </div>
    case 'get_network_status':
      return <div className="sarathi-resource-list">{answer.evidence.edges.map(([a,b,minutes]) => {
        const id = `${a}-${b}`
        return <div key={id}><b>{id}</b><span>{minutes} min · {answer.evidence.closed.includes(id) ? 'Closed' : 'Open'}</span></div>
      })}</div>
    case 'explain_plan':
      return <>{answer.evidence.priorPlan && <div className="sarathi-route"><div><span>Recorded plan</span><b>{answer.evidence.priorPlan.team} → {answer.evidence.priorPlan.refuge}</b></div><p>{answer.evidence.priorPlan.status} · affected roads: {answer.evidence.priorPlan.invalidated_edges.join(', ') || 'None'}</p></div>}{answer.evidence.proposals && <PlanningEvidence result={answer.evidence.proposals}/>}</>
  }
}

export function SarathiPage() {
  const store = useExerciseStore()
  // Remount on any source context change. No response from an older revision
  // or disconnected source can appear under the new context.
  return <SarathiWorkspace key={`${store.mode}:${store.status}:${store.revision}:${store.stale}`}/>
}

function SarathiWorkspace() {
  const store = useExerciseStore()
  const connected = store.mode === 'exercise' && store.status === 'connected' && !store.stale && !!store.snapshot
  const [mode, setMode] = useState<'connected' | 'reference'>('connected')
  const [active, setActive] = useState<CaseId | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef(0)
  useEffect(() => () => { request.current++ }, [])

  function changeMode(next: typeof mode) {
    request.current++
    setMode(next)
    setActive(null)
    setAnswer(null)
    setError(null)
    setPending(false)
  }

  async function ask(id: CaseId) {
    if (pending || (mode === 'connected' && (!connected || !store.snapshot))) return
    if (mode === 'connected' && store.snapshot && caseUnavailable(id, store.snapshot)) return
    const seq = ++request.current
    setActive(id)
    setAnswer(null)
    setError(null)
    setPending(true)
    try {
      const response = mode === 'connected'
        ? await runSarathi(id, store.snapshot!, {
          getState: apiV2Client.getState,
          getProposals: apiV2Client.getProposals,
          simulate: apiV2Client.simulate,
        })
        : await loadReference(id)
      if (seq === request.current) setAnswer(response)
    } catch (err) {
      if (seq !== request.current) return
      const message = err instanceof Error ? err.message : 'Unable to retrieve evidence.'
      setError(message)
      // A failed live request can indicate expired auth, an old revision, or
      // uncertainty about the snapshot. Disable operational mutations until
      // the user reconnects via Mission Control. Never switch to references.
      if (mode === 'connected') store.dispatch({ type: 'failed', message: 'Sarathi: ' + message + ' Reconnect in Mission Control.' })
    } finally {
      if (seq === request.current) setPending(false)
    }
  }

  return <div className="sarathi-page">
    <header className="sarathi-header">
      <div className="sarathi-mark"><Icon name="shield" size={26}/></div>
      <div><h2>Sarathi</h2><p>Rescue intelligence · evidence-backed exercise analysis</p></div>
      <span className="resource-exercise-badge">EXERCISE ONLY</span>
    </header>
    <section className="sarathi-source" aria-label="Intelligence source">
      <div>
        <div className="sarathi-tabs">
          <button type="button" aria-pressed={mode === 'connected'} onClick={() => changeMode('connected')}>Connected exercise</button>
          <button type="button" aria-pressed={mode === 'reference'} onClick={() => changeMode('reference')}>Recorded reference cases</button>
        </div>
        <p>{mode === 'connected' ? 'Deterministic analysis of the authenticated exercise. No model call or state changes.' : 'Precomputed Python results from independent synthetic replays at R2 or R4. Not the current exercise.'}</p>
      </div>
      <span className={`sarathi-status ${mode === 'connected' && connected ? 'is-ready' : ''}`}>{mode === 'reference' ? 'Recorded evidence' : connected ? `Connected · R${store.revision}` : 'Sign in / reconnect in Mission Control'}</span>
    </section>
    {mode === 'connected' && !connected && store.message && <p className="sarathi-no-plan" role="alert">{store.message}</p>}
    <div className="sarathi-workspace">
      <section className="panel sarathi-questions" aria-label="Supported questions">
        <div className="panel-heading"><h3>Supported questions</h3></div>
        <div className="sarathi-question-list">{(['Situation','Planning','What-if'] as const).map(group => <div key={group}>
          <h4>{group}</h4>
          {questions.filter(q => q.group === group).map(q => {
            const reason = mode === 'connected' ? (!connected ? 'A confirmed connection is required.' : caseUnavailable(q.id, store.snapshot!)) : null
            return <button key={q.id} type="button" className={active === q.id ? 'selected' : ''} disabled={pending || !!reason} title={reason ?? undefined} onClick={() => void ask(q.id)}><span><b>{q.label}</b><small>{reason ?? q.detail}</small></span><Icon name="chevron" size={15}/></button>
          })}
        </div>)}</div>
      </section>
      <section className="panel sarathi-response" aria-label="Sarathi response" aria-live="polite">
        <div className="panel-heading"><h3>Analysis</h3><span className="sarathi-caption">Read-only</span></div>
        <div className="sarathi-response-body">
          {active && <div className="sarathi-user-question">{questions.find(q => q.id === active)?.label}</div>}
          {pending && <p role="status" className="sarathi-wait"><span className="loading-ring"/> Retrieving exercise evidence…</p>}
          {error && <p role="alert" className="sarathi-no-plan">{error} No result was accepted.</p>}
          {!active && !pending && <div className="sarathi-empty"><Icon name="activity" size={34}/><h3>Ready to analyse</h3><p>{mode === 'connected' && !connected ? 'Connect to the exercise in Mission Control, or explicitly choose recorded reference cases.' : 'Select a supported question to inspect its evidence.'}</p></div>}
          {answer && <>
            <div className="sarathi-answer-meta"><span>{answer.source === 'LIVE_DETERMINISTIC' ? 'Confirmed API evidence' : 'Recorded offline evidence'}</span><span>R{answer.revision}</span>{answer.tool === 'simulate' && <span>Simulation only</span>}</div>
            <h3 className="sarathi-answer">{answer.answer}</h3>
            <Evidence answer={answer}/>
            <div className="sarathi-proof"><Icon name="shield" size={18}/><div><b>{answer.source === 'LIVE_DETERMINISTIC' ? 'Snapshot unchanged during analysis' : 'Independent synthetic reference replay'}</b><p>{answer.limitations}</p></div></div>
          </>}
        </div>
      </section>
    </div>
  </div>
}
