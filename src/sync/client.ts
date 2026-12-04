/**
 * HTTP client of the self-hosted sync server (server/src/api.ts). It only
 * moves encrypted blobs; encryption and merging happen elsewhere.
 */

export type RemoteChange = { seq: number; hlc: string; device: string; blob: string };
export type RemoteDevice = {
  id: string;
  name: string;
  firstSeen: number;
  lastSeen: number;
  blocked: boolean;
  current: boolean;
};

/** Server answers the app reacts to (the codes come from the server). */
export class SyncHttpError extends Error {
  name = 'SyncHttpError';
  constructor(
    readonly status: number,
    readonly code: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(`${status} ${code}`);
  }
}

/** No answer at all (offline, wrong address, server down). */
export class SyncNetworkError extends Error {
  name = 'SyncNetworkError';
}

type Fetch = typeof fetch;

export class SyncServer {
  constructor(
    readonly baseUrl: string,
    private readonly token: string,
    private readonly device: string,
    private readonly deviceName = '',
    private readonly fetchFn: Fetch = (...args) => fetch(...args),
  ) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      'X-Budgie-Device': this.device,
    };
    if (this.deviceName) headers['X-Budgie-Device-Name'] = this.deviceName;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl.replace(/\/+$/, '')}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new SyncNetworkError(error instanceof Error ? error.message : String(error));
    }
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      throw new SyncHttpError(response.status, String(data.error ?? 'error'), data);
    }
    return data as T;
  }

  createVault() {
    return this.call<{ lastSeq: number }>('POST', '/v1/vault');
  }
  status() {
    return this.call<{ lastSeq: number; snapshotSeq: number }>('GET', '/v1/status');
  }
  push(changes: { hlc: string; blob: string }[]) {
    return this.call<{ accepted: number; lastSeq: number }>('POST', '/v1/changes', { changes });
  }
  pull(after: number, limit = 500) {
    return this.call<{
      changes: RemoteChange[];
      lastSeq: number;
      snapshotSeq: number;
      more: boolean;
    }>('GET', `/v1/changes?after=${after}&limit=${limit}`);
  }
  putSnapshot(upTo: number, blob: string) {
    return this.call<{ snapshotSeq: number }>('PUT', '/v1/snapshot', { upTo, blob });
  }
  getSnapshot() {
    return this.call<{ seq: number; blob: string }>('GET', '/v1/snapshot');
  }
  devices() {
    return this.call<{ devices: RemoteDevice[] }>('GET', '/v1/devices');
  }
  disconnectDevice(id: string) {
    return this.call<unknown>('DELETE', `/v1/devices/${encodeURIComponent(id)}`);
  }
  deleteVault() {
    return this.call<unknown>('DELETE', '/v1/vault');
  }
}
