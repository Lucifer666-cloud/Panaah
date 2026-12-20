import { useMemo, useState } from 'react'
import type { FixtureCase, Scenario } from '../types'
import { fixtureCaseLabels } from '../services/fixtures'
import { Icon } from '../components/Icon'
import { ExerciseNotice, NotSpecified, ResourceField, ResourcePageLayout } from '../components/ResourcePageLayout'
import { useActivityStore } from '../services/activityStore'

export function RescueTeamsPage({ scenario, cases, onViewMap }: { scenario: Scenario; cases: FixtureCase[]; onViewMap: (caseIndex: number, planIndex: number) => void }) {
  const [selectedId, setSelectedId] = useState(scenario.teams[0]?.id ?? '')
  const team = scenario.teams.find(item => item.id === selectedId) ?? scenario.teams[0]
  const { addEvent } = useActivityStore()
  const records = scenario.teams.map(item => ({ id: item.id, name: item.id, type: 'Rescue team', summary: `Node ${item.node} · ${item.seats} seats listed`, icon: 'team' as const }))
  const relatedPlans = useMemo(() => cases.flatMap((fixture, caseIndex) => fixture.output.plans.flatMap((plan, planIndex) => plan.team === team?.id ? [{ plan, caseIndex, planIndex, result: fixture.output }] : [])), [cases, team?.id])

  return <ResourcePageLayout eyebrow="RESOURCE OVERVIEW" title="Rescue Teams" description="Teams and seat counts represented in the local scenario fixture." records={records} selectedId={team?.id ?? selectedId} onSelect={id => { setSelectedId(id); const selected = scenario.teams.find(item => item.id === id); if (selected) addEvent({ category: 'team-inspection', title: 'Inspected a rescue team', description: `${selected.id} · node ${selected.node} · ${selected.seats} seats listed`, details: 'Availability and team details are not specified in the fixture.' }) }}>
    {team ? <>
      <div className="resource-detail-heading"><div><div className="eyebrow">FIXTURE TEAM RECORD</div><h3>{team.id}</h3><p>Team details available in scenario.json</p></div><span className="resource-state-tag">STATUS NOT PROVIDED</span></div>
      <div className="resource-fields"><ResourceField label="Team name">{team.id}</ResourceField><ResourceField label="Associated scenario node">{team.node}</ResourceField><ResourceField label="Seats listed in fixture">{team.seats}</ResourceField><ResourceField label="Availability / status"><NotSpecified /></ResourceField><ResourceField label="Current assignment"><NotSpecified /></ResourceField><ResourceField label="Members, vehicle and equipment"><NotSpecified /></ResourceField></div>
      <section className="related-plans"><div className="related-plans-heading"><div><div className="eyebrow">FIXTURE RELATIONSHIPS</div><h4>Candidate plans containing {team.id}</h4></div><span>{relatedPlans.length}</span></div>
        {relatedPlans.length ? <div className="related-plan-list">{relatedPlans.map(({ plan, caseIndex, planIndex, result }) => <article className="related-plan-card" key={`${caseIndex}-${planIndex}`}><div className="related-plan-main"><b>{plan.refuge}</b><span>{fixtureCaseLabels[caseIndex] ?? `Case ${caseIndex + 1}`}</span><small>{plan.path.join(' → ')}</small></div><div className="related-plan-meta"><b>{plan.minutes}<small> min</small></b><span>{result.covered}/{result.people} covered</span></div><button type="button" className="text-action" onClick={() => onViewMap(caseIndex, planIndex)}><Icon name="map" size={14} /> View route on map</button></article>)}</div> : <p className="no-related-plans">No candidate plan for this team in the supplied cases.</p>}
      </section>
      <ExerciseNotice>These are fixture candidate plans, not assignments. Team availability and dispatch status are not supplied.</ExerciseNotice>
    </> : <div className="resource-detail-empty">No rescue team records are supplied.</div>}
  </ResourcePageLayout>
}
