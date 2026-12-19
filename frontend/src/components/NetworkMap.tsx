import { useMemo, useState } from 'react'
import type { Plan, Scenario } from '../types'
import { Icon } from './Icon'
import { useActivityStore } from '../services/activityStore'

type Point = { x: number; y: number }
export const mapPositions: Record<string, Point> = {
  A: { x: 104, y: 214 }, B: { x: 104, y: 354 }, J: { x: 302, y: 214 }, K: { x: 500, y: 354 },
  I: { x: 500, y: 214 }, S: { x: 302, y: 72 }, C: { x: 500, y: 72 }, H: { x: 680, y: 354 },
}
export const roadKey = (a: string, b: string) => [a, b].sort().join('-')

export function NetworkMap({ scenario, plan, source = 'fixtures' }: { scenario: Scenario; plan: Plan | null; source?: 'fixtures' | 'exercise' }) {
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  const { addEvent } = useActivityStore()
  const nodeData = useMemo(() => {
    const result = new Map<string, { label: string; kind: string; detail: string }>()
    scenario.teams.forEach(team => result.set(team.node, { label: team.id, kind: 'team', detail: `${team.seats} seats · team listed in exercise` }))
    result.set(scenario.incident.node, { label: 'Incident', kind: 'incident', detail: `${scenario.incident.id} · ${scenario.incident.people} travellers` })
    scenario.refuges.forEach(refuge => result.set(refuge.node, { label: refuge.id, kind: 'refuge', detail: `${refuge.free} available places in ${source === 'fixtures' ? 'fixture' : 'exercise state'}` }))
    for (const id of scenario.edges.flatMap(edge => [edge[0], edge[1]])) if (!result.has(id)) result.set(id, { label: `Junction ${id}`, kind: 'junction', detail: 'Network junction in schematic' })
    return result
  }, [scenario, source])
  const closed = new Set(scenario.closed.map(id => id.toUpperCase()))
  const routePairs = new Set(plan ? plan.path.slice(1).map((node, index) => roadKey(plan.path[index], node)) : [])
  const nodes = [...nodeData.entries()].filter(([id]) => mapPositions[id])
  const node = selectedNode ? nodeData.get(selectedNode) : null

  return <section className="panel map-panel" aria-labelledby="map-heading">
    <div className="panel-heading map-heading"><div><div className="eyebrow">LIVE SCHEMATIC</div><h2 id="map-heading">Rescue network</h2></div><span className="map-tag"><span className="source-dot" /> SCHEMATIC VIEW</span></div>
    <div className="map-frame"><div className="map-topline"><span><Icon name="pin" size={14} /> Winter corridor · {source === 'exercise' ? 'exercise network' : 'illustrative network'}</span><span>7 links <b>·</b> {scenario.closed.length} closed</span></div>
      <svg className="network-svg" viewBox="0 0 760 430" role="group" aria-label="Interactive schematic road network with teams, incident, refuges and road closure">
        <defs><pattern id="map-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M 28 0 L 0 0 0 28" fill="none" stroke="#253848" strokeWidth=".65" opacity=".6" /></pattern></defs>
        <rect width="760" height="430" fill="url(#map-grid)" />
        {scenario.edges.map(([from, to, minutes]) => {
          const p1 = mapPositions[from], p2 = mapPositions[to]
          if (!p1 || !p2) return null
          const key = roadKey(from, to)
          const isClosed = closed.has(`${from}-${to}`.toUpperCase()) || closed.has(`${to}-${from}`.toUpperCase())
          const isRoute = routePairs.has(key) && !isClosed
          const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2
          const offset = from === 'J' && to === 'I' ? -15 : from === 'K' && to === 'I' ? 16 : from === 'J' && to === 'S' ? -15 : from === 'J' && to === 'C' ? 15 : 0
          return <g key={`${from}-${to}`}>
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} className={`road ${isClosed ? 'road-closed' : ''} ${isRoute ? 'road-route' : ''}`} />
            {isRoute && <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} className="road-route-glow" />}
            <g className="road-label" transform={`translate(${midX},${midY + offset})`}><rect x="-23" y="-11" width="46" height="22" rx="7"/><text textAnchor="middle" dominantBaseline="central">{minutes}<tspan> min</tspan></text></g>
            {isClosed && <g className="closed-label" transform={`translate(${midX + (from === 'J' ? 2 : 0)},${midY + offset + 22})`}><rect x="-36" y="-10" width="72" height="20" rx="5"/><text textAnchor="middle" dominantBaseline="central">CLOSED</text></g>}
          </g>
        })}
        {nodes.map(([id, info]) => {
          const p = mapPositions[id]
          const selected = selectedNode === id
          const selectNode = () => { setSelectedNode(selected ? null : id); if (!selected) addEvent({ category: 'node-selection', title: 'Inspected a network node', description: `${info.label} · node ${id}`, details: info.detail }) }
          return <g key={id} className={`map-node node-${info.kind} ${selected ? 'selected' : ''}`} role="button" tabIndex={0} aria-pressed={selected} aria-label={`${info.label}: ${info.detail}`} onClick={selectNode} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectNode() } }} transform={`translate(${p.x},${p.y})`}>
            <circle className="node-halo" r={info.kind === 'incident' ? 29 : 25} />
            <circle className="node-circle" r={info.kind === 'junction' ? 18 : 21} />
            <text className="node-code" textAnchor="middle" dominantBaseline="central">{id}</text>
            <text className="node-label" textAnchor="middle" y={info.kind === 'refuge' ? -35 : 38}>{info.label}</text>
            {info.kind === 'incident' && <circle className="incident-pulse" r="31" />}
          </g>
        })}
      </svg>
      {node && selectedNode && <div className="node-detail"><span className={`detail-dot ${node.kind}`} /><div><b>{node.label}</b><small>{node.detail}</small></div><button type="button" className="icon-button" aria-label="Close node details" onClick={() => setSelectedNode(null)}><Icon name="close" size={15} /></button></div>}
      <div className="map-legend"><span><i className="legend-symbol team" /> Rescue team</span><span><i className="legend-symbol incident" /> Incident</span><span><i className="legend-symbol refuge" /> Safe haven</span><span><i className="legend-line route" /> Selected route</span><span><i className="legend-line closed" /> Closed road</span></div>
    </div>
    <div className="map-footnote"><Icon name="shield" size={14} /> {source === 'exercise' ? 'Exercise road times only' : 'Illustrative road times only'} · Not for navigation or dispatch</div>
  </section>
}
