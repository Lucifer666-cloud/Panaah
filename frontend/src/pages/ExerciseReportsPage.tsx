import { useMemo, useState } from 'react'
import type { FixtureCase, Plan, Scenario } from '../types'
import { fixtureCaseLabels } from '../services/fixtures'
import { activityCategoryLabels, useActivityStore } from '../services/activityStore'
import { downloadExercisePdf } from '../services/reportExports'
import { Icon } from '../components/Icon'

export function ExerciseReportsPage({ scenario, cases, caseIndex, planIndex }: { scenario: Scenario; cases: FixtureCase[]; caseIndex: number; planIndex: number }) {
  const { events, addEvent } = useActivityStore()
  const selectedCase = cases[caseIndex] ?? cases[0]
  const result = selectedCase.output
  const selectedPlan: Plan | null = result.plans[planIndex] ?? null
  const [generatedAt, setGeneratedAt] = useState<string | null>(() => events.find(event => event.title === 'Generated PDF exercise report')?.timestamp ?? null)
  const orderedEvents = useMemo(() => [...events].sort((a, b) => b.timestamp.localeCompare(a.timestamp)), [events])
  const eventCounts = useMemo(() => {
    const counts = new Map<string, number>()
    events.forEach(event => counts.set(event.category, (counts.get(event.category) ?? 0) + 1))
    return [...counts.entries()].sort((a, b) => activityCategoryLabels[a[0] as keyof typeof activityCategoryLabels].localeCompare(activityCategoryLabels[b[0] as keyof typeof activityCategoryLabels]))
  }, [events])
  const baselineFastest = cases[0]?.output.plans.length ? Math.min(...cases[0].output.plans.map(plan => plan.minutes)) : null

  function generatePdf() {
    const record = addEvent({ category: 'report-generation', title: 'Generated PDF exercise report', description: `Generated a fixture report for ${fixtureCaseLabels[caseIndex] ?? `Case ${caseIndex + 1}`}.`, details: 'PDF created locally in this browser; no persistent report store.' })
    setGeneratedAt(record.timestamp)
    downloadExercisePdf({ scenario, cases, selectedCaseIndex: caseIndex, selectedPlan, events: [record, ...orderedEvents], generatedAt: record.timestamp })
  }

  return <div className="reports-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">EXERCISE DOCUMENTATION <span className="live-pip" /> LOCAL SESSION</div><h2>Exercise Reports</h2><p>Fixture results and actions recorded in this browser session.</p></div><span className="resource-exercise-badge"><Icon name="shield" size={14}/> DEMO / EXERCISE ONLY</span></header>
    <div className="report-warning"><Icon name="alert" size={15}/><span>This report uses supplied fictional exercise fixtures and session actions. It is not a live operational or persistent audit report.</span></div>
    <div className="report-toolbar"><div><span className="report-timestamp-dot"/><span>{generatedAt ? `Last PDF generated ${new Date(generatedAt).toLocaleString()}` : 'PDF not generated in this session'}</span></div><button type="button" className="button-primary" onClick={generatePdf}><Icon name="arrow" size={15}/> Generate PDF report</button></div>

    <section className="report-overview-grid" aria-label="Exercise overview">
      <article className="panel report-overview-card"><span className="eyebrow">EXERCISE NAME</span><b>Not supplied in scenario fixture</b><small>Scenario mode: {scenario.mode} · revision R{scenario.revision}</small></article>
      <article className="panel report-overview-card"><span className="eyebrow">SELECTED CASE</span><b>{fixtureCaseLabels[caseIndex] ?? `Case ${caseIndex + 1}`}</b><small>{result.covered}/{result.people} coverage · {result.plans.length ? 'feasible fixture proposal' : 'no feasible plan'}</small></article>
      <article className="panel report-overview-card"><span className="eyebrow">SESSION ACTIVITY</span><b>{events.length} recorded {events.length === 1 ? 'event' : 'events'}</b><small>Current browser session only</small></article>
    </section>

    <section className="panel report-performance" aria-labelledby="report-performance-title"><div className="panel-heading"><div><div className="eyebrow">SELECTED RESCUE PERFORMANCE</div><h3 id="report-performance-title">Fixture result summary</h3></div><span className={`route-availability ${result.plans.length ? 'is-available' : 'is-unavailable'}`}><i/>{result.plans.length ? 'Feasible fixture plan' : 'No feasible plan'}</span></div><div className="report-performance-grid"><div><small>TRAVELLER COVERAGE</small><b>{result.covered}<i> / {result.people}</i></b></div><div><small>FEASIBILITY</small><b className={result.plans.length ? 'compare-yes' : 'compare-no'}>{result.plans.length ? 'Feasible' : 'No feasible plan'}</b></div><div><small>SELECTED ESTIMATED TIME</small><b>{selectedPlan ? `${selectedPlan.minutes} simulated min` : 'N/A'}</b></div><div><small>SELECTED DESTINATION</small><b>{selectedPlan?.refuge ?? 'N/A'}</b></div><div className="report-performance-wide"><small>SELECTED CASE AND PLAN</small><b>{fixtureCaseLabels[caseIndex] ?? `Case ${caseIndex + 1}`} · {selectedPlan ? `${selectedPlan.team} → ${selectedPlan.refuge}` : 'No plan selected'}</b><span>{selectedPlan ? selectedPlan.path.join(' → ') : 'No ordered route is supplied for the selected plan.'}</span></div><div className="report-performance-wide"><small>ROADS CLOSED IN SELECTED CASE</small><span>{result.closed.length ? result.closed.join(', ') : 'None listed'}</span></div></div><p className="report-note">Coverage and travel duration are reproduced from cases.json. A candidate plan is not an assignment or completed rescue.</p></section>

    <section className="panel report-comparison" aria-labelledby="report-comparison-title"><div className="panel-heading"><div><div className="eyebrow">FIXTURE DATA ONLY</div><h3 id="report-comparison-title">Scenario comparison</h3></div><span className="resource-count">{cases.length}</span></div><div className="report-table-scroll"><table className="report-table"><thead><tr><th>Supplied case</th><th>Coverage</th><th>Feasibility</th><th>Fastest supplied time</th><th>Difference vs baseline</th></tr></thead><tbody>{cases.map((item, index) => { const fastest = item.output.plans.length ? Math.min(...item.output.plans.map(plan => plan.minutes)) : null; const delta = fastest !== null && baselineFastest !== null ? fastest - baselineFastest : null; return <tr key={index} className={!item.output.plans.length ? 'report-row-infeasible' : ''}><td>{fixtureCaseLabels[index] ?? `Case ${index + 1}`}</td><td>{item.output.covered}/{item.output.people}</td><td><span className={item.output.plans.length ? 'compare-yes' : 'compare-no'}>{item.output.plans.length ? 'Feasible' : 'No feasible plan'}</span></td><td>{fastest === null ? 'N/A' : `${fastest} simulated min`}</td><td>{delta === null ? 'N/A' : delta === 0 ? '0 min' : `${delta > 0 ? '+' : ''}${delta} min`}</td></tr>})}</tbody></table></div><p className="report-note">Time deltas compare the fastest supplied plan in each case with the fastest baseline plan. Infeasible cases have no time delta.</p></section>

    <section className="report-activity-grid">
      <section className="panel report-category-summary" aria-labelledby="report-category-title"><div className="panel-heading"><div><div className="eyebrow">SESSION TOTALS</div><h3 id="report-category-title">Activity by category</h3></div><span className="resource-count">{eventCounts.length}</span></div>{eventCounts.length ? <div className="report-category-list">{eventCounts.map(([key, count]) => <div key={key}><span>{activityCategoryLabels[key as keyof typeof activityCategoryLabels]}</span><b>{count}</b></div>)}</div> : <div className="report-empty-inline">No activities have been recorded in this session.</div>}</section>
      <section className="panel report-activity-list" aria-labelledby="report-activity-title"><div className="panel-heading"><div><div className="eyebrow">CHRONOLOGICAL SUMMARY</div><h3 id="report-activity-title">Recorded actions</h3></div><span className="resource-count">{events.length}</span></div>{orderedEvents.length ? <ol>{orderedEvents.map(event => <li key={event.id}><time dateTime={event.timestamp}>{new Date(event.timestamp).toLocaleString()}</time><b>{event.title}</b><span>{event.description}</span></li>)}</ol> : <div className="report-empty-inline">No actions to summarize yet. Use the exercise pages to create session activity.</div>}</section>
    </section>
    <p className="report-session-footer">Report content is generated from the currently selected Rescue Operations fixture and current session activity. Clearing activity removes the session history only.</p>
  </div>
}
