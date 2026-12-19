import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { InteractiveNetworkCanvas } from '../components/InteractiveNetworkCanvas'
import { edgeIsClosed, getNodeInfo, refugeTypeLabel } from '../components/networkMapModel'
import { roadKey } from '../components/NetworkMap'
import type { FixtureCase, MapPagePreset, Scenario } from '../types'
import { fixtureCaseLabels } from '../services/fixtures'
import { useActivityStore } from '../services/activityStore'

export function NetworkMapPage({ scenario, cases, preset }: { scenario: Scenario; cases: FixtureCase[]; preset: MapPagePreset }) {
  const [caseIndex, setCaseIndex] = useState(preset.caseIndex)
  const [planIndex, setPlanIndex] = useState(preset.planIndex)
  const [selectedNode, setSelectedNode] = useState<string | null>(preset.focusNode ?? null)
  const [selectedRoad, setSelectedRoad] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [legendOpen, setLegendOpen] = useState(true)
  const { addEvent } = useActivityStore()
  const current = cases[caseIndex]
  const result = current.output
  const plan = result.plans[planIndex] ?? null
  const selectedEdge = useMemo(() => selectedRoad ? scenario.edges.find(([from, to]) => roadKey(from, to) === selectedRoad) : undefined, [scenario.edges, selectedRoad])
  const nodeInfo = selectedNode ? getNodeInfo(scenario, selectedNode) : null
  const edgeClosed = selectedEdge ? edgeIsClosed(result.closed, selectedEdge[0], selectedEdge[1]) : false

  useEffect(() => {
    setCaseIndex(preset.caseIndex)
    setPlanIndex(preset.planIndex)
    setSelectedNode(preset.focusNode ?? null)
    setSelectedRoad(null)
  }, [preset])

  function changeCase(index: number) {
    setCaseIndex(index); setPlanIndex(0); setSelectedNode(null); setSelectedRoad(null)
    addEvent({ category: 'scenario-selection', title: 'Changed Network Map fixture case', description: fixtureCaseLabels[index] ?? `Case ${index + 1}` })
  }
  function selectPlan(index: number) {
    if (planIndex === index) return
    setPlanIndex(index); setSelectedNode(null); setSelectedRoad(null)
    const selected = result.plans[index]
    if (selected) addEvent({ category: 'rescue-plan-selection', title: 'Selected a map fixture plan', description: `${selected.team} → ${selected.refuge} · ${selected.minutes} simulated min`, details: `Route: ${selected.path.join(' → ')}` })
  }
  function nodeSelect(node: string) { if (selectedNode === node) return; setSelectedNode(node); setSelectedRoad(null); const info = getNodeInfo(scenario, node); addEvent({ category: 'node-selection', title: 'Inspected a map node', description: `${info.name} · node ${node}`, details: info.details.join(' · ') }) }
  function roadSelect(key: string) { if (selectedRoad === key) return; setSelectedRoad(key); setSelectedNode(null); const edge = scenario.edges.find(([from, to]) => roadKey(from, to) === key); if (edge) addEvent({ category: 'road-selection', title: 'Inspected a map road', description: `${edge[0]} — ${edge[1]} · ${edge[2]} simulated min`, details: `${edgeIsClosed(result.closed, edge[0], edge[1]) ? 'Closed' : 'Open'} in the selected fixture.` }) }

  return <div className="network-page">
    <section className="map-page-intro"><div><div className="eyebrow intro-eyebrow">NETWORK OPERATIONS <span className="live-pip" /> LOCAL FIXTURE MODE</div><h2>Network Map</h2><p>Explore the schematic corridor, fixture closures and available exercise routes.</p></div><div className="map-page-status"><span><b>{new Set(scenario.edges.flatMap(([a, b]) => [a, b])).size}</b> nodes</span><i /><span><b>{scenario.edges.length}</b> roads</span><i /><span className="map-status-demo">DEMO / EXERCISE ONLY</span></div></section>
    <div className="network-page-grid">
      <section className="panel explorer-panel" aria-labelledby="explorer-map-heading">
        <div className="explorer-heading"><div><div className="eyebrow">SCHEMATIC NETWORK</div><h3 id="explorer-map-heading">Winter corridor overview</h3></div><div className="map-controls" aria-label="Map controls"><button type="button" className="map-control-button" aria-label="Zoom out" title="Zoom out" disabled={zoom <= .8} onClick={() => setZoom(value => Math.max(.8, Number((value - .2).toFixed(1))))}>−</button><span className="zoom-value" aria-live="polite">{Math.round(zoom * 100)}%</span><button type="button" className="map-control-button" aria-label="Zoom in" title="Zoom in" disabled={zoom >= 2.2} onClick={() => setZoom(value => Math.min(2.2, Number((value + .2).toFixed(1))))}>+</button><button type="button" className="map-control-button reset-control" onClick={() => setZoom(1)}><Icon name="refresh" size={14} /><span>Reset</span></button><button type="button" className={`map-control-button legend-control ${legendOpen ? 'control-on' : ''}`} aria-pressed={legendOpen} onClick={() => setLegendOpen(value => !value)}>Legend</button></div></div>
        <div className="explorer-map-topline"><span><Icon name="pin" size={14} /> Fixture network · illustrative only</span><span className="open-road-count">{scenario.edges.length - result.closed.length} open <i /> {result.closed.length} closed in this view</span></div>
        <div className="explorer-map-viewport"><InteractiveNetworkCanvas scenario={scenario} result={result} plan={plan} zoom={zoom} selectedNode={selectedNode} selectedRoad={selectedRoad} onNodeSelect={nodeSelect} onRoadSelect={roadSelect} /></div>
        {legendOpen && <div className="explorer-legend" aria-label="Map legend"><span><i className="legend-symbol team" /> Team</span><span><i className="legend-symbol incident" /> Incident</span><span><i className="legend-symbol junction" /> Junction</span><span><i className="legend-symbol shelter" /> Shelter</span><span><i className="legend-symbol hall" /> Hall</span><span><i className="legend-symbol hotel" /> Hotel</span><span><i className="legend-line open" /> Open road</span><span><i className="legend-line closed" /> Closed road</span><span><i className="legend-line route" /> Selected route</span></div>}
        <div className="explorer-footnote"><Icon name="shield" size={14} /> All locations and travel estimates are fictional exercise data. Not for navigation or dispatch.</div>
      </section>

      <aside className="map-side-panels">
        <section className="panel map-scenario-panel" aria-labelledby="map-scenario-heading">
          <div className="panel-heading"><div><div className="eyebrow">ISOLATED WHAT-IF VIEW</div><h3 id="map-scenario-heading">Fixture scenario</h3></div><span className="status-chip amber"><i /> Exercise</span></div>
          <div className="scenario-picker"><label htmlFor="map-fixture-case">Choose a supplied case</label><select id="map-fixture-case" value={caseIndex} onChange={event => changeCase(Number(event.target.value))}>{cases.map((_, index) => <option key={index} value={index}>{fixtureCaseLabels[index] ?? `Case ${index + 1}`}</option>)}</select><small>Changes here affect only this map view.</small></div>
          <div className="map-result-metrics"><div><span>Planning coverage</span><b>{result.covered}<small> / {result.people}</small></b></div><span className={`route-availability ${plan ? 'is-available' : 'is-unavailable'}`}><i />{plan ? `${result.plans.length} eligible plan${result.plans.length === 1 ? '' : 's'}` : 'No feasible route'}</span></div>
          <div className="map-plan-list">{result.plans.length ? result.plans.map((item, index) => <button type="button" key={`${item.team}-${item.refuge}-${index}`} className={`map-plan-option ${planIndex === index ? 'selected' : ''}`} aria-pressed={planIndex === index} onClick={() => selectPlan(index)}><span className="plan-radio" /><span className="map-plan-copy"><b>{item.team} <i>to</i> {item.refuge}</b><small>{item.path.join(' → ')}</small></span><span className="map-plan-duration">{item.minutes}<small>min</small></span></button>) : <div className="no-route-state"><span className="no-route-icon"><Icon name="alert" size={16} /></span><div><b>No eligible route in this fixture</b><small>Travel duration: N/A · Field assessment is not modeled here.</small></div></div>}</div>
          {plan && <div className="selected-plan-strip"><Icon name="clock" size={14} /><span>Selected estimate</span><b>{plan.minutes} simulated min</b></div>}
          <div className="map-exercise-note">Scenario edits are isolated fixture results. They do not change the Mission Control baseline.</div>
        </section>

        <section className="panel map-inspector" aria-labelledby="inspector-heading">
          <div className="panel-heading"><div><div className="eyebrow">MAP INSPECTOR</div><h3 id="inspector-heading">{nodeInfo ? nodeInfo.name : selectedEdge ? `Road ${selectedEdge[0]} — ${selectedEdge[1]}` : 'Selection details'}</h3></div>{(nodeInfo || selectedEdge) && <button type="button" className="icon-button inspector-clear" aria-label="Clear map selection" onClick={() => { setSelectedNode(null); setSelectedRoad(null) }}><Icon name="close" size={15} /></button>}</div>
          {nodeInfo ? <div className="inspector-body"><span className={`inspector-type type-${nodeInfo.type}`}>{refugeTypeLabel(nodeInfo.type)}</span><div className="inspector-property"><small>MAP NODE</small><b>{nodeInfo.node} · {nodeInfo.name}</b></div>{nodeInfo.details.map(detail => <div className="inspector-detail" key={detail}><i />{detail}</div>)}</div> : selectedEdge ? <div className="inspector-body"><span className={`road-status ${edgeClosed ? 'status-closed' : 'status-open'}`}><i />{edgeClosed ? 'Closed in selected fixture' : 'Open in selected fixture'}</span><div className="inspector-property"><small>ROAD</small><b>{selectedEdge[0]} — {selectedEdge[1]}</b></div><div className="inspector-property"><small>FIXTURE TRAVEL TIME</small><b>{selectedEdge[2]} simulated minutes</b></div><div className="inspector-detail"><i />Physical distance is not provided in the fixture.</div></div> : plan ? <div className="inspector-body"><span className="inspector-type type-route">Selected route</span><div className="inspector-property"><small>ORDERED PATH</small><b>{plan.path.join(' → ')}</b></div><div className="inspector-property"><small>TEAM → SAFE HAVEN</small><b>{plan.team} → {plan.refuge}</b></div><div className="inspector-detail"><i />Click any node or road to inspect its fixture details.</div></div> : <div className="inspector-empty"><span><Icon name="map" size={17} /></span><b>No feasible route selected</b><p>Choose another fixture case or click a node or road to inspect it.</p><small>Road distances are unavailable; only fixture travel-time weights are shown.</small></div>}
        </section>
      </aside>
    </div>
  </div>
}
