// Property names mirror JSON exactly. In particular, audit and snapshot fields
// retain snake_case while request fields such as requestId use camelCase.
// No key conversion is required when serializing or reading these models.
export type IncidentId = 'I-01'
export type IncidentStatus = 'REPORTED' | 'REVIEWED' | 'ASSIGNED' | 'CONTACTED' | 'ARRIVED'
export type PlanStatus = 'APPROVED' | 'NEEDS_REVIEW' | 'COMPLETED'
export type AcknowledgementStatus = 'CONTACTED' | 'ARRIVED'
export type Road = [from: string, to: string, minutes: number]

export interface ExerciseIncident {
  id: IncidentId
  node: string
  people: number
  status: IncidentStatus
}

export interface ExerciseTeam {
  id: string
  node: string
  seats: number
  assignment: string | null
}

export interface ExerciseRefuge {
  id: string
  node: string
  free: number
  held: number
  occupied_since_start: number
}

export interface V2Candidate {
  team: string
  refuge: string
  minutes: number
  path: string[]
}

export interface ApprovedPlan extends V2Candidate {
  id: string
  people: number
  status: PlanStatus
  invalidated_edges: string[]
}

export type ExerciseAudit =
  | { revision: number; action: 'REVIEW'; people: number }
  | { revision: number; action: 'APPROVE'; request_id: string; plan_id: string; supersedes: string | null }
  | { revision: number; action: 'CLOSE_EDGE'; event_id: string; edge_id: string; affected_plan_id: string | null }
  | { revision: number; action: 'ADVANCE'; plan_id: string; status: AcknowledgementStatus }

export interface ExerciseSnapshot {
  mode: 'EXERCISE'
  revision: number
  incident: ExerciseIncident
  teams: ExerciseTeam[]
  refuges: ExerciseRefuge[]
  edges: Road[]
  closed: string[]
  plan: ApprovedPlan | null
  audit: ExerciseAudit[]
}

export interface PlanningResult<Mode extends 'EXERCISE' | 'SIMULATION'> {
  mode: Mode
  revision: number
  closed: string[]
  people: number
  covered: number
  plans: V2Candidate[]
  rejected: { team: string; refuge: string; reason: string }[]
}

export type ProposalsResponse = PlanningResult<'EXERCISE'>
export type SimulationResponse = PlanningResult<'SIMULATION'>

export interface MutationReceipt {
  mode: 'EXERCISE'
  revision: number
  incident: ExerciseIncident
  plan: ApprovedPlan | null
}

export interface ReviewRequest { incidentId: IncidentId; people: number; revision: number }
export interface ApprovalRequest {
  incidentId: IncidentId
  team: string
  refuge: string
  revision: number
  requestId: string
}
export interface ClosureRequest { eventId: string; edgeId: string; status: 'CLOSED'; revision: number }
export interface StatusRequest { planId: string; status: AcknowledgementStatus; revision: number }
export interface SimulationEdits {
  close?: string[]
  people?: number
  removeTeam?: 'Alpha' | 'Bravo' | null
  openJ?: boolean
}
export interface V2SimulationRequest { revision: number; edits: SimulationEdits }

export type V2ErrorCode = 'INVALID_INPUT' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' |
  'METHOD_NOT_ALLOWED' | 'CONFLICT' | 'UNAVAILABLE' | 'INTERNAL_ERROR'
export interface V2ErrorResponse {
  mode: 'EXERCISE'
  error: { code: V2ErrorCode; message: string }
}
