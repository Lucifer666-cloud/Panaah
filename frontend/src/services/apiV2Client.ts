import type { V2ErrorResponse } from '../types/v2'
import type { V2Operations } from './apiV2'
const V2_BASE_URL = 'http://127.0.0.1:8001'

let operatorToken = ''

export function setOperatorToken(token: string): void {
  operatorToken = token.trim()
}

export function clearOperatorToken(): void {
  operatorToken = ''
}

export function hasOperatorToken(): boolean {
  return operatorToken.length > 0
}

export class V2ApiError extends Error {
  readonly status: number
  readonly payload: V2ErrorResponse | null

  constructor(status: number, message: string, payload: V2ErrorResponse | null = null) {
    super(message)
    this.name = 'V2ApiError'
    this.status = status
    this.payload = payload
  }
}

async function callV2<Name extends keyof V2Operations>(
  name: Name,
  path: V2Operations[Name]['path'],
  method: V2Operations[Name]['method'],
  body: V2Operations[Name]['request'],
  options?: { idempotencyKey?: string }
): Promise<V2Operations[Name]['response']> {
  const headers: Record<string, string> = { Accept: 'application/json' }

  if (operatorToken) {
    headers.Authorization = `Bearer ${operatorToken}`
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (options?.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey
  }

  const res = await fetch(`${V2_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const raw = await res.text()
  let parsed: unknown = null
  if (raw) {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = raw
    }
  }

  if (!res.ok) {
    const errPayload =
      typeof parsed === 'object' && parsed !== null ? (parsed as V2ErrorResponse) : null
    const message =
      errPayload && 'message' in errPayload && typeof errPayload.message === 'string'
        ? errPayload.message
        : `V2 ${String(name)} failed with HTTP ${res.status}`
    throw new V2ApiError(res.status, message, errPayload)
  }

  return parsed as V2Operations[Name]['response']
}

export const apiV2Client = {
  getState: () => callV2('state', '/v2/state', 'GET', undefined),
  reviewIncident: (req: V2Operations['review']['request'], idempotencyKey?: string) =>
    callV2('review', '/v2/incidents/review', 'POST', req, { idempotencyKey }),
  getProposals: () => callV2('proposals', '/v2/proposals', 'GET', undefined),
  approvePlan: (req: V2Operations['approve']['request'], idempotencyKey: string) =>
    callV2('approve', '/v2/plans/approve', 'POST', req, { idempotencyKey }),
  closeRoad: (req: V2Operations['closeRoad']['request'], idempotencyKey: string) =>
    callV2('closeRoad', '/v2/events', 'POST', req, { idempotencyKey }),
  simulate: (req: V2Operations['simulate']['request']) =>
    callV2('simulate', '/v2/simulate', 'POST', req),
  updatePlanStatus: (req: V2Operations['status']['request'], idempotencyKey?: string) =>
    callV2('status', '/v2/plans/status', 'POST', req, { idempotencyKey }),
}