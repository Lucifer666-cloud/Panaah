import { useExerciseStore } from '../services/ExerciseStore'
import { auditDescription, exerciseAuditCsv, exerciseReportLines, recordStatus } from '../services/exerciseRecords'
import { buildPdf, downloadBlob, wrapPdfText } from '../services/reportExports'
import type { ExerciseAudit } from '../types/v2'

function AuditIdentifier({ label, value }: { label: string; value: string }) {
  return <span className="audit-identifier"><span>{label}</span><code title={value}>{value}</code></span>
}

function AuditEntryDetails({ entry }: { entry: ExerciseAudit }) {
  switch (entry.action) {
    case 'APPROVE': return <>
      <p>Approved {entry.plan_id}</p>
      <div className="audit-identifiers"><AuditIdentifier label="Request" value={entry.request_id} />
        {entry.supersedes && <AuditIdentifier label="Replaces" value={entry.supersedes} />}</div>
    </>
    case 'CLOSE_EDGE': return <>
      <p>Closed {entry.edge_id}</p>
      <div className="audit-identifiers"><AuditIdentifier label="Event" value={entry.event_id} />
        {entry.affected_plan_id && <AuditIdentifier label="Affected plan" value={entry.affected_plan_id} />}</div>
    </>
    default: return <p>{auditDescription(entry)}</p>
  }
}

function useRecords() {
  const exercise = useExerciseStore()
  return { ...exercise, recordStatus: recordStatus(exercise) }
}

function RecordNotice() {
  const { recordStatus: status, snapshot, message } = useRecords()
  return <div className="activity-scope-banner" role="status">
    {status === 'waiting' ? 'Waiting for a confirmed exercise snapshot.' :
      status === 'stale' ? `Last confirmed snapshot R${snapshot?.revision} is stale. Exports are disabled.` :
      status === 'mismatch' ? 'Audit revisions do not match the snapshot. Refresh state before viewing or exporting records.' :
      `Local persisted exercise · R${snapshot?.revision} · EXERCISE ONLY`}
    {message && <span> {message}</span>}
  </div>
}

export function ExerciseAuditTimeline() {
  const [view, setView] = useState<'exercise' | 'browser'>('exercise')
  const { snapshot, recordStatus: status } = useRecords()
  const entries = snapshot && status !== 'mismatch' && status !== 'waiting' ? [...snapshot.audit].reverse() : []
  return <div className="activity-page">
    <div className="timeline-actions" role="group" aria-label="Timeline source">
      <button type="button" className={view === 'exercise' ? 'button-primary' : 'button-secondary'} aria-pressed={view === 'exercise'} onClick={() => setView('exercise')}>Exercise audit</button>
      <button type="button" className={view === 'browser' ? 'button-primary' : 'button-secondary'} aria-pressed={view === 'browser'} onClick={() => setView('browser')}>Browser activity</button>
    </div>
    {view === 'browser' ? <ActivityTimelinePage /> : <>
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">PERSISTED EXERCISE</div><h2>Exercise Audit Timeline</h2><p>Backend audit records ordered by revision. Browser activity is recorded separately.</p></div></header>
    <RecordNotice />
    <section className="panel timeline-panel"><div className="panel-heading"><div><div className="eyebrow">EXERCISE AUDIT</div><h3>Revision history</h3></div><span className="resource-count">{entries.length}</span></div>
      {entries.length ? <ol className="exercise-audit-list">{entries.map(entry => <li key={entry.revision} className="audit-entry">
        <span className="audit-revision">R{entry.revision}</span>
        <div className="audit-entry-content"><span className="audit-action">{entry.action}</span><AuditEntryDetails entry={entry} /></div>
      </li>)}</ol>
        : <p>{status === 'ready' || status === 'stale' ? 'No exercise audit events in this snapshot.' : 'No audit records available to display.'}</p>}
      <small className="audit-footer-note">Event timestamps are not supplied by the v2 contract.</small>
    </section></>}
  </div>
}

export function ExerciseTeamAssignments() {
  const { snapshot, recordStatus: status } = useRecords()
  const visible = snapshot && (status === 'ready' || status === 'stale')
  return <div className="resource-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">EXERCISE RESOURCES</div><h2>Team Assignments</h2><p>Assignments from the persisted exercise snapshot.</p></div></header>
    <RecordNotice />
    {visible && <section className="panel"><div className="panel-heading"><div><div className="eyebrow">EXERCISE STATE</div><h3>Rescue teams</h3></div></div>
      {snapshot.teams.length ? <div className="resource-fields">{snapshot.teams.map(team => <div className="resource-field" key={team.id}>
        <span>{team.id}</span><div>Node {team.node} · {team.seats} seats · {team.assignment ?? 'Unassigned'}</div>
      </div>)}</div> : <p>No teams in this snapshot.</p>}
    </section>}
  </div>
}

export function ExerciseRefugeCapacity() {
  const { snapshot, recordStatus: status } = useRecords()
  const visible = snapshot && (status === 'ready' || status === 'stale')
  return <div className="resource-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">EXERCISE RESOURCES</div><h2>Refuge Capacity</h2><p>Free, held and occupied exercise places from the snapshot.</p></div></header>
    <RecordNotice />
    {visible && <section className="panel"><div className="panel-heading"><div><div className="eyebrow">EXERCISE STATE</div><h3>Safe havens</h3></div></div>
      {snapshot.refuges.length ? <div className="resource-fields">{snapshot.refuges.map(refuge => <div className="resource-field" key={refuge.id}>
        <span>{refuge.id} · Node {refuge.node}</span><div>Free {refuge.free} · Held {refuge.held} · Exercise arrivals {refuge.occupied_since_start}</div>
      </div>)}</div> : <p>No refuges in this snapshot.</p>}
    </section>}
  </div>
}

export function ExerciseSnapshotReport() {
  const { snapshot, recordStatus: status } = useRecords()
  function exportCsv() {
    if (!snapshot || status !== 'ready') return
    downloadBlob(new Blob([exerciseAuditCsv(snapshot)], { type: 'text/csv;charset=utf-8' }), `panaah-exercise-audit-r${snapshot.revision}.csv`)
  }
  function exportPdf() {
    if (!snapshot || status !== 'ready') return
    const lines = exerciseReportLines(snapshot).flatMap(line => wrapPdfText(line.text).map(text => ({ ...line, text })))
    downloadBlob(buildPdf(lines), `panaah-exercise-snapshot-r${snapshot.revision}.pdf`)
  }
  return <div className="reports-page">
    <header className="resource-page-intro"><div><div className="eyebrow intro-eyebrow">PERSISTED EXERCISE</div><h2>Exercise Reports</h2><p>Export confirmed exercise records with their source revision.</p></div></header>
    <RecordNotice />
    <section className="panel"><div className="panel-heading"><div><div className="eyebrow">SNAPSHOT EXPORTS</div><h3>Download records</h3></div></div>
      <div className="exercise-panel-body">
      <p>CSV contains the exercise audit. PDF contains the incident, assignments, capacity and audit. Browser activity and simulations are excluded.</p>
      <div className="exercise-export-actions">
        <button type="button" className="button-secondary" disabled={status !== 'ready'} onClick={exportCsv}>Export audit CSV</button>
        <button type="button" className="button-primary" disabled={status !== 'ready'} onClick={exportPdf}>Export exercise PDF</button>
      </div>
      </div>
    </section>
  </div>
}
import { useState } from 'react'
import { ActivityTimelinePage } from '../pages/ActivityTimelinePage'
