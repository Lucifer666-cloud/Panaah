import type { V2Request, V2Response } from './apiV2'
import type { SimulationEdits } from '../types/v2'

type Request = V2Request<'simulate'>
type Response = V2Response<'simulate'>

export interface SimulationLabState {
  revision: number | null
  available: boolean
  edits: SimulationEdits
  runId: number
  pending: Request | null
  result: Response | null
  stale: boolean
  error: string | null
}

export type SimulationLabAction =
  | { type: 'context'; revision: number | null; available: boolean }
  | { type: 'edit'; edits: SimulationEdits }
  | { type: 'prepare' }
  | { type: 'received'; runId: number; result: Response }
  | { type: 'failed'; runId: number; message: string }
  | { type: 'reset' }

export function initialSimulationLab(revision: number | null, available: boolean): SimulationLabState {
  return { revision, available, edits: {}, runId: 0, pending: null, result: null, stale: false, error: null }
}

export function simulationLabReducer(state: SimulationLabState, action: SimulationLabAction): SimulationLabState {
  switch (action.type) {
    case 'context':
      if (action.revision === state.revision && action.available === state.available) return state
      return { ...state, revision: action.revision, available: action.available, pending: null,
        stale: state.result !== null, error: state.result || state.pending ? 'Exercise state changed. Prepare a new simulation.' : null }
    case 'edit':
      return { ...state, edits: action.edits, pending: null, stale: state.result !== null, error: null }
    case 'prepare':
      if (!state.available || state.revision === null) return { ...state, error: 'A current reviewed or assigned exercise is required.' }
      if (actionInvalid(state.edits)) return { ...state, error: 'People must be a whole number from 1 to 100.' }
      return { ...state, runId: state.runId + 1, pending: { revision: state.revision, edits: { ...state.edits, ...(state.edits.close ? { close: [...state.edits.close] } : {}) } },
        stale: state.result !== null, error: null }
    case 'received':
      if (!state.pending || action.runId !== state.runId) return state
      if (!state.available || action.result.mode !== 'SIMULATION' || action.result.revision !== state.pending.revision || action.result.revision !== state.revision) {
        return { ...state, pending: null, stale: state.result !== null, error: 'Simulation revision differs from the current exercise. Prepare a new simulation.' }
      }
      return { ...state, pending: null, result: action.result, stale: false, error: null }
    case 'failed':
      if (!state.pending || action.runId !== state.runId) return state
      return { ...state, pending: null, stale: state.result !== null, error: action.message }
    case 'reset':
      return { ...initialSimulationLab(state.revision, state.available), runId: state.runId }
  }
}

function actionInvalid(edits: SimulationEdits) {
  return edits.people !== undefined && (!Number.isInteger(edits.people) || edits.people < 1 || edits.people > 100)
}
