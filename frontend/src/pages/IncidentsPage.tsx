import { useState } from 'react'
import type { Scenario } from '../types'
import { Icon } from '../components/Icon'
import { ExerciseNotice, NotSpecified, ResourceField, ResourcePageLayout } from '../components/ResourcePageLayout'
import { useActivityStore } from '../services/activityStore'

export function IncidentsPage({ scenario, onViewMap }: { scenario: Scenario; onViewMap: (node: string) => void }) {
  const incident = scenario.incident
  const [selectedId, setSelectedId] = useState(incident.id)
  const { addEvent } = useActivityStore()
  const records = [{ id: incident.id, name: `Incident ${incident.id}`, type: 'Incident', summary: `Node ${incident.node} · ${incident.people} travellers`, icon: 'alert' as const }]

  return <ResourcePageLayout eyebrow="INCIDENT MANAGEMENT" title="Incidents" description="Review the incident information present in the local scenario fixture." records={records} selectedId={selectedId} onSelect={id => { setSelectedId(id); addEvent({ category: 'incident-inspection', title: 'Inspected an incident', description: `${incident.id} · node ${incident.node} · ${incident.people} travellers`, details: 'Incident details are limited to the supplied scenario fixture.' }) }}>
    {selectedId === incident.id ? <>
      <div className="resource-detail-heading"><div><div className="eyebrow">EXERCISE INCIDENT</div><h3>{incident.id}</h3><p>Incident record from scenario.json</p></div><span className="resource-state-tag">FIXTURE RECORD</span></div>
      <div className="resource-fields"><ResourceField label="Incident name">Incident {incident.id}</ResourceField><ResourceField label="Location node">{incident.node} · schematic network node</ResourceField><ResourceField label="Travellers in group">{incident.people} people</ResourceField><ResourceField label="Status"><NotSpecified /></ResourceField><ResourceField label="Severity"><NotSpecified /></ResourceField><ResourceField label="Required assistance"><NotSpecified /></ResourceField><ResourceField label="Report details and verification"><NotSpecified /></ResourceField></div>
      <div className="resource-detail-actions"><button type="button" className="button-primary" onClick={() => onViewMap(incident.node)}><Icon name="map" size={15} /> View on Network Map</button><span>Opens the fixture incident node.</span></div>
      <ExerciseNotice />
    </> : <div className="resource-detail-empty">Select the incident to inspect its fixture details.</div>}
  </ResourcePageLayout>
}
