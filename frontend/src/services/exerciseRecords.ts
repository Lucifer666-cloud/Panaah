import type { ExerciseState } from './ExerciseStore'
import type { ExerciseAudit, ExerciseSnapshot } from '../types/v2'

export type RecordStatus = 'waiting' | 'stale' | 'mismatch' | 'ready'

// Audit records carry revisions, but the contract supplies no timestamps.
export function recordStatus(state: Pick<ExerciseState, 'mode' | 'status' | 'stale' | 'snapshot'>): RecordStatus {
  const snapshot = state.snapshot
  if (state.mode !== 'exercise' || !snapshot) return 'waiting'
  let previous = 1
  for (const entry of snapshot.audit) {
    if (entry.revision !== previous + 1 || entry.revision > snapshot.revision) return 'mismatch'
    previous = entry.revision
  }
  if (previous !== snapshot.revision) return 'mismatch'
  return state.status === 'connected' && !state.stale ? 'ready' : 'stale'
}

export function auditDescription(entry: ExerciseAudit): string {
  switch (entry.action) {
    case 'REVIEW': return `Reviewed ${entry.people} people`
    case 'APPROVE': return `Approved ${entry.plan_id} (request ${entry.request_id}${entry.supersedes ? `, replaces ${entry.supersedes}` : ''})`
    case 'CLOSE_EDGE': return `Closed ${entry.edge_id} (event ${entry.event_id}${entry.affected_plan_id ? `, affected ${entry.affected_plan_id}` : ''})`
    case 'ADVANCE': return `${entry.plan_id}: ${entry.status}`
  }
}

function csvCell(value: string | number | null | undefined) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`
}

export function exerciseAuditCsv(snapshot: ExerciseSnapshot): string {
  const rows: (string | number | null | undefined)[][] = [
    ['data_source', 'snapshot_revision', 'revision', 'action', 'people', 'request_id', 'plan_id', 'supersedes', 'event_id', 'edge_id', 'affected_plan_id', 'status'],
    ...snapshot.audit.map(entry => {
      const base = ['LOCAL_EXERCISE', snapshot.revision, entry.revision, entry.action]
      switch (entry.action) {
        case 'REVIEW': return [...base, entry.people, '', '', '', '', '', '', '']
        case 'APPROVE': return [...base, '', entry.request_id, entry.plan_id, entry.supersedes, '', '', '', '']
        case 'CLOSE_EDGE': return [...base, '', '', '', '', entry.event_id, entry.edge_id, entry.affected_plan_id, '']
        case 'ADVANCE': return [...base, '', '', entry.plan_id, '', '', '', '', entry.status]
      }
    }),
  ]
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}

export function exerciseReportLines(snapshot: ExerciseSnapshot) {
  const lines: { text: string; kind: 'title' | 'section' | 'body' | 'muted' | 'blank' }[] = [
    { text: 'PANAAH EXERCISE REPORT', kind: 'title' },
    { text: `Source: local persisted exercise snapshot | Revision R${snapshot.revision}`, kind: 'muted' },
    { text: 'Synthetic exercise only. Browser activity and hypothetical simulations are excluded.', kind: 'muted' },
    { text: 'INCIDENT', kind: 'section' },
    { text: `${snapshot.incident.id} | ${snapshot.incident.status} | ${snapshot.incident.people} people | Node ${snapshot.incident.node}`, kind: 'body' },
    { text: 'TEAM ASSIGNMENTS', kind: 'section' },
  ]
  snapshot.teams.forEach(team => lines.push({ text: `${team.id} | Node ${team.node} | ${team.seats} seats | Assignment: ${team.assignment ?? 'Unassigned'}`, kind: 'body' }))
  lines.push({ text: 'REFUGE CAPACITY', kind: 'section' })
  snapshot.refuges.forEach(refuge => lines.push({ text: `${refuge.id} | Free ${refuge.free} | Held ${refuge.held} | Exercise arrivals ${refuge.occupied_since_start}`, kind: 'body' }))
  lines.push({ text: 'EXERCISE AUDIT', kind: 'section' })
  if (!snapshot.audit.length) lines.push({ text: 'No persisted exercise events.', kind: 'body' })
  snapshot.audit.forEach(entry => lines.push({ text: `R${entry.revision} | ${entry.action} | ${auditDescription(entry)}`, kind: 'body' }))
  return lines
}
