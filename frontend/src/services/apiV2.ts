import type {
  ApprovalRequest, ClosureRequest, ExerciseSnapshot, MutationReceipt, ProposalsResponse,
  ReviewRequest, SimulationResponse, StatusRequest, V2ErrorResponse, V2SimulationRequest,
} from '../types/v2'

// Responses below are HTTP 200 bodies. Every operation may return V2ErrorResponse.
// Contract definitions only. No transport or requests are implemented here.
export interface V2Operations {
  state: { method: 'GET'; path: '/v2/state'; request: undefined; response: ExerciseSnapshot }
  review: { method: 'POST'; path: '/v2/incidents/review'; request: ReviewRequest; response: MutationReceipt }
  proposals: { method: 'GET'; path: '/v2/proposals'; request: undefined; response: ProposalsResponse }
  approve: { method: 'POST'; path: '/v2/plans/approve'; request: ApprovalRequest; response: MutationReceipt }
  closeRoad: { method: 'POST'; path: '/v2/events'; request: ClosureRequest; response: MutationReceipt }
  simulate: { method: 'POST'; path: '/v2/simulate'; request: V2SimulationRequest; response: SimulationResponse }
  status: { method: 'POST'; path: '/v2/plans/status'; request: StatusRequest; response: MutationReceipt }
}

export type V2OperationName = keyof V2Operations
export type V2Request<Name extends V2OperationName> = V2Operations[Name]['request']
export type V2Response<Name extends V2OperationName> = V2Operations[Name]['response']
export type V2Failure = V2ErrorResponse
