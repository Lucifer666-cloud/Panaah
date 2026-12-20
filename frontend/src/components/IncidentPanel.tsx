import type { Scenario } from '../types'
import { Icon } from './Icon'

export function IncidentPanel({ scenario }: { scenario: Scenario }) {
  return <section className="panel incident-panel" aria-labelledby="incident-heading">
    <div className="panel-heading"><div><div className="eyebrow">PRIORITY INCIDENT</div><h2 id="incident-heading">Incident overview</h2></div><span className="status-chip amber"><i /> Status not supplied</span></div>
    <div className="incident-main"><div className="incident-id"><span className="incident-symbol"><Icon name="alert" size={19} /></span><div><span>INCIDENT ID</span><b>{scenario.incident.id}</b></div></div><div className="incident-location"><span className="location-pin"><Icon name="pin" size={17} /></span><div><span>LAST KNOWN LOCATION</span><b>Junction {scenario.incident.node}</b><small>Network reference · schematic</small></div></div></div>
    <div className="incident-stats"><div><span>People in group</span><b><Icon name="users" size={16} /> {scenario.incident.people} travellers</b></div><div><span>Required assistance</span><b className="muted-value">Not supplied in fixture</b></div></div>
    <div className="incident-note"><span className="note-mark">i</span><span>Incident status is not included in the local scenario. No report or field verification is available.</span></div>
  </section>
}
