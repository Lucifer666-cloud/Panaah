import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react'
import type {
  ApprovalRequest,
  ClosureRequest,
  ExerciseSnapshot,
  ProposalsResponse,
  ReviewRequest,
  SimulationResponse,
  StatusRequest,
  V2SimulationRequest,
} from '../types/v2'
import { apiV2Client, clearOperatorToken, V2ApiError } from './apiV2Client'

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
  mode: 'fixtures',
  status: 'disconnected',
  snapshot: null,
  stale: false,
  message: null,
  reviewDraft: null,
  proposals: null,
  proposalsMessage: null,
  operationDraft: null,
}

export function canonicalRoads(snapshot: ExerciseSnapshot): string[] {
  return snapshot.edges.map(([from, to]) => `${from}-${to}`)
}

function currentExercise(
  state: ExerciseState
): state is ExerciseState & { snapshot: ExerciseSnapshot } {
  return (
    state.mode === 'exercise' &&
    state.status === 'connected' &&
    !state.stale &&
    state.snapshot !== null
  )
}

function validIdentifier(value: string) {
  return value.trim().length > 0 && value.length <= 100
}

export function canApprove(state: ExerciseState, team: string, refuge: string): boolean {
  if (
    !currentExercise(state) ||
    state.operationDraft ||
    !state.proposals ||
    state.proposals.revision !== state.snapshot.revision
  ) {
    return false
  }
  const { incident, plan } = state.snapshot
  const transitionAllowed =
    (incident.status === 'REVIEWED' && plan === null) ||
    (incident.status === 'ASSIGNED' && plan?.status === 'NEEDS_REVIEW')
  return (
    transitionAllowed &&
    state.proposals.plans.some(
      (candidate) => candidate.team === team && candidate.refuge === refuge
    )
  )
}

export function canCloseRoad(state: ExerciseState, edgeId: string): boolean {
  return (
    currentExercise(state) &&
    !state.operationDraft &&
    canonicalRoads(state.snapshot).includes(edgeId) &&
    !state.snapshot.closed.includes(edgeId)
  )
}

export function exerciseReducer(state: ExerciseState, action: ExerciseAction): ExerciseState {
  switch (action.type) {
    case 'select-mode':
      if (state.mode === action.mode) return state
      return {
        ...state,
        mode: action.mode,
        status: 'disconnected',
        stale: state.snapshot !== null,
        message: null,
        reviewDraft: null,
        proposals: null,
        proposalsMessage: null,
        operationDraft: null,
      }
    case 'loading':
      if (state.mode !== 'exercise') return state
      return {
        ...state,
        status: 'connecting',
        stale: state.snapshot !== null,
        message: action.message ?? 'Loading exercise state.',
        reviewDraft: null,
        proposals: null,
        proposalsMessage: null,
        operationDraft: null,
      }
    case 'confirmed':
      if (state.mode !== 'exercise') return state
      if (state.snapshot && action.snapshot.revision <= state.snapshot.revision) {
        if (action.snapshot.revision === state.snapshot.revision) {
          return {
            ...state,
            status: 'connected',
            stale: false,
            message: null,
            reviewDraft: null,
            operationDraft: null,
          }
        }
        return {
          ...state,
          status: 'disconnected',
          stale: true,
          message: 'An older revision was received. The last confirmed state is shown.',
          reviewDraft: null,
          proposals: null,
          proposalsMessage: null,
          operationDraft: null,
        }
      }
      return {
        ...state,
        status: 'connected',
        snapshot: action.snapshot,
        stale: false,
        message: null,
        reviewDraft: null,
        proposals: null,
        proposalsMessage: null,
        operationDraft: null,
      }
    case 'failed':
      if (state.mode !== 'exercise') return state
      return {
        ...state,
        status: 'disconnected',
        stale: state.snapshot !== null,
        message: action.message,
        reviewDraft: null,
        proposals: null,
        proposalsMessage: null,
        operationDraft: null,
      }
    case 'disconnected':
      return {
        ...state,
        status: 'disconnected',
        stale: state.snapshot !== null,
        message: null,
        reviewDraft: null,
        proposals: null,
        proposalsMessage: null,
        operationDraft: null,
      }
    case 'prepare-review':
      if (
        state.mode !== 'exercise' ||
        state.status !== 'connected' ||
        state.stale ||
        !state.snapshot ||
        state.snapshot.incident.status !== 'REPORTED' ||
        action.request.incidentId !== state.snapshot.incident.id ||
        action.request.revision !== state.snapshot.revision ||
        !Number.isInteger(action.request.people) ||
        action.request.people < 1 ||
        action.request.people > 100
      ) {
        return state
      }
      return { ...state, reviewDraft: action.request }
    case 'clear-review':
      return { ...state, reviewDraft: null }
    case 'proposals-received':
      if (
        state.mode !== 'exercise' ||
        state.status !== 'connected' ||
        state.stale ||
        !state.snapshot ||
        !['REVIEWED', 'ASSIGNED'].includes(state.snapshot.incident.status)
      ) {
        return state
      }
      if (action.proposals.revision !== state.snapshot.revision) {
        return {
          ...state,
          proposals: null,
          proposalsMessage:
            'Proposal revision differs from the confirmed state. Refresh proposals before approval.',
          operationDraft: state.operationDraft?.kind === 'approval' ? null : state.operationDraft,
        }
      }
      return {
        ...state,
        proposals: action.proposals,
        proposalsMessage: null,
        operationDraft: state.operationDraft?.kind === 'approval' ? null : state.operationDraft,
      }
    case 'proposals-failed':
      if (state.mode !== 'exercise' || state.snapshot?.revision !== action.revision) return state
      return {
        ...state,
        proposals: null,
        proposalsMessage: action.message,
        operationDraft: state.operationDraft?.kind === 'approval' ? null : state.operationDraft,
      }
    case 'confirm-approval':
      if (
        !canApprove(state, action.request.team, action.request.refuge) ||
        !state.snapshot ||
        action.request.incidentId !== state.snapshot.incident.id ||
        action.request.revision !== state.snapshot.revision ||
        !validIdentifier(action.request.requestId)
      ) {
        return state
      }
      return { ...state, operationDraft: { kind: 'approval', request: action.request } }
    case 'confirm-closure':
      if (
        !canCloseRoad(state, action.request.edgeId) ||
        !state.snapshot ||
        action.request.revision !== state.snapshot.revision ||
        action.request.status !== 'CLOSED' ||
        !validIdentifier(action.request.eventId)
      ) {
        return state
      }
      return { ...state, operationDraft: { kind: 'closure', request: action.request } }
    case 'clear-operation':
      return { ...state, operationDraft: null }
  }
}

