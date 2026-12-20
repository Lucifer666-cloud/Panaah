export interface CloudAuthConfig {
  region: string
  apiBaseUrl: string
  appClientId: string
}

export interface CognitoSession {
  username: string
  accessToken: string
  expiresAtMs: number
  tokenType: string
}

const DEFAULT_CLOUD_CONFIG: CloudAuthConfig = {
  region: 'ap-south-1',
  apiBaseUrl: 'https://rtnsdkglm7.execute-api.ap-south-1.amazonaws.com',
  appClientId: '1lja1bhpv4vus764vif3d639ma',
}

let activeSession: CognitoSession | null = null

export function getCloudConfig(): CloudAuthConfig {
  const env = import.meta.env as Record<string, string | undefined>
  return {
    region: (env.VITE_AWS_REGION || DEFAULT_CLOUD_CONFIG.region).trim(),
    apiBaseUrl: (env.VITE_CLOUD_API_BASE_URL || DEFAULT_CLOUD_CONFIG.apiBaseUrl)
      .trim()
      .replace(/\/+$/, ''),
    appClientId: (env.VITE_COGNITO_APP_CLIENT_ID || DEFAULT_CLOUD_CONFIG.appClientId).trim(),
  }
}

export function clearCloudSession(): void {
  activeSession = null
}

export function getCloudSession(): CognitoSession | null {
  if (!activeSession) return null
  if (Date.now() >= activeSession.expiresAtMs) {
    activeSession = null
    return null
  }
  return activeSession
}

export function getCloudAccessToken(): string | null {
  return getCloudSession()?.accessToken ?? null
}

export function isCloudSessionExpired(): boolean {
  return activeSession !== null && Date.now() >= activeSession.expiresAtMs
}

export async function signInWithCognito(
  username: string,
  password: string
): Promise<CognitoSession> {
  const trimmedUser = username.trim()
  if (!trimmedUser || !password) {
    throw new Error('Username and password are required for Cognito sign-in.')
  }

  const { region, appClientId } = getCloudConfig()
  const endpoint = `https://cognito-idp.${region}.amazonaws.com/`

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth',
    },
    body: JSON.stringify({
      AuthFlow: 'USER_PASSWORD_AUTH',
      ClientId: appClientId,
      AuthParameters: {
        USERNAME: trimmedUser,
        PASSWORD: password,
      },
    }),
  })

  const payload = (await res.json().catch(() => null)) as {
    __type?: string
    message?: string
    ChallengeName?: string
    AuthenticationResult?: {
      AccessToken?: string
      ExpiresIn?: number
      TokenType?: string
    }
  } | null

  if (!res.ok) {
    const code = payload?.__type ? `${payload.__type}: ` : ''
    throw new Error(payload?.message ? `${code}${payload.message}` : `Cognito sign-in failed (HTTP ${res.status}).`)
  }

  if (payload?.ChallengeName) {
    clearCloudSession()
    throw new Error(`Unsupported Cognito authentication challenge: ${payload.ChallengeName}.`)
  }

  const accessToken = payload?.AuthenticationResult?.AccessToken
  const expiresIn = payload?.AuthenticationResult?.ExpiresIn ?? 3600
  if (!accessToken) {
    clearCloudSession()
    throw new Error('Cognito response did not include an AccessToken.')
  }

  activeSession = {
    username: trimmedUser,
    accessToken,
    expiresAtMs: Date.now() + expiresIn * 1000,
    tokenType: payload?.AuthenticationResult?.TokenType || 'Bearer',
  }

  return activeSession
}