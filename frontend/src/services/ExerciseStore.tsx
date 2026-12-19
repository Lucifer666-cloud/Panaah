import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react'
import type { ExerciseSnapshot, ProposalsResponse, ReviewRequest } from '../types/v2'

export type ExerciseMode = 'fixtures' | 'exercise'
export type ExerciseConnectionStatus = 'disconnected' | 'connecting' | 'connected'

export interface ExerciseState {
  mode: ExerciseMode
  status: ExerciseConnectionStatus
  snapshot: ExerciseSnapshot | null
  stale: boolean
  message: string | null
  reviewDraft: ReviewRequest | null
  proposals: ProposalsResponse | null
  proposalsMessage: string | null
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

export const initialExerciseState: ExerciseState = {
  mode: 'fixtures', status: 'disconnected', snapshot: null, stale: false, message: null,
  reviewDraft: null, proposals: null, proposalsMessage: null,
}

export function exerciseReducer(state: ExerciseState, action: ExerciseAction): ExerciseState {
  switch (action.type) {
    case 'select-mode':
      if (state.mode === action.mode) return state
      return { ...state, mode: action.mode, status: 'disconnected', stale: state.snapshot !== null, message: null, reviewDraft: null, proposals: null, proposalsMessage: null }
    case 'loading':
      if (state.mode !== 'exercise') return state
      return { ...state, status: 'connecting', stale: state.snapshot !== null, message: action.message ?? 'Loading exercise state.', reviewDraft: null, proposals: null, proposalsMessage: null }
    case 'confirmed':
      if (state.mode !== 'exercise') return state
      if (state.snapshot && action.snapshot.revision < state.snapshot.revision) {
        return { ...state, status: 'disconnected', stale: true, message: 'An older revision was received. The last confirmed state is shown.', reviewDraft: null, proposals: null, proposalsMessage: null }
      }
      return { ...state, status: 'connected', snapshot: action.snapshot, stale: false, message: null,
        reviewDraft: null, proposals: state.proposals?.revision === action.snapshot.revision ? state.proposals : null, proposalsMessage: null }
    case 'failed':
      if (state.mode !== 'exercise') return state
      return { ...state, status: 'disconnected', stale: state.snapshot !== null, message: action.message, reviewDraft: null, proposals: null, proposalsMessage: null }
    case 'disconnected':
      return { ...state, status: 'disconnected', stale: state.snapshot !== null, message: null, reviewDraft: null, proposals: null, proposalsMessage: null }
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
        !['REVIEWED', 'ASSIGNED'].includes(state.snapshot.incident.status) || action.proposals.revision !== state.snapshot.revision) return state
      return { ...state, proposals: action.proposals, proposalsMessage: null }
    case 'proposals-failed':
      if (state.mode !== 'exercise' || state.snapshot?.revision !== action.revision) return state
      return { ...state, proposals: null, proposalsMessage: action.message }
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
