import { useState } from 'react'
import type { Plan, Scenario } from '../types'
import { getNodeInfo, refugeTypeLabel } from '../components/networkMapModel'
import { Icon } from '../components/Icon'
import { ExerciseNotice, NotSpecified, ResourceField, ResourcePageLayout } from '../components/ResourcePageLayout'
import { useActivityStore } from '../services/activityStore'

function facilityIcon(type: string) { return type === 'Hotel' ? 'bed' as const : type === 'Hall' ? 'grid' as const : 'home' as const }

export function SafeHavensPage({ scenario, selectedPlan, onViewMap }: { scenario: Scenario; selectedPlan: Plan | null; onViewMap: (node: string) => void }) {
  const [selectedNode, setSelectedNode] = useState(scenario.refuges[0]?.node ?? '')
  const refuge = scenario.refuges.find(item => item.node === selectedNode) ?? scenario.refuges[0]
  const { addEvent } = useActivityStore()
  const refugeInfo = refuge ? getNodeInfo(scenario, refuge.node) : null
  const kind = refugeInfo ? refugeTypeLabel(refugeInfo.type) : 'Safe haven'
  const records = scenario.refuges.map(item => {
    const type = refugeTypeLabel(getNodeInfo(scenario, item.node).type)
    return { id: item.node, name: item.id, type, summary: `Node ${item.node} · ${item.free} free places listed`, icon: facilityIcon(type) }
  })

  return <ResourcePageLayout eyebrow="REFUGE OVERVIEW" title="Safe Havens" description="Shelter, hall and hotel records represented in the local scenario fixture." records={records} selectedId={refuge?.node ?? selectedNode} onSelect={node => { setSelectedNode(node); const selected = scenario.refuges.find(item => item.node === node); if (selected) addEvent({ category: 'safe-haven-inspection', title: 'Inspected a safe haven', description: `${selected.id} · node ${selected.node} · ${selected.free} fixture free places`, details: 'Occupancy, services and operating status are not specified.' }) }}>
    {refuge ? <>
      <div className="resource-detail-heading"><div><div className="eyebrow">FIXTURE FACILITY RECORD</div><h3>{refuge.id}</h3><p>{kind} · scenario node {refuge.node}</p></div><span className="resource-state-tag">OPERATING STATUS NOT PROVIDED</span></div>
      <div className="resource-fields"><ResourceField label="Facility name">{refuge.id}</ResourceField><ResourceField label="Facility type">{kind}</ResourceField><ResourceField label="Node ID / location">{refuge.node} · schematic network node</ResourceField><ResourceField label="Free places listed in fixture">{refuge.free}</ResourceField><ResourceField label="Occupancy"><NotSpecified /></ResourceField><ResourceField label="Services / medical facilities"><NotSpecified /></ResourceField><ResourceField label="Operating status"><NotSpecified /></ResourceField><ResourceField label="Selected rescue plan destination">{selectedPlan ? selectedPlan.refuge === refuge.id ? 'Yes · selected fixture plan' : 'No · selected fixture plan uses another destination' : 'No feasible plan selected'}</ResourceField></div>
      <div className="resource-detail-actions"><button type="button" className="button-primary" onClick={() => onViewMap(refuge.node)}><Icon name="map" size={15} /> View on Network Map</button><span>Opens this facility node in the schematic.</span></div>
      <ExerciseNotice>Fixture free-place counts are reproduced as supplied. Occupancy and facility services are not specified.</ExerciseNotice>
    </> : <div className="resource-detail-empty">No safe haven records are supplied.</div>}
  </ResourcePageLayout>
}
