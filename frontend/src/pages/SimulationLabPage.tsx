import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { InteractiveNetworkCanvas } from '../components/InteractiveNetworkCanvas'
import { edgeIsClosed } from '../components/networkMapModel'
import { fixtureCaseLabels } from '../services/fixtures'
import type { FixtureCase, Plan, Scenario, SimulationResult } from '../types'
import { useActivityStore } from '../services/activityStore'

interface Configuration {
  closed: string[]
  people: number
  removedTeam: string | null
  temporaryRefuge: boolean
}

function configurationFor(item: FixtureCase, scenario: Scenario): Configuration {
  return {
    closed: [...item.output.closed],
    people: item.output.people,
    removedTeam: item.input.removeTeam ?? null,
    temporaryRefuge: item.output.plans.some(plan => plan.refuge === 'Temporary J'),
  }
}

function normalized(values: string[]) { return [...values].map(value => value.toUpperCase()).sort().join('|') }

function caseChangeSummary(item: FixtureCase, baselinePeople: number) {
  const changes: string[] = []
  if (item.input.close?.length) changes.push(`Closes ${item.input.close.join(', ')}`)
  if (item.input.removeTeam) changes.push(`${item.input.removeTeam} removed`)
  if (item.input.openJ) changes.push('Temporary J option enabled')
  if ((item.input.people ?? baselinePeople) !== baselinePeople) changes.push(`${item.input.people} travellers`)
  return changes.length ? changes.join(' · ') : 'Baseline configuration'
}

function matches(config: Configuration, item: FixtureCase) {
  return normalized(config.closed) === normalized(item.output.closed)
    && config.people === item.output.people
    && config.removedTeam === (item.input.removeTeam ?? null)
    && config.temporaryRefuge === item.output.plans.some(plan => plan.refuge === 'Temporary J')
}

