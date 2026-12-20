import { useEffect, useState } from 'react'
import { ActivityPanel } from '../components/ActivityPanel'
import { FixtureCheck } from '../components/FixtureCheck'
import { ExerciseConnection } from '../components/ExerciseConnection'
import { ExerciseIncidentReview } from '../components/ExerciseIncidentReview'
import { ExerciseClosures } from '../components/ExerciseClosures'
import { ExerciseAcknowledgements } from '../components/ExerciseAcknowledgements'
import { ExerciseProposals } from '../components/ExerciseProposals'
import { ExerciseSimulationLab } from '../components/ExerciseSimulationLab'
import { ExerciseAuditTimeline, ExerciseRefugeCapacity, ExerciseSnapshotReport, ExerciseTeamAssignments } from '../components/ExerciseRecords'
import { IncidentPanel } from '../components/IncidentPanel'
import { NetworkMap } from '../components/NetworkMap'
import { RescuePlanPanel } from '../components/RescuePlanPanel'
import { SummaryCards } from '../components/SummaryCards'
import { Icon } from '../components/Icon'
import { ApplicationLayout } from './ApplicationLayout'
import { loadFixtures } from '../services/fixtures'
import type { FixtureBundle, MapPagePreset, PageId, Plan } from '../types'
import { NetworkMapPage } from '../pages/NetworkMapPage'
import { IncidentsPage } from '../pages/IncidentsPage'
import { RescueTeamsPage } from '../pages/RescueTeamsPage'
import { SafeHavensPage } from '../pages/SafeHavensPage'
import { RescueOperationsPage } from '../pages/RescueOperationsPage'
import { SimulationLabPage } from '../pages/SimulationLabPage'
import { ActivityTimelinePage } from '../pages/ActivityTimelinePage'
import { ExerciseReportsPage } from '../pages/ExerciseReportsPage'
import { SarathiPage } from '../pages/SarathiPage'
import { useActivityStore } from '../services/activityStore'
import { ExerciseStoreProvider, useExerciseStore } from '../services/ExerciseStore'
import { fixtureCaseLabels } from '../services/fixtures'

interface OperationsSelection { caseIndex: number; planIndex: number }
type MapRequest = { focusNode?: string; caseIndex?: number; planIndex?: number }

function pageTitle(page: PageId) {
  const titles: Record<PageId, string> = { 'mission-control': 'Mission Control', incidents: 'Incidents', 'network-map': 'Network Map', 'rescue-teams': 'Rescue Teams', 'safe-havens': 'Safe Havens', 'rescue-operations': 'Rescue Operations', 'simulation-lab': 'Simulation Lab', 'activity-timeline': 'Activity Timeline', 'exercise-reports': 'Exercise Reports', sarathi: 'Sarathi' }
  return titles[page]
}

export default function App() {
  return <ExerciseStoreProvider><AppContent /></ExerciseStoreProvider>
}

