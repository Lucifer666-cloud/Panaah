import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react'
import type { ApprovalRequest, ClosureRequest, ExerciseSnapshot, ProposalsResponse, ReviewRequest } from '../types/v2'

export type ExerciseMode = 'fixtures' | 'exercise'
export type ExerciseConnectionStatus = 'disconnected' | 'connecting' | 'connected'
export type PreparedOperation =
  | { kind: 'approval'; request: ApprovalRequest }
  | { kind: 'closure'; request: ClosureRequest }

export interface ExerciseState {
  mode: ExerciseMode
  status: ExerciseConnectionStatus
  snapshot: ExerciseSnapshot | null
  stale: boolean
  message: string | null
  reviewDraft: ReviewRequest | null
  proposals: ProposalsResponse | null
  proposalsMessage: string | null
  operationDraft: PreparedOperation | null
}

export type ExerciseAction =
  | { type: 'select-mode'; mode: ExerciseMode }
  | { type: 'loading'; message?: string }
  | { type: 'confirmed'; snapshot: ExerciseSnapshot }
  | { type: 'failed'; message: string }
  | { type: 'disconnected' }
  | { type: 'prepare-review'; request: ReviewRequest }
  | { type: 'clear-review' }
  | { type: 'proposals-received'; proposals: ProposalsResponse }
  | { type: 'proposals-failed'; revision: number; message: string }
  | { type: 'confirm-approval'; request: ApprovalRequest }
  | { type: 'confirm-closure'; request: ClosureRequest }
  | { type: 'clear-operation' }

export const initialExerciseState: ExerciseState = {
  mode: 'fixtures', status: 'disconnected', snapshot: null, stale: false, message: null,
  reviewDraft: null, proposals: null, proposalsMessage: null, operationDraft: null,
}

export function canonicalRoads(snapshot: ExerciseSnapshot): string[] {
  return snapshot.edges.map(([from, to]) => `${from}-${to}`)
}

function currentExercise(state: ExerciseState): state is ExerciseState & { snapshot: ExerciseSnapshot } {
  return state.mode === 'exercise' && state.status === 'connected' && !state.stale && state.snapshot !== null
}

function validIdentifier(value: string) {
  return value.trim().length > 0 && value.length <= 100
}

export function canApprove(state: ExerciseState, team: string, refuge: string): boolean {
  if (!currentExercise(state) || state.operationDraft || !state.proposals || state.proposals.revision !== state.snapshot.revision) return false
  const { incident, plan } = state.snapshot
  const transitionAllowed = (incident.status === 'REVIEWED' && plan === null) ||
    (incident.status === 'ASSIGNED' && plan?.status === 'NEEDS_REVIEW')
  return transitionAllowed && state.proposals.plans.some(candidate => candidate.team === team && candidate.refuge === refuge)
}

export function canCloseRoad(state: ExerciseState, edgeId: string): boolean {
  return currentExercise(state) && !state.operationDraft && canonicalRoads(state.snapshot).includes(edgeId) && !state.snapshot.closed.includes(edgeId)
}

