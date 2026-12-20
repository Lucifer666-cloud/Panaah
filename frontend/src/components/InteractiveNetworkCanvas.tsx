import type { KeyboardEvent } from 'react'
import type { Plan, Scenario, SimulationResult } from '../types'
import { mapPositions, roadKey } from './NetworkMap'
import { edgeIsClosed, getNodeInfo } from './networkMapModel'

interface Props {
  scenario: Scenario
  result: SimulationResult
  plan: Plan | null
  zoom: number
  selectedNode: string | null
  selectedRoad: string | null
  onNodeSelect: (node: string) => void
  onRoadSelect: (road: string) => void
}

export function InteractiveNetworkCanvas({ scenario, result, plan, zoom, selectedNode, selectedRoad, onNodeSelect, onRoadSelect }: Props) {
  const routeEdges = new Set(plan ? plan.path.slice(1).map((node, index) => roadKey(plan.path[index], node)) : [])
  const nodeIds = [...new Set(scenario.edges.flatMap(([from, to]) => [from, to]))]
  const center = { x: 380, y: 215 }
  const transform = `translate(${center.x} ${center.y}) scale(${zoom}) translate(${-center.x} ${-center.y})`
  const activateOnKey = (event: KeyboardEvent<SVGGElement>, action: () => void) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); action() }
  }

  return <svg className="explorer-svg" viewBox="0 0 760 430" role="group" aria-label="Interactive exercise network map">
    <defs><pattern id="explorer-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M 28 0 L 0 0 0 28" fill="none" stroke="#253848" strokeWidth=".65" opacity=".6" /></pattern></defs>
    <rect width="760" height="430" fill="url(#explorer-grid)" />
    <g transform={transform}>
      {scenario.edges.map(([from, to, minutes]) => {
        const a = mapPositions[from], b = mapPositions[to]
        if (!a || !b) return null
        const key = roadKey(from, to)
        const closed = edgeIsClosed(result.closed, from, to)
        const onRoute = routeEdges.has(key) && !closed
        const selected = selectedRoad === key
        const middleX = (a.x + b.x) / 2
        const middleY = (a.y + b.y) / 2
        const offsetY = (from === 'J' && to === 'I') || (from === 'J' && to === 'S') ? -17 : (from === 'K' && to === 'I') || (from === 'J' && to === 'C') ? 17 : 0
        const select = () => onRoadSelect(key)
        return <g key={key} className={`explorer-road ${closed ? 'closed' : 'open'} ${onRoute ? 'on-route' : ''} ${selected ? 'road-selected' : ''}`} role="button" tabIndex={0} aria-pressed={selected} aria-label={`Road ${from} to ${to}, ${closed ? 'closed' : 'open'}, ${minutes} simulated minutes`} onClick={select} onKeyDown={event => activateOnKey(event, select)}>
          <line className="road-hit-area" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
          {selected && <line className="road-selection-halo" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />}
          {onRoute && <line className="explorer-route-glow" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />}
          <line className="explorer-road-line" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
          <g className={`explorer-road-label ${closed ? 'label-closed' : ''} ${selected ? 'label-selected' : ''}`} transform={`translate(${middleX},${middleY + offsetY})`}><rect x="-31" y="-13" width="62" height="26" rx="8"/><text textAnchor="middle" dominantBaseline="central">{minutes}<tspan> min</tspan></text></g>
          {closed && <g className="explorer-closed-tag" transform={`translate(${middleX},${middleY + offsetY + 28})`}><rect x="-39" y="-10" width="78" height="20" rx="5"/><text textAnchor="middle" dominantBaseline="central">CLOSED</text></g>}
        </g>
      })}
      {nodeIds.map(node => {
        const position = mapPositions[node]
        if (!position) return null
        const info = getNodeInfo(scenario, node)
        const selected = selectedNode === node
        return <g key={node} transform={`translate(${position.x} ${position.y})`} className={`explorer-node node-${info.type} ${selected ? 'node-selected' : ''}`} role="button" tabIndex={0} aria-pressed={selected} aria-label={`${info.name}, ${info.type}`} onClick={() => onNodeSelect(node)} onKeyDown={event => activateOnKey(event, () => onNodeSelect(node))}>
          <circle className="explorer-node-halo" r={info.type === 'incident' ? 32 : 28} />
          {info.type === 'shelter' ? <rect className="explorer-node-shape" x="-21" y="-21" width="42" height="42" rx="9" /> : info.type === 'hall' ? <polygon className="explorer-node-shape" points="0,-24 21,-12 21,12 0,24 -21,12 -21,-12" /> : info.type === 'hotel' ? <rect className="explorer-node-shape" x="-21" y="-21" width="42" height="42" rx="16" /> : <circle className="explorer-node-shape" r={info.type === 'junction' ? 19 : 22} />}
          <text className="explorer-node-code" textAnchor="middle" dominantBaseline="central">{node}</text>
          <text className="explorer-node-label" textAnchor="middle" y={info.type === 'shelter' || info.type === 'hall' || info.type === 'hotel' ? -39 : 40}>{info.name}</text>
          {info.type === 'incident' && <circle className="explorer-incident-pulse" r="34" />}
        </g>
      })}
    </g>
  </svg>
}