function AppContent() {
  const [data, setData] = useState<FixtureBundle | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshedAt, setRefreshedAt] = useState(new Date())
  const [selectedPlan, setSelectedPlan] = useState(0)
  const [activePage, setActivePage] = useState<PageId>('mission-control')
  const [operationsSelection, setOperationsSelection] = useState<OperationsSelection>({ caseIndex: 0, planIndex: 0 })
  const [mapPreset, setMapPreset] = useState<MapPagePreset>({ token: 0, caseIndex: 0, planIndex: 0 })
  const { events, addEvent } = useActivityStore()
  const exercise = useExerciseStore()

  useEffect(() => {
    if (!import.meta.env.DEV) return
    loadFixtures().then(bundle => { setData(bundle); setRefreshedAt(new Date()) }).catch(error => setLoadError(error instanceof Error ? error.message : 'Could not load local scenario data'))
  }, [])

  useEffect(() => {
    if (!import.meta.env.DEV) exercise.dispatch({ type: 'select-mode', mode: 'exercise' })
  }, [exercise.dispatch])

  // Fixture views are available only in development.
  const fixtureData = data!

  function selectPlan(plan: Plan, index: number) {
    setSelectedPlan(index)
    addEvent({ category: 'rescue-plan-selection', title: 'Selected a baseline rescue plan', description: `${plan.team} → ${plan.refuge} · ${plan.minutes} simulated min`, details: `Route: ${plan.path.join(' → ')}` })
  }

  function navigateToMap(request: MapRequest = {}) {
    addEvent({ category: 'navigation', title: 'Opened Network Map', description: request.focusNode ? `Opened the map focused on node ${request.focusNode}.` : 'Opened the Network Map page.' })
    setMapPreset(previous => ({
      token: previous.token + 1,
      focusNode: request.focusNode,
      caseIndex: request.caseIndex ?? operationsSelection.caseIndex,
      planIndex: request.planIndex ?? operationsSelection.planIndex,
    }))
    setActivePage('network-map')
  }

  function navigate(page: PageId) {
    if (page === 'network-map') navigateToMap()
    else {
      if (activePage !== page) addEvent({ category: 'navigation', title: `Opened ${pageTitle(page)}`, description: `Navigated to ${pageTitle(page)}.` })
      setActivePage(page)
    }
  }

  function selectOperation(caseIndex: number, planIndex: number) {
    if (caseIndex !== operationsSelection.caseIndex) {
      const label = fixtureCaseLabels[caseIndex] ?? `Case ${caseIndex + 1}`
      addEvent({ category: 'scenario-selection', title: 'Selected an exercise case', description: label })
    }
    setOperationsSelection({ caseIndex, planIndex })
  }

  function selectOperationPlan(caseIndex: number, planIndex: number) {
    const plan = data?.cases[caseIndex]?.output.plans[planIndex]
    if (plan) addEvent({ category: 'rescue-plan-selection', title: 'Selected a rescue operations plan', description: `${plan.team} → ${plan.refuge} · ${plan.minutes} simulated min`, details: `Route: ${plan.path.join(' → ')}` })
    setOperationsSelection({ caseIndex, planIndex })
  }

  const selectedOperationPlan = data?.cases[operationsSelection.caseIndex]?.output.plans[operationsSelection.planIndex] ?? null

  if (!import.meta.env.DEV && exercise.mode !== 'exercise') {
    return <ApplicationLayout refreshedAt={refreshedAt} activePage={activePage} onNavigate={navigate}>
      <p className="operating-note" role="status">Preparing exercise workspace…</p>
    </ApplicationLayout>
  }

  return <ApplicationLayout refreshedAt={refreshedAt} activePage={activePage} onNavigate={navigate}>
    {import.meta.env.DEV && loadError ? <div className="load-state error-state"><span className="summary-icon amber"><Icon name="alert" /></span><div><h2>Scenario data unavailable</h2><p>{loadError}. Check that Vite is serving both public JSON fixtures.</p></div></div> : import.meta.env.DEV && !data ? <div className="load-state"><span className="loading-ring" /><div><h2>Loading exercise scenario</h2><p>Reading local scenario and simulation fixtures…</p></div></div> : <>
      {activePage === 'network-map' && exercise.mode === 'exercise' && (exercise.snapshot
        ? <NetworkMap scenario={exercise.snapshot} plan={exercise.snapshot.plan} source="exercise" />
        : <p className="operating-note" role="status">A confirmed exercise snapshot is required to view the network.</p>)}
      {activePage === 'mission-control' && <ExerciseConnection />}
      {activePage === 'mission-control' && exercise.mode === 'exercise' && exercise.snapshot && <>
        <section className="intro-row mission-overview"><div><div className="eyebrow intro-eyebrow">EXERCISE STATE</div><h2>Mission Control</h2><p>{exercise.stale ? 'Last confirmed snapshot · stale' : 'Confirmed exercise snapshot'}</p></div><div className="intro-revision"><span>EXERCISE REVISION</span><b>R{exercise.revision}</b><small>{exercise.status}</small></div></section>
        <div className="dashboard-grid mission-dashboard-grid"><NetworkMap scenario={exercise.snapshot} plan={exercise.snapshot.plan} source="exercise" />
          <section className="panel confirmed-plan-card"><div className="panel-heading"><div><div className="eyebrow">CONFIRMED SNAPSHOT</div><h2>Exercise plan</h2></div></div>
            <div className="confirmed-plan-body">{exercise.snapshot.plan ? <><p className="confirmed-plan-name">{exercise.snapshot.plan.team} &middot; {exercise.snapshot.plan.refuge}</p><p className="confirmed-plan-meta">{exercise.snapshot.plan.status} &middot; {exercise.snapshot.plan.minutes} simulated min</p><p className="confirmed-plan-route"><code>{exercise.snapshot.plan.path.join(' → ')}</code></p></> : <p>No approved plan in this snapshot.</p>}</div>
          </section>
        </div>
        <section className="summary-grid mission-kpis" aria-label="Exercise summary">
          {[
            ['Incident status', exercise.snapshot.incident.status],
            ['Travellers', exercise.snapshot.incident.people],
            ['Assigned teams', exercise.snapshot.teams.filter(team => team.assignment !== null).length],
            ['Free refuge places', exercise.snapshot.refuges.reduce((sum, refuge) => sum + refuge.free, 0)],
          ].map(([label, value]) => <article className="summary-card" key={label}><div className="summary-copy"><span>{label}</span><div className="summary-value">{value}</div></div></article>)}
        </section>
      </>}
      {activePage === 'mission-control' && exercise.mode === 'exercise' && !exercise.snapshot && <p className="operating-note">Exercise dashboard is waiting for a confirmed snapshot.</p>}
      {import.meta.env.DEV && activePage === 'mission-control' && exercise.mode === 'fixtures' && <>
        <section className="intro-row mission-overview"><div><div className="eyebrow intro-eyebrow">OPERATIONS OVERVIEW <span className="live-pip" /> FIXTURE MODE</div><h2>Good evening, Coordinator</h2><p>Situation overview for the winter corridor exercise.</p></div><div className="intro-revision"><span>SCENARIO REVISION</span><b>R{fixtureData.scenario.revision}</b><small>Local exercise state</small></div></section>
        <div className="dashboard-grid mission-dashboard-grid"><NetworkMap scenario={fixtureData.scenario} plan={fixtureData.cases[0]?.output.plans[selectedPlan] ?? null} /><aside className="dashboard-side"><RescuePlanPanel scenario={fixtureData.scenario} baseline={fixtureData.cases[0].output} selectedPlan={selectedPlan} onSelect={selectPlan} /><div className="operating-note"><span><Icon name="shield" size={16} /></span><div><b>Human review required</b><p>All routes and capacities shown are illustrative fixture data. This exercise does not dispatch responders.</p></div></div></aside><div className="detail-grid"><IncidentPanel scenario={fixtureData.scenario} /><ActivityPanel events={events} /></div></div>
        <SummaryCards scenario={fixtureData.scenario} />
        <FixtureCheck cases={fixtureData.cases} />
      </>}
      {activePage === 'incidents' && (exercise.mode === 'exercise'
        ? <ExerciseIncidentReview key={exercise.revision ?? 'none'} />
        : <IncidentsPage scenario={fixtureData.scenario} onViewMap={node => navigateToMap({ focusNode: node })} />)}
      {import.meta.env.DEV && activePage === 'network-map' && exercise.mode === 'fixtures' && <NetworkMapPage key={mapPreset.token} scenario={fixtureData.scenario} cases={fixtureData.cases} preset={mapPreset} />}
      {activePage === 'rescue-teams' && (exercise.mode === 'exercise' ? <ExerciseTeamAssignments /> : <RescueTeamsPage scenario={fixtureData.scenario} cases={fixtureData.cases} onViewMap={(caseIndex, planIndex) => navigateToMap({ caseIndex, planIndex })} />)}
      {activePage === 'safe-havens' && (exercise.mode === 'exercise' ? <ExerciseRefugeCapacity /> : <SafeHavensPage scenario={fixtureData.scenario} selectedPlan={selectedOperationPlan} onViewMap={node => navigateToMap({ focusNode: node })} />)}
      {activePage === 'rescue-operations' && (exercise.mode === 'exercise'
        ? <div className="exercise-operations-stack"><ExerciseProposals key={exercise.revision ?? 'none'} /><ExerciseClosures key={`closures-${exercise.revision ?? 'none'}`} /><ExerciseAcknowledgements key={`ack-${exercise.revision ?? 'none'}`} /></div>
        : <RescueOperationsPage cases={fixtureData.cases} caseIndex={operationsSelection.caseIndex} planIndex={operationsSelection.planIndex} onSelectionChange={selectOperation} onPlanSelect={selectOperationPlan} onViewMap={(caseIndex, planIndex) => navigateToMap({ caseIndex, planIndex })} />)}
      {activePage === 'simulation-lab' && (exercise.mode === 'exercise'
        ? <ExerciseSimulationLab snapshot={exercise.snapshot} current={exercise.status === 'connected' && !exercise.stale} runSimulation={exercise.runSimulation} />
        : <SimulationLabPage scenario={fixtureData.scenario} cases={fixtureData.cases} />)}
      {activePage === 'sarathi' && <SarathiPage />}
      {activePage === 'activity-timeline' && (exercise.mode === 'exercise' ? <ExerciseAuditTimeline /> : <ActivityTimelinePage />)}
      {activePage === 'exercise-reports' && (exercise.mode === 'exercise' ? <ExerciseSnapshotReport /> : <ExerciseReportsPage scenario={fixtureData.scenario} cases={fixtureData.cases} caseIndex={operationsSelection.caseIndex} planIndex={operationsSelection.planIndex} />)}
    </>}
  </ApplicationLayout>
}
