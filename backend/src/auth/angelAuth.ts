import { authenticator } from 'otplib';
import { SmartAPI } from 'smartapi-javascript';

export type AuthStatus = 'unconfigured' | 'logging_in' | 'authenticated' | 'error';

export interface AuthHealth {
  loggedIn: boolean;
  status: AuthStatus;
  lastLoginAt: string | null;
  error: string | null;
}

interface EnvCreds {
  apiKey: string;
  clientId: string;
  pin: string;
  totpSecret: string;
}

function readEnvCreds(): EnvCreds | null {
  const apiKey = process.env.ANGEL_API_KEY?.trim() ?? '';
  const clientId = process.env.ANGEL_CLIENT_ID?.trim() ?? '';
  const pin = process.env.ANGEL_PIN?.trim() ?? '';
  const totpSecret = process.env.ANGEL_TOTP_SECRET?.trim() ?? '';
  if (!apiKey || !clientId || !pin || !totpSecret) return null;
  return { apiKey, clientId, pin, totpSecret };
}

/** Decode JWT exp claim (ms) without verifying signature; returns null if unreadable. */
export function parseJwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { exp?: unknown };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

const FALLBACK_REFRESH_MS = 12 * 60 * 60 * 1000;
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const MAX_TIMEOUT_MS = 2_147_483_647;

export class AngelAuth {
  private status: AuthStatus = 'unconfigured';
  private loggedIn = false;
  private lastLoginAt: string | null = null;
  private error: string | null = null;

  private jwtToken: string | null = null;
  private refreshToken: string | null = null;
  private feedToken: string | null = null;
  private smartApi: SmartAPI | null = null;
  private refreshTimer: NodeJS.Timeout | null = null;
  private loginInFlight: Promise<boolean> | null = null;

  async login(): Promise<boolean> {
    if (this.loginInFlight) return this.loginInFlight;
    this.loginInFlight = this.doLogin().finally(() => {
      this.loginInFlight = null;
    });
    return this.loginInFlight;
  }

  private async doLogin(): Promise<boolean> {
    const creds = readEnvCreds();
    if (!creds) {
      this.loggedIn = false;
      this.status = 'unconfigured';
      this.error = 'Missing Angel One credentials in backend/.env';
      return false;
    }

    this.status = 'logging_in';
    this.error = null;

    try {
      const totp = authenticator.generate(creds.totpSecret);
      const api = new SmartAPI({ api_key: creds.apiKey });
      const res = (await api.generateSession(creds.clientId, creds.pin, totp)) as {
        status?: boolean;
        message?: string;
        data?: { jwtToken?: string; refreshToken?: string; feedToken?: string };
      };

      if (!res?.status || !res.data?.jwtToken) {
        throw new Error(res?.message || 'SmartAPI generateSession failed');
      }

      this.smartApi = api;
      this.jwtToken = res.data.jwtToken;
      this.refreshToken = res.data.refreshToken ?? null;
      this.feedToken = res.data.feedToken ?? null;
      this.loggedIn = true;
      this.status = 'authenticated';
      this.lastLoginAt = new Date().toISOString();
      this.error = null;

      this.scheduleRefresh(this.jwtToken);
      return true;
    } catch (err) {
      this.loggedIn = false;
      this.status = 'error';
      this.error = err instanceof Error ? err.message : 'Login failed';
      return false;
    }
  }

  private scheduleRefresh(token: string): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    const expMs = parseJwtExpiryMs(token);
    const delay = expMs
      ? Math.max(60_000, expMs - Date.now() - REFRESH_MARGIN_MS)
      : FALLBACK_REFRESH_MS;
    this.refreshTimer = setTimeout(() => {
      void this.login();
    }, Math.min(delay, MAX_TIMEOUT_MS));
    this.refreshTimer.unref();
  }

  async withAuthRetry<T>(fn: (api: SmartAPI) => Promise<T>): Promise<T> {
    if (!this.smartApi || !this.loggedIn) {
      const ok = await this.login();
      if (!ok || !this.smartApi) throw new Error(this.error || 'Not authenticated');
    }
    try {
      return await fn(this.smartApi);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number }; status?: number })?.response?.status
        ?? (err as { status?: number })?.status;
      if (status === 401) {
        const ok = await this.login();
        if (!ok || !this.smartApi) throw new Error(this.error || 'Re-login failed');
        return fn(this.smartApi);
      }
      throw err;
    }
  }

  getTokens(): { jwtToken: string | null; refreshToken: string | null; feedToken: string | null } {
    return {
      jwtToken: this.jwtToken,
      refreshToken: this.refreshToken,
      feedToken: this.feedToken,
    };
  }

  getHealth(): AuthHealth {
    return {
      loggedIn: this.loggedIn,
      status: this.status,
      lastLoginAt: this.lastLoginAt,
      error: this.error,
    };
  }

  stop(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }
}