export function SimulationLabPage({ scenario, cases }: { scenario: Scenario; cases: FixtureCase[] }) {
  const [selectedCase, setSelectedCase] = useState(0)
  const [config, setConfig] = useState<Configuration>(() => configurationFor(cases[0], scenario))
  const [hasRun, setHasRun] = useState(true)
  const [selectedPlanKey, setSelectedPlanKey] = useState<string | null>(null)
  const [destinationFilter, setDestinationFilter] = useState('all')
  const [comparedCases, setComparedCases] = useState<number[]>([0, 1])
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  const [selectedRoad, setSelectedRoad] = useState<string | null>(null)
  const { addEvent } = useActivityStore()

  const exactCaseIndex = useMemo(() => cases.findIndex(item => matches(config, item)), [cases, config])
  const exactCase = exactCaseIndex >= 0 ? cases[exactCaseIndex] : null
  const exactResult = exactCase?.output ?? null
  const visiblePlans = hasRun ? exactResult?.plans.filter(plan => destinationFilter === 'all' || plan.refuge === destinationFilter) ?? [] : []
  const selectedPlan: Plan | null = visiblePlans.find((plan, index) => `${plan.team}-${plan.refuge}-${index}` === selectedPlanKey) ?? visiblePlans[0] ?? null
  const canvasResult: SimulationResult = exactResult
    ? exactResult
    : { ...cases[0].output, closed: config.closed, people: config.people, covered: 0, plans: [], rejected: [] }

  function updateConfig(next: Configuration) {
    setConfig(next)
    setHasRun(false)
    setSelectedPlanKey(null)
    setSelectedNode(null)
    setSelectedRoad(null)
  }

  function selectCase(index: number) {
    setSelectedCase(index)
    updateConfig(configurationFor(cases[index], scenario))
    addEvent({ category: 'scenario-selection', title: 'Selected a Simulation Lab case', description: fixtureCaseLabels[index] ?? `Case ${index + 1}` })
  }

  function toggleRoad(from: string, to: string) {
    const key = `${from}-${to}`
    const closed = edgeIsClosed(config.closed, from, to)
      ? config.closed.filter(item => !edgeIsClosed([item], from, to))
      : [...config.closed, key]
    updateConfig({ ...config, closed })
    addEvent({ category: 'road-state-change', title: closed.some(item => edgeIsClosed([item], from, to)) ? 'Closed a road in Simulation Lab' : 'Reopened a road in Simulation Lab', description: `${from} — ${to}`, details: 'Local what-if configuration only; no route was recalculated.' })
  }

  function reset() {
    addEvent({ category: 'scenario-selection', title: 'Reset Simulation Lab to baseline', description: 'Restored the supplied baseline fixture configuration.' })
    setSelectedCase(0)
    setConfig(configurationFor(cases[0], scenario))
    setHasRun(true)
    setSelectedPlanKey(null)
    setDestinationFilter('all')
    setSelectedNode(null)
    setSelectedRoad(null)
  }

  function toggleComparison(index: number) {
    if (comparedCases.includes(index) && comparedCases.length === 1) return
    setComparedCases(current => current.includes(index)
      ? (current.length > 1 ? current.filter(value => value !== index) : current)
      : [...current, index].sort((a, b) => a - b))
    addEvent({ category: 'scenario-comparison', title: 'Updated fixture comparison selection', description: fixtureCaseLabels[index] ?? `Case ${index + 1}` })
  }

  function runFixtureComparison() {
    const description = exactCaseIndex >= 0
      ? `Matched ${fixtureCaseLabels[exactCaseIndex] ?? `Case ${exactCaseIndex + 1}`} from cases.json.`
      : 'Configuration did not match a supplied result; left unevaluated.'
    addEvent({ category: 'simulation-execution', title: 'Ran Simulation Lab fixture check', description, details: 'Fixture lookup only; no arbitrary route calculation was performed.' })
    setHasRun(true)
  }

  const roadLabels = scenario.edges.map(([from, to]) => `${from} — ${to}`)
  const resultToShow = hasRun && exactResult ? exactResult : null
  const resultPlan = resultToShow
    ? (selectedPlan ?? resultToShow.plans[0] ?? null)
    : null

  return <div className="simulation-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">WHAT-IF WORKSPACE <span className="live-pip" /> FIXTURE BOUND</div><h2>Simulation Lab</h2><p>Explore supplied exercise scenarios. Unmatched configurations remain unevaluated.</p></div><span className="resource-exercise-badge"><Icon name="shield" size={14} /> DEMO / EXERCISE ONLY</span></header>
    <div className="simulation-scope-note"><Icon name="alert" size={15} /><span><b>Fixture-only exercise.</b> No live prediction, dispatch, field conditions or arbitrary route calculation is performed.</span></div>

    <div className="simulation-workspace">
      <section className="panel simulation-config" aria-labelledby="sim-config-title">
        <div className="panel-heading"><div><div className="eyebrow">CONFIGURATION</div><h3 id="sim-config-title">Scenario setup</h3></div><span className="resource-count">{cases.length} cases</span></div>
        <div className="simulation-control-group"><label htmlFor="simulation-case">Start from a supplied case</label><select id="simulation-case" value={selectedCase} onChange={event => selectCase(Number(event.target.value))}>{cases.map((item, index) => <option key={index} value={index}>{fixtureCaseLabels[index] ?? `Case ${index + 1}`} · {item.output.covered}/{item.output.people}</option>)}</select><small>Choosing a case loads its exact fixture configuration and result.</small></div>
        <div className="simulation-control-group"><div className="simulation-group-title">Road state <small>Click a road on the map or use these controls</small></div><div className="simulation-road-toggles">{scenario.edges.map(([from, to, minutes], index) => { const closed = edgeIsClosed(config.closed, from, to); return <label className={`simulation-toggle-row ${closed ? 'road-is-closed' : ''}`} key={`${from}-${to}`}><input type="checkbox" checked={closed} onChange={() => toggleRoad(from, to)} aria-label={`Road ${from} to ${to} is closed`} /><span className="toggle-track"/><span className="simulation-toggle-copy"><b>{roadLabels[index]}</b><small>{minutes} fixture min</small></span><em>{closed ? 'CLOSED' : 'OPEN'}</em></label>})}</div></div>
        <div className="simulation-control-group"><div className="simulation-group-title">Other fixture-supported changes</div>
          <label className="simulation-toggle-row"><input type="checkbox" checked={config.removedTeam === 'Alpha'} onChange={event => { const removedTeam = event.target.checked ? 'Alpha' : null; updateConfig({ ...config, removedTeam }); addEvent({ category: 'scenario-selection', title: 'Changed fixture team configuration', description: removedTeam ? 'Alpha removed from the what-if setup.' : 'Alpha restored in the what-if setup.' }) }} /><span className="toggle-track"/><span className="simulation-toggle-copy"><b>Remove Alpha from this case</b><small>Only Alpha removal is represented in the supplied fixtures.</small></span></label>
          <label className="simulation-toggle-row"><input type="checkbox" checked={config.temporaryRefuge} onChange={event => { updateConfig({ ...config, temporaryRefuge: event.target.checked }); addEvent({ category: 'scenario-selection', title: 'Changed temporary refuge option', description: event.target.checked ? 'Temporary J option enabled in the what-if setup.' : 'Temporary J option disabled in the what-if setup.' }) }} /><span className="toggle-track"/><span className="simulation-toggle-copy"><b>Include Temporary J option</b><small>Available only in the supplied “Open refuge J” case.</small></span></label>
          <label className="simulation-control-label" htmlFor="simulation-people">Travellers in fixture case</label><select id="simulation-people" value={config.people} onChange={event => { const people = Number(event.target.value); updateConfig({ ...config, people }); addEvent({ category: 'scenario-selection', title: 'Changed traveller count in what-if setup', description: `${people} travellers (supplied fixture value).` }) }}><option value={5}>5 · baseline fixture</option><option value={11}>11 · supplied high-demand fixture</option></select><small>Only the fixture counts 5 and 11 are represented.</small>
        </div>
        <div className="simulation-control-actions"><button type="button" className="button-primary" onClick={runFixtureComparison}><Icon name="flask" size={15}/> Run fixture comparison</button><button type="button" className="button-secondary simulation-reset" onClick={reset}><Icon name="refresh" size={14}/> Reset to baseline</button></div>
        <p className="simulation-local-note">Edits are held in this page only. They do not change fixture files or other pages.</p>
      </section>

      <section className="panel simulation-map-panel" aria-labelledby="sim-map-title">
        <div className="panel-heading"><div><div className="eyebrow">NETWORK PREVIEW</div><h3 id="sim-map-title">Exercise network</h3></div><span className={`route-availability ${exactCase ? 'is-available' : 'is-unavailable'}`}><i/>{exactCase ? `Matches ${fixtureCaseLabels[exactCaseIndex]}` : 'Unevaluated configuration'}</span></div>
        <div className="simulation-map-instructions"><span>Click any road to toggle its state.</span><span>{scenario.edges.length} fixture roads</span></div>
        <div className="explorer-map-viewport simulation-map-viewport"><InteractiveNetworkCanvas scenario={scenario} result={canvasResult} plan={resultPlan} zoom={1} selectedNode={selectedNode} selectedRoad={selectedRoad} onNodeSelect={node => { setSelectedNode(node); setSelectedRoad(null); addEvent({ category: 'node-selection', title: 'Inspected a Simulation Lab node', description: `Node ${node} in the exercise network.` }) }} onRoadSelect={key => { const edge = scenario.edges.find(([from, to]) => `${from}-${to}` === key || `${to}-${from}` === key); if (edge) { toggleRoad(edge[0], edge[1]); setSelectedRoad(key) } }} /></div>
        <div className="explorer-legend simulation-legend"><span><i className="legend-line open"/>Open road</span><span><i className="legend-line closed"/>Closed road</span><span><i className="legend-line route"/>Fixture plan route</span><span>Map uses supplied schematic only</span></div>
        {selectedNode && <p className="simulation-map-detail">Selected node: <b>{selectedNode}</b> · Node attributes remain as provided in the exercise scenario.</p>}
        <div className="simulation-route-picker"><label htmlFor="sim-destination">Explore plans by destination</label><select id="sim-destination" value={destinationFilter} onChange={event => { setDestinationFilter(event.target.value); setSelectedPlanKey(null) }}><option value="all">All destinations in matching fixture</option>{[...scenario.refuges.map(item => item.id), ...(cases.some(item => item.output.plans.some(plan => plan.refuge === 'Temporary J')) ? ['Temporary J'] : [])].map(value => <option key={value} value={value}>{value}</option>)}</select>
          {exactCase && hasRun ? <div className="simulation-destination-plans">{visiblePlans.length ? visiblePlans.map((plan, index) => { const key = `${plan.team}-${plan.refuge}-${index}`; return <button type="button" key={key} aria-pressed={(selectedPlan?.team === plan.team && selectedPlan?.refuge === plan.refuge && selectedPlan?.minutes === plan.minutes)} className={`simulation-plan-chip ${selectedPlan?.team === plan.team && selectedPlan?.refuge === plan.refuge && selectedPlan?.minutes === plan.minutes ? 'selected' : ''}`} onClick={() => { setSelectedPlanKey(key); addEvent({ category: 'rescue-plan-selection', title: 'Selected a Simulation Lab fixture plan', description: `${plan.team} → ${plan.refuge} · ${plan.minutes} simulated min`, details: `Route: ${plan.path.join(' → ')}` }) }}><span>{plan.team} → {plan.refuge}</span><b>{plan.minutes} min</b></button> }) : <p className="simulation-muted">No plans for this destination in the matched case.</p>}</div> : <p className="simulation-muted">Destination options appear when the configuration matches an evaluated fixture.</p>}
        </div>
      </section>

      <section className="panel simulation-result-panel" aria-labelledby="sim-result-title">
        <div className="panel-heading"><div><div className="eyebrow">RESULTS</div><h3 id="sim-result-title">Fixture evaluation</h3></div><span className={`route-availability ${resultToShow ? (resultToShow.plans.length ? 'is-available' : 'is-unavailable') : 'is-unavailable'}`}><i/>{!hasRun ? 'Run required' : resultToShow ? (resultToShow.plans.length ? 'Exact fixture result' : 'No feasible plan') : 'Not evaluated'}</span></div>
        {!hasRun ? <div className="simulation-unrated"><span><Icon name="flask" size={19}/></span><b>Configuration changed</b><p>Run the fixture comparison to check whether this setup exactly matches a supplied case.</p></div> : resultToShow ? <div className="simulation-result-content"><div className="simulation-result-case"><span>SELECTED CASE</span><b>{fixtureCaseLabels[exactCaseIndex] ?? `Case ${exactCaseIndex + 1}`}</b></div><div className="simulation-config-summary"><small>CASE CONFIGURATION</small><span>{config.closed.length ? `Closed roads: ${config.closed.join(', ')}` : 'No closed roads'} · {config.people} travellers · {config.removedTeam ? `${config.removedTeam} removed` : 'No team removal in this fixture'} · {config.temporaryRefuge ? 'Temporary J option enabled' : 'No temporary refuge option'}</span></div><div className="simulation-result-stats"><div><small>FEASIBILITY</small><b className={resultToShow.plans.length ? 'feasible' : 'infeasible'}>{resultToShow.plans.length ? 'Feasible' : 'No plan'}</b></div><div><small>COVERAGE</small><b>{resultToShow.covered}<i> / {resultToShow.people}</i></b></div><div><small>ESTIMATE</small><b>{selectedPlan ? `${selectedPlan.minutes}` : 'N/A'}{selectedPlan && <i> min</i>}</b></div></div>{resultToShow.plans.length ? <div className="simulation-result-plan"><small>SELECTED FIXTURE PLAN</small><b>{selectedPlan ? `${selectedPlan.team} → ${selectedPlan.refuge}` : 'No destination selected'}</b><span>{selectedPlan?.path.join(' → ') ?? 'Select an eligible destination plan above.'}</span></div> : <div className="simulation-infeasible"><Icon name="alert" size={16}/><span>No feasible plan is supplied for this exact case. Travel time is N/A, not zero.</span></div>}<div className="simulation-result-foot">Exact response from cases.json · illustrative exercise output only</div></div> : <div className="simulation-unrated"><span><Icon name="alert" size={18}/></span><b>Hypothetical configuration — not evaluated</b><p>No supplied fixture exactly matches the current combination. This frontend does not calculate routes or estimate travel time for arbitrary changes.</p></div>}
      </section>

      <section className="panel simulation-compare-panel" aria-labelledby="sim-compare-title">
        <div className="panel-heading"><div><div className="eyebrow">FIXTURE COMPARISON</div><h3 id="sim-compare-title">Compare supplied scenarios</h3></div><span className="resource-count">{comparedCases.length}</span></div>
        <div className="simulation-compare-select" role="group" aria-label="Choose scenarios to compare">{cases.map((item, index) => <label key={index} className={`simulation-compare-option ${comparedCases.includes(index) ? 'checked' : ''}`}><input type="checkbox" checked={comparedCases.includes(index)} onChange={() => toggleComparison(index)} /><span>0{index + 1}</span>{fixtureCaseLabels[index] ?? `Case ${index + 1}`}</label>)}</div>
        <div className="simulation-table-wrap"><table className="simulation-table"><thead><tr><th>Supplied case</th><th>Road changes vs baseline</th><th>Other fixture changes</th><th>Feasibility</th><th>Coverage</th><th>Fastest fixture plan</th><th>Δ vs baseline</th></tr></thead><tbody>{comparedCases.map(index => { const item = cases[index]; const result = item.output; const fastest = result.plans.length ? Math.min(...result.plans.map(plan => plan.minutes)) : null; const base = cases[0].output; const baselineFastest = base.plans.length ? Math.min(...base.plans.map(plan => plan.minutes)) : null; const delta = fastest !== null && baselineFastest !== null ? fastest - baselineFastest : null; const changedRoads = scenario.edges.filter(([from, to]) => edgeIsClosed(result.closed, from, to) !== edgeIsClosed(base.closed, from, to)).map(([from, to]) => `${from}-${to}`); return <tr key={index}><td>{fixtureCaseLabels[index] ?? `Case ${index + 1}`}</td><td>{changedRoads.length ? changedRoads.map(road => `${result.closed.some(value => normalized([value]) === normalized([road])) ? 'Closed' : 'Reopened'} ${road}`).join(', ') : 'Baseline roads'}</td><td>{caseChangeSummary(item, scenario.incident.people)}</td><td><span className={result.plans.length ? 'compare-yes' : 'compare-no'}>{result.plans.length ? 'Feasible' : 'No feasible plan'}</span></td><td>{result.covered}/{result.people}</td><td>{fastest === null ? 'N/A' : `${fastest} min`}</td><td>{delta === null ? 'N/A' : delta === 0 ? '0 min' : `${delta > 0 ? '+' : ''}${delta} min`}</td></tr>})}</tbody></table></div>
        <div className="simulation-result-foot">Travel-time difference compares each case’s fastest supplied plan with the baseline’s fastest supplied plan. No values are computed for hypothetical configurations.</div>
      </section>
    </div>
  </div>
}