interface ExerciseStoreValue extends ExerciseState {
  revision: number | null
  dispatch: (action: ExerciseAction) => void
  connectExercise: () => Promise<void>
  disconnectExercise: () => void
  submitReview: (req: ReviewRequest) => Promise<void>
  fetchProposals: () => Promise<void>
  submitApproval: (req: ApprovalRequest) => Promise<void>
  submitClosure: (req: ClosureRequest) => Promise<void>
  submitStatus: (req: StatusRequest) => Promise<void>
  runSimulation: (req: V2SimulationRequest) => Promise<SimulationResponse>
}

const ExerciseStoreContext = createContext<ExerciseStoreValue | null>(null)

export function ExerciseStoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(exerciseReducer, initialExerciseState)
    const idempotencyKeysRef = useRef<Map<string, string>>(new Map())

  const connectExercise = useCallback(async () => {
    dispatch({ type: 'loading', message: 'Connecting to local v2 exercise API...' })
    try {
      const snapshot = await apiV2Client.getState()
      dispatch({ type: 'confirmed', snapshot })
    } catch (err) {
      if (err instanceof V2ApiError && (err.status === 401 || err.status === 403)) {
        dispatch({
          type: 'failed',
          message: `Unauthorized (${err.status}): check in-memory operator token.`,
        })
        return
      }
      const detail =
        err instanceof Error ? err.message : 'Unable to reach http://127.0.0.1:8001'
      dispatch({ type: 'failed', message: detail })
    }
  }, [])

  const disconnectExercise = useCallback(() => {
    clearOperatorToken()
    dispatch({ type: 'disconnected' })
  }, [])

  const getIntentKey = useCallback((intent: string) => {
    const existing = idempotencyKeysRef.current.get(intent)
    if (existing) return existing
    const created = `${intent}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    idempotencyKeysRef.current.set(intent, created)
    return created
  }, [])

  const refreshAfterConflict = useCallback(async (conflictMessage: string) => {
    try {
      const latest = await apiV2Client.getState()
      dispatch({ type: 'confirmed', snapshot: latest })
      dispatch({
        type: 'proposals-failed',
        revision: latest.revision,
        message: `${conflictMessage} State refreshed to R${latest.revision}; re-review before approving.`,
      })
    } catch {
      dispatch({
        type: 'failed',
        message: `${conflictMessage} Refresh failed; state may be stale.`,
      })
    }
  }, [])

  const submitReview = useCallback(
    async (req: ReviewRequest) => {
      const key = getIntentKey(`review:${req.incidentId}:${req.revision}:${req.people}`)
      try {
        await apiV2Client.reviewIncident(req, key)
        const latest = await apiV2Client.getState()
        dispatch({ type: 'confirmed', snapshot: latest })
      } catch (err) {
        if (err instanceof V2ApiError && err.status === 409) {
          await refreshAfterConflict('Review conflicted with a newer exercise revision.')
          return
        }
        dispatch({
          type: 'failed',
          message: err instanceof Error ? err.message : 'Review failed.',
        })
      }
    },
    [getIntentKey, refreshAfterConflict]
  )

  const fetchProposals = useCallback(async () => {
    const currentRev = state.snapshot?.revision
    if (currentRev === undefined) return
    try {
      const proposals = await apiV2Client.getProposals()
      dispatch({ type: 'proposals-received', proposals })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load proposals.'
      dispatch({ type: 'proposals-failed', revision: currentRev, message })
    }
  }, [state.snapshot?.revision])

  const submitApproval = useCallback(
    async (req: ApprovalRequest) => {
      const key = getIntentKey(
        `approve:${req.incidentId}:${req.revision}:${req.team}:${req.refuge}`
      )
      try {
        await apiV2Client.approvePlan(req, key)
        const latest = await apiV2Client.getState()
        dispatch({ type: 'confirmed', snapshot: latest })
      } catch (err) {
        if (err instanceof V2ApiError && err.status === 409) {
          await refreshAfterConflict('Approval conflicted with a newer exercise revision.')
          return
        }
        dispatch({
          type: 'failed',
          message: err instanceof Error ? err.message : 'Approval failed.',
        })
      }
    },
    [getIntentKey, refreshAfterConflict]
  )

  const submitClosure = useCallback(
    async (req: ClosureRequest) => {
      const key = getIntentKey(`close:${req.eventId}:${req.edgeId}:${req.revision}`)
      try {
        await apiV2Client.closeRoad(req, key)
        const latest = await apiV2Client.getState()
        dispatch({ type: 'confirmed', snapshot: latest })
      } catch (err) {
        if (err instanceof V2ApiError && err.status === 409) {
          await refreshAfterConflict('Road closure conflicted with a newer exercise revision.')
          return
        }
        dispatch({
          type: 'failed',
          message: err instanceof Error ? err.message : 'Closure failed.',
        })
      }
    },
    [getIntentKey, refreshAfterConflict]
  )

  const submitStatus = useCallback(
    async (req: StatusRequest) => {
      const key = getIntentKey(`status:${req.planId}:${req.status}:${req.revision}`)
      try {
        await apiV2Client.updatePlanStatus(req, key)
        const latest = await apiV2Client.getState()
        dispatch({ type: 'confirmed', snapshot: latest })
      } catch (err) {
        if (err instanceof V2ApiError && err.status === 409) {
          await refreshAfterConflict('Status update conflicted with a newer exercise revision.')
          return
        }
        dispatch({
          type: 'failed',
          message: err instanceof Error ? err.message : 'Status update failed.',
        })
      }
    },
    [getIntentKey, refreshAfterConflict]
  )

  const runSimulation = useCallback(async (req: V2SimulationRequest): Promise<SimulationResponse> => {
    try {
      return await apiV2Client.simulate(req)
    } catch (err) {
      if (!(err instanceof V2ApiError) || [401, 403, 409, 503].includes(err.status)) {
        dispatch({ type: 'failed', message: 'Simulation could not confirm the exercise state. Reconnect before retrying.' })
      }
      throw err
    }
  }, [])

  const value = useMemo(
    () => ({
      ...state,
      revision: state.snapshot?.revision ?? null,
      dispatch,
      connectExercise,
      disconnectExercise,
      submitReview,
      fetchProposals,
      submitApproval,
      submitClosure,
      submitStatus,
      runSimulation,
    }),
    [
      state,
      connectExercise,
      disconnectExercise,
      submitReview,
      fetchProposals,
      submitApproval,
      submitClosure,
      submitStatus,
      runSimulation,
    ]
  )

  return <ExerciseStoreContext.Provider value={value}>{children}</ExerciseStoreContext.Provider>
}

export function useExerciseStore() {
  const context = useContext(ExerciseStoreContext)
  if (!context) throw new Error('useExerciseStore must be used within ExerciseStoreProvider')
  return context
}