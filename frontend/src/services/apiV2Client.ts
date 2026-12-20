import type { V2ErrorResponse } from '../types/v2'
import type { V2Operations } from './apiV2'
import {
  clearCloudSession,
  getCloudAccessToken,
  getCloudConfig,
  isCloudSessionExpired,
} from './cognitoAuth'

export type V2BackendMode = 'local' | 'cloud'

const LOCAL_V2_BASE_URL = 'http://127.0.0.1:8001'

let backendMode: V2BackendMode = 'local'
let operatorToken = ''

export function setV2BackendMode(mode: V2BackendMode): void {
  backendMode = mode
}

export function getV2BackendMode(): V2BackendMode {
  return backendMode
}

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
  readonly code: string | null

  constructor(
    status: number,
    message: string,
    payload: V2ErrorResponse | null = null,
    code: string | null = null
  ) {
    super(message)
    this.name = 'V2ApiError'
    this.status = status
    this.payload = payload
    this.code = code
  }
}

function getBaseUrl(): string {
  if (backendMode === 'cloud') {
    return getCloudConfig().apiBaseUrl
  }
  return LOCAL_V2_BASE_URL
}

function resolveBearerToken(): string | null {
  if (backendMode === 'cloud') {
    if (isCloudSessionExpired()) {
      clearCloudSession()
      throw new V2ApiError(
        401,
        'Cognito session expired. Sign in again to continue.',
        null,
        'SESSION_EXPIRED'
      )
    }
    return getCloudAccessToken()
  }
  return operatorToken || null
}

function extractErrorDetails(
  parsed: unknown,
  status: number,
  opName: string
): { message: string; payload: V2ErrorResponse | null; code: string | null } {
  if (typeof parsed !== 'object' || parsed === null) {
    return {
      message: `V2 ${opName} failed with HTTP ${status}`,
      payload: null,
      code: null,
    }
  }

  const record = parsed as Record<string, unknown>
  const payload =
    'code' in record || 'error' in record || 'message' in record
      ? (parsed as V2ErrorResponse)
      : null

  const code =
    typeof record.code === 'string'
      ? record.code
      : typeof record.ErrorType === 'string'
        ? record.ErrorType
        : null

  const message =
    typeof record.message === 'string' && record.message.trim()
      ? record.message
      : typeof record.error === 'string' && record.error.trim()
        ? record.error
        : `V2 ${opName} failed with HTTP ${status}`

  return { message, payload, code }
}

async function callV2<Name extends keyof V2Operations>(
  name: Name,
  path: V2Operations[Name]['path'],
  method: V2Operations[Name]['method'],
  body: V2Operations[Name]['request'],
  options?: { idempotencyKey?: string }
): Promise<V2Operations[Name]['response']> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const token = resolveBearerToken()

  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (options?.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey
  }

  const res = await fetch(`${getBaseUrl()}${path}`, {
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
    if (res.status === 401 && backendMode === 'cloud') {
      clearCloudSession()
    }
    const { message, payload, code } = extractErrorDetails(parsed, res.status, String(name))
    throw new V2ApiError(res.status, message, payload, code)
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