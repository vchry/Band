declare module 'smartapi-javascript' {
  export class SmartAPI {
    constructor(opts: { api_key: string; access_token?: string; refresh_token?: string });
    generateSession(client_code: string, password: string, totp: string): Promise<unknown>;
    getCandleData(params: Record<string, unknown>): Promise<unknown>;
    marketData(params: { mode: 'LTP' | 'OHLC' | 'FULL'; exchangeTokens: Record<string, string[]> }): Promise<unknown>;
    setSessionExpiryHook(cb: () => void): void;
  }
}
