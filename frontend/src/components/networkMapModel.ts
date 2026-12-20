import type { Scenario } from '../types'

export type NodeKind = 'incident' | 'team' | 'junction' | 'shelter' | 'hall' | 'hotel' | 'refuge'
export interface MapNodeInfo {
  node: string
  name: string
  type: NodeKind
  details: string[]
}

export function getNodeInfo(scenario: Scenario, node: string): MapNodeInfo {
  const incident = scenario.incident.node === node ? scenario.incident : null
  if (incident) return { node, name: incident.id, type: 'incident', details: [`${incident.people} travellers in fixture`, 'Current operational status is not supplied'] }

  const team = scenario.teams.find(item => item.node === node)
  if (team) return { node, name: team.id, type: 'team', details: [`${team.seats} seats in fixture`, 'Availability is not specified'] }

  const refuge = scenario.refuges.find(item => item.node === node)
  if (refuge) {
    const lower = refuge.id.toLowerCase()
    const type: NodeKind = lower.includes('shelter') ? 'shelter' : lower.includes('hall') ? 'hall' : lower.includes('hotel') ? 'hotel' : 'refuge'
    return { node, name: refuge.id, type, details: [`${refuge.free} available places in fixture`, 'Capacity is illustrative; no reservation is recorded'] }
  }

  return { node, name: `Junction ${node}`, type: 'junction', details: ['Network junction in the schematic', 'No other node details are supplied'] }
}

export function edgeIsClosed(closed: string[], from: string, to: string): boolean {
  const values = new Set(closed.map(id => id.toUpperCase()))
  return values.has(`${from}-${to}`.toUpperCase()) || values.has(`${to}-${from}`.toUpperCase())
}

export function refugeTypeLabel(type: NodeKind): string {
  if (type === 'shelter') return 'Shelter'
  if (type === 'hall') return 'Hall'
  if (type === 'hotel') return 'Hotel'
  if (type === 'refuge') return 'Safe haven'
  if (type === 'team') return 'Rescue team'
  if (type === 'incident') return 'Incident'
  return 'Junction'
}