export function exerciseReducer(state: ExerciseState, action: ExerciseAction): ExerciseState {
  switch (action.type) {
    case 'select-mode':
      if (state.mode === action.mode) return state
      return { ...state, mode: action.mode, status: 'disconnected', stale: state.snapshot !== null, message: null, reviewDraft: null, proposals: null, proposalsMessage: null, operationDraft: null }
    case 'loading':
      if (state.mode !== 'exercise') return state
      return { ...state, status: 'connecting', stale: state.snapshot !== null, message: action.message ?? 'Loading exercise state.', reviewDraft: null, proposals: null, proposalsMessage: null, operationDraft: null }
    case 'confirmed':
      if (state.mode !== 'exercise') return state
      if (state.snapshot && action.snapshot.revision <= state.snapshot.revision) {
        if (action.snapshot.revision === state.snapshot.revision) {
          // Reconfirm the existing snapshot without replacing it at the same revision.
          return { ...state, status: 'connected', stale: false, message: null, reviewDraft: null, operationDraft: null }
        }
        return { ...state, status: 'disconnected', stale: true, message: 'An older revision was received. The last confirmed state is shown.', reviewDraft: null, proposals: null, proposalsMessage: null, operationDraft: null }
      }
      return { ...state, status: 'connected', snapshot: action.snapshot, stale: false, message: null,
        reviewDraft: null, proposals: null, proposalsMessage: null, operationDraft: null }
    case 'failed':
      if (state.mode !== 'exercise') return state
      return { ...state, status: 'disconnected', stale: state.snapshot !== null, message: action.message, reviewDraft: null, proposals: null, proposalsMessage: null, operationDraft: null }
    case 'disconnected':
      return { ...state, status: 'disconnected', stale: state.snapshot !== null, message: null, reviewDraft: null, proposals: null, proposalsMessage: null, operationDraft: null }
    case 'prepare-review':
      if (state.mode !== 'exercise' || state.status !== 'connected' || state.stale ||
        !state.snapshot || state.snapshot.incident.status !== 'REPORTED' ||
        action.request.incidentId !== state.snapshot.incident.id || action.request.revision !== state.snapshot.revision ||
        !Number.isInteger(action.request.people) || action.request.people < 1 || action.request.people > 100) return state
      return { ...state, reviewDraft: action.request }
    case 'clear-review':
      return { ...state, reviewDraft: null }
    case 'proposals-received':
      if (state.mode !== 'exercise' || state.status !== 'connected' || state.stale || !state.snapshot ||
        !['REVIEWED', 'ASSIGNED'].includes(state.snapshot.incident.status)) return state
      if (action.proposals.revision !== state.snapshot.revision) return { ...state, proposals: null,
        proposalsMessage: 'Proposal revision differs from the confirmed state. Refresh proposals before approval.',
        operationDraft: state.operationDraft?.kind === 'approval' ? null : state.operationDraft }
      return { ...state, proposals: action.proposals, proposalsMessage: null,
        operationDraft: state.operationDraft?.kind === 'approval' ? null : state.operationDraft }
    case 'proposals-failed':
      if (state.mode !== 'exercise' || state.snapshot?.revision !== action.revision) return state
      return { ...state, proposals: null, proposalsMessage: action.message,
        operationDraft: state.operationDraft?.kind === 'approval' ? null : state.operationDraft }
    case 'confirm-approval':
      if (!canApprove(state, action.request.team, action.request.refuge) || !state.snapshot ||
        action.request.incidentId !== state.snapshot.incident.id || action.request.revision !== state.snapshot.revision ||
        !validIdentifier(action.request.requestId)) return state
      return { ...state, operationDraft: { kind: 'approval', request: action.request } }
    case 'confirm-closure':
      if (!canCloseRoad(state, action.request.edgeId) || !state.snapshot || action.request.revision !== state.snapshot.revision ||
        action.request.status !== 'CLOSED' || !validIdentifier(action.request.eventId)) return state
      return { ...state, operationDraft: { kind: 'closure', request: action.request } }
    case 'clear-operation':
      return { ...state, operationDraft: null }
  }
}

interface ExerciseStoreValue extends ExerciseState {
  revision: number | null
  dispatch: (action: ExerciseAction) => void
}

const ExerciseStoreContext = createContext<ExerciseStoreValue | null>(null)

// State transitions are local. A future data integration can dispatch confirmed snapshots.
export function ExerciseStoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(exerciseReducer, initialExerciseState)
  const value = useMemo(() => ({ ...state, revision: state.snapshot?.revision ?? null, dispatch }), [state])
  return <ExerciseStoreContext.Provider value={value}>{children}</ExerciseStoreContext.Provider>
}

export function useExerciseStore() {
  const context = useContext(ExerciseStoreContext)
  if (!context) throw new Error('useExerciseStore must be used within ExerciseStoreProvider')
  return context
}
