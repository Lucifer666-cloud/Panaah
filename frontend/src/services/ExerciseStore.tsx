import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react'
import type { ExerciseSnapshot } from '../types/v2'

export type ExerciseMode = 'fixtures' | 'exercise'
export type ExerciseConnectionStatus = 'disconnected' | 'connecting' | 'connected'

export interface ExerciseState {
  mode: ExerciseMode
  status: ExerciseConnectionStatus
  snapshot: ExerciseSnapshot | null
  stale: boolean
  message: string | null
}

export type ExerciseAction =
  | { type: 'select-mode'; mode: ExerciseMode }
  | { type: 'loading'; message?: string }
  | { type: 'confirmed'; snapshot: ExerciseSnapshot }
  | { type: 'failed'; message: string }
  | { type: 'disconnected' }

export const initialExerciseState: ExerciseState = {
  mode: 'fixtures', status: 'disconnected', snapshot: null, stale: false, message: null,
}

export function exerciseReducer(state: ExerciseState, action: ExerciseAction): ExerciseState {
  switch (action.type) {
    case 'select-mode':
      if (state.mode === action.mode) return state
      return { ...state, mode: action.mode, status: 'disconnected', stale: state.snapshot !== null, message: null }
    case 'loading':
      if (state.mode !== 'exercise') return state
      return { ...state, status: 'connecting', stale: state.snapshot !== null, message: action.message ?? 'Loading exercise state.' }
    case 'confirmed':
      if (state.mode !== 'exercise') return state
      if (state.snapshot && action.snapshot.revision < state.snapshot.revision) {
        return { ...state, status: 'disconnected', stale: true, message: 'An older revision was received. The last confirmed state is shown.' }
      }
      return { ...state, status: 'connected', snapshot: action.snapshot, stale: false, message: null }
    case 'failed':
      if (state.mode !== 'exercise') return state
      return { ...state, status: 'disconnected', stale: state.snapshot !== null, message: action.message }
    case 'disconnected':
      return { ...state, status: 'disconnected', stale: state.snapshot !== null, message: null }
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
